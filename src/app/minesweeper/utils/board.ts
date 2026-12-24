// utils/board.ts
import type { CellType } from "../types";

export const directions: [number, number][] = [
    [-1, -1], [-1, 0], [-1, 1],
    [ 0, -1],          [ 0, 1],
    [ 1, -1], [ 1, 0], [ 1, 1],
];

export function getNeighbors(board: CellType[][], x: number, y: number): CellType[] {
  const neighbors: CellType[] = [];
  directions.forEach(([dy, dx]) => {
    const nx = x + dx;
    const ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < board[0].length && ny < board.length) {
      neighbors.push(board[ny][nx]);
    }
  });

  return neighbors;
}

// A board with no mines yet: layMines adds them on the first click
export const createBoard = (rows: number, cols: number, mines: number): CellType[][] =>
  Array.from({ length: rows }, (_, y) =>
    Array.from({ length: cols }, (_, x) => ({
      x,
      y,
      hasMine: false,
      isRevealed: false,
      isFlagged: false,
      adjacentMines: 0,
      mineProbability: mines / (rows * cols),
    }))
  );

/**
 * Lays the mines around the first click at (x, y), then numbers the board.
 * The clicked tile and its neighbors stay clear, so the first click always opens
 * an area. A board too crowded for that keeps only the clicked tile clear.
 */
export const layMines = (board: CellType[][], x: number, y: number, mines: number) => {
  const cells = board.flat();
  const first = board[y][x];
  const startingArea = [first, ...getNeighbors(board, x, y)];

  let open = cells.filter(cell => !startingArea.includes(cell));
  if (open.length < mines) open = cells.filter(cell => cell !== first);

  // partial Fisher-Yates shuffle: every open cell is equally likely to get a mine
  const count = Math.min(mines, open.length);
  for (let i = 0; i < count; i++) {
    const j = i + Math.floor(Math.random() * (open.length - i));
    [open[i], open[j]] = [open[j], open[i]];
    open[i].hasMine = true;
  }

  // only count once every mine is in place
  cells.forEach(cell => {
    cell.adjacentMines = cell.hasMine
      ? 0
      : getNeighbors(board, cell.x, cell.y).filter(n => n.hasMine).length;
  });
};

// Won once every mine is flagged and every other cell is revealed
export const checkWin = (board: CellType[][]) =>
  board.every(row =>
    row.every(cell =>
      cell.hasMine ? cell.isFlagged : cell.isRevealed
    )
  );
