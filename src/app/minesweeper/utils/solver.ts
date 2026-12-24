// utils/solver.ts
import type { CellType } from "../types";

export type NumberedTileInfo = {
  numberTile: CellType,
  coveredNeighbors: CellType[],
  minesLeft: number,
};

// Covered cells touched by exactly the same numbers, so they are interchangeable
type Group = {
  cells: CellType[],
  numbers: number[], // indexes into the chain
};

// One way of putting `mines` mines in a group, leading from one state to another
type Link = { from: number, to: number, mines: number };

// CHOOSE[n][k]: ways to put k mines in n cells. A group has at most 8 cells.
const CHOOSE: number[][] = Array.from({ length: 9 }, (_, n) => {
  const row = [1];
  for (let k = 1; k <= n; k++) row.push((row[k - 1] * (n - k + 1)) / k);
  return row;
});

// In board order, which keeps few numbers half-finished at a time, and so few states
const groupCells = (chain: NumberedTileInfo[]): Group[] => {
  const numbersOf = new Map<CellType, number[]>();
  chain.forEach((nt, i) => {
    nt.coveredNeighbors.forEach(cell => {
      numbersOf.set(cell, [...(numbersOf.get(cell) ?? []), i]);
    });
  });

  const cells = Array.from(numbersOf.keys()).sort((a, b) => a.y - b.y || a.x - b.x);
  const groups = new Map<string, Group>();
  cells.forEach(cell => {
    const numbers = numbersOf.get(cell)!;
    const key = numbers.join();
    const group = groups.get(key);
    if (group) group.cells.push(cell);
    else groups.set(key, { cells: [cell], numbers });
  });
  return Array.from(groups.values());
};

/**
 * Mine probability of every covered cell in a chain of overlapping numbers: the
 * share of the chain's valid mine layouts that have a mine there. Returns null if
 * no layout is valid, which means a flag nearby is wrong.
 *
 * Trying all 2^n layouts freezes the page at around 25 cells. Instead, this places
 * mines one group at a time and merges partial layouts that leave every number
 * needing the same mines (a "state"). A pass forwards counts the layouts leading to
 * each state, and a pass backwards counts the ways to finish from it.
 */
export function solveChain(chain: NumberedTileInfo[]): Map<CellType, number> | null {
  const groups = groupCells(chain);
  const cellsLeft = chain.map(nt => nt.coveredNeighbors.length);

  let open: number[] = []; // numbers with some, but not all, of their cells placed
  let states: number[][] = [[]]; // mines each open number still needs
  const waysTo: number[][] = [[1]]; // per step, layouts leading to each state
  const links: Link[][] = [];

  for (const { cells, numbers } of groups) {
    const size = cells.length;
    const starting = numbers.filter(i => !open.includes(i));
    const current = [...open, ...starting];
    numbers.forEach(i => { cellsLeft[i] -= size; });

    const nextStates: number[][] = [];
    const nextWays: number[] = [];
    const stateIndex = new Map<string, number>();
    const stepLinks: Link[] = [];

    states.forEach((state, from) => {
      const needs = [...state, ...starting.map(i => chain[i].minesLeft)];

      for (let mines = 0; mines <= size; mines++) {
        const after = needs.map((need, p) => numbers.includes(current[p]) ? need - mines : need);
        // every number must still be able to get exactly the mines it needs
        if (after.some((need, p) => need < 0 || need > cellsLeft[current[p]])) continue;

        const next = after.filter((_, p) => cellsLeft[current[p]] > 0);
        const key = next.join();
        let to = stateIndex.get(key);
        if (to === undefined) {
          to = nextStates.length;
          stateIndex.set(key, to);
          nextStates.push(next);
          nextWays.push(0);
        }
        nextWays[to] += waysTo[waysTo.length - 1][from] * CHOOSE[size][mines];
        stepLinks.push({ from, to, mines });
      }
    });

    if (nextStates.length === 0) return null;
    open = current.filter(i => cellsLeft[i] > 0);
    states = nextStates;
    waysTo.push(nextWays);
    links.push(stepLinks);
  }

  const probabilities = new Map<CellType, number>();
  let waysToFinish = [1];
  for (let g = groups.length - 1; g >= 0; g--) {
    const size = groups[g].cells.length;
    const before: number[] = Array(waysTo[g].length).fill(0);
    let withMine = 0;
    let withoutMine = 0;

    links[g].forEach(({ from, to, mines }) => {
      before[from] += CHOOSE[size][mines] * waysToFinish[to];
      // fix one cell of the group, and place the rest of its mines around it
      const layouts = waysTo[g][from] * waysToFinish[to];
      if (mines > 0) withMine += layouts * CHOOSE[size - 1][mines - 1];
      if (mines < size) withoutMine += layouts * CHOOSE[size - 1][mines];
    });

    // counted separately, so a certain cell comes out as exactly 0 or 1
    const probability = withMine / (withMine + withoutMine);
    groups[g].cells.forEach(cell => probabilities.set(cell, probability));
    waysToFinish = before;
  }
  return probabilities;
}
