"use client"
// hooks/useMinesweeper.ts
import { useState, useEffect } from "react";
import type { CellType, GameState } from "../types";
import { checkWin, createBoard, directions, getNeighbors, layMines } from "../utils/board";
import { solveChain, type NumberedTileInfo } from "../utils/solver";

export const useMinesweeper = (rows: number, cols: number, mines: number) => {
  const [board, setBoard] = useState<CellType[][]>(() => createBoard(rows, cols, mines));
  const [gameState, setGameState] = useState<GameState>("starting");
  const [flagging, setFlagging] = useState(false);
  const [startTime, setStartTime] = useState<number | null>(null);
  const [elapsedTime, setElapsedTime] = useState(0);

  // counted from the board, so it always matches the flags on it
  const remainingMines = mines - board.flat().filter(cell => cell.isFlagged).length;

  const toggleFlagging = () => {
    setFlagging((prev) => !prev);
  };

  // Timer effect
  useEffect(() => {
    let interval: NodeJS.Timeout;
    
    if (gameState === "playing" && startTime) {
      interval = setInterval(() => {
        setElapsedTime(Math.floor((Date.now() - startTime) / 1000));
      }, 1000);
    }
    
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [gameState, startTime]);

  const resetGame = () => {
    setBoard(createBoard(rows, cols, mines));
    setGameState("starting");
    // Reset clock state
    setStartTime(null);
    setElapsedTime(0);
  };

  // click a number with all its flags to reveal the rest
  const chordCell = (x: number, y: number, newBoard: CellType[][]) => {
    const cell = newBoard[y][x];
    if (!cell.isRevealed || cell.adjacentMines === 0) return;

    const neighbors = getNeighbors(newBoard, x, y);
    const flagged = neighbors.filter(n => n.isFlagged);
    const covered = neighbors.filter(n => !n.isRevealed && !n.isFlagged);

    // all mines are flagged
    if (flagged.length === cell.adjacentMines) {
      // reveal the rest
      for (const covered_i of covered) {
        revealCell(covered_i.x, covered_i.y, newBoard);
      }
    }

    if (checkWin(newBoard)) {
      setGameState("won");
    }
  }

  const revealCell = (x: number, y: number , newBoard: CellType[][]) => {
    
    const cell = newBoard[y][x];
    
    if (cell.isFlagged) return;
    else if (cell.isRevealed) {
      chordCell(x, y, newBoard);
      return;
    }

    cell.isRevealed = true;
    if (cell.hasMine) {
      setGameState("lost");
      return;
    }

    // reveal white space
    if (cell.adjacentMines === 0) {
      const queue = [[y, x]];
      const visited = new Set();

      while (queue.length > 0) {
        const [cy, cx] = queue.pop()!;
        visited.add(`${cy}-${cx}`);

        directions.forEach(([dy, dx]) => {
          const ny = cy + dy;
          const nx = cx + dx;
          const neighbor = newBoard[ny]?.[nx];
          if (
            neighbor &&
            !neighbor.isRevealed &&
            !neighbor.hasMine &&
            !visited.has(`${ny}-${nx}`)
          ) {
            neighbor.isRevealed = true;
            neighbor.isFlagged = false; // the flag was wrong: this isn't a mine
            if (neighbor.adjacentMines === 0) {
              queue.push([ny, nx]);
            }
          }
        });
      }
    }

    if (checkWin(newBoard)) {
      setGameState("won");
    }

    // calculate new probabilities

    return newBoard;
  };

  // the mines are laid now, so the first click is never a mine and always opens an area
  const firstClick = (x: number, y: number, newBoard: CellType[][]) => {
    setStartTime(Date.now());
    layMines(newBoard, x, y, mines);
  }

  // calculate new mine probabilities
  const newMineProbabilities = (newBoard: CellType[][]) => {
    
    // let subsets: [CellType[], number][] = [];
    // let coveredCells: CellType[] = [];
    // // get all subsets and covered cells
    // newBoard.forEach(row => {
    //   row.forEach(cell => {
        
    //     if (!cell.isRevealed && !cell.isFlagged) coveredCells.push(cell);

    //     // use the revealed numbers to find subsets
    //     if (cell.isRevealed && cell.adjacentMines > 0) {
    //       const neighbors = getNeighbors(board, cell.x, cell.y);
    //       let covered = neighbors.filter(n => !n.isRevealed && !n.isFlagged);

    //       // there are cells to reveal, add to subsets
    //       if (covered.length != 0) {
    //         const flagged = neighbors.filter(n => n.isFlagged);
    //         let unfoundMines = cell.adjacentMines - flagged.length;
    //         subsets.push([covered, unfoundMines]);           
    //       }
    //     }
    //   })
    // });

    // // find overlapping subsets
    // let subsetGroups: [CellType[], number][][] = [];
    // // mark ones we've found
    // let processedIndices = new Set<number>();

    // for (let i = 0; i < subsets.length; i++) {
    //   if (processedIndices.has(i)) continue;
    //   if (i < subsets.length - 1) {
    //     // upper triangle search
    //     for (let j = i + 1; j < subsets.length; j++) {
    //       if (processedIndices.has(j)) continue;
          
    //       const subset1 = subsets[i];
    //       const subset2 = subsets[j];
          
    //       if (
    //         subset1[0].some(cell1 =>
    //           subset2[0].some(cell2 => cell1.x === cell2.x && cell1.y === cell2.y)
    //         )
    //       ) {
    //         // Find all subsets that overlap with either subset1 or subset2
    //         const group = [subset1, subset2];
    //         const groupIndices = [i, j];
            
    //         if (j < subsets.length - 1) {
    //           for (let k = j + 1; k < subsets.length; k++) {
    //             if (processedIndices.has(k)) continue;
                
    //             const subset = subsets[k];
    //             if (
    //               subset[0].some(cell1 =>
    //                 subset1[0].some(cell2 => cell1.x === cell2.x && cell1.y === cell2.y)
    //               ) ||
    //               subset[0].some(cell1 =>
    //                 subset2[0].some(cell2 => cell1.x === cell2.x && cell1.y === cell2.y)
    //               )
    //             ) {
    //               group.push(subset);
    //               groupIndices.push(k);
    //             }
    //           }
    //         }
            
    //         subsetGroups.push(group);
    //         groupIndices.forEach(index => processedIndices.add(index));
    //       }
    //     }
    //   } else {
    //     subsetGroups.push([subsets[i]]);
    //   }
    // }

    // subsetGroups.forEach(group => {
    //   const cells = group.reduce((acc, subset) => acc.concat(subset[0]), []);
    //   const totalCells = cells.length;
      

    //   // find all the possible states of the mines
    //   group.forEach(subset => {

    //   });
    // });


    //
    //
    // THIS CODE
    //
    //

    const numberedTiles: NumberedTileInfo[] = [];
    // let updatingCells: CellType[] = [];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        
        const cell = newBoard[y][x];

        // update default probability
        if (!cell.isRevealed && !cell.isFlagged) {
          const revealedCells = newBoard.flat().filter(c => c.isRevealed).length;
          const flaggedCells = newBoard.flat().filter(c => c.isFlagged).length;
          const totalCells = rows * cols;
          const coveredCells = totalCells - revealedCells - flaggedCells;
          const remainingMines = mines - flaggedCells;
          cell.mineProbability = coveredCells > 0 ? remainingMines / coveredCells : 0;
        }

        if (cell.isRevealed && cell.adjacentMines > 0) {
          
          const neighbors = getNeighbors(newBoard, x, y);
          
          const covered = neighbors.filter(n => !n.isRevealed && !n.isFlagged);
          if (covered.length === 0) continue;

          const flagged = neighbors.filter(n => n.isFlagged);
          const minesLeft = cell.adjacentMines - flagged.length;

          numberedTiles.push({
            numberTile: cell,
            coveredNeighbors: covered,
            minesLeft,
          });
          // covered.forEach(c => {
          //   if (!updatingCells.includes(c)) {
          //     updatingCells.push(c);
          //   }
          // });
        }
      }
    }

    // get chains of overlapping numbered tiles (BFS for transitivity: A-B and B-C → one chain)
    let remaining = [...numberedTiles];
    const chains: NumberedTileInfo[][] = [];

    while (remaining.length > 0) {
      const chain: NumberedTileInfo[] = [remaining.shift()!];
      let i = 0;
      while (i < chain.length) {
        const current = chain[i];
        const nextRemaining: NumberedTileInfo[] = [];
        for (const nt of remaining) {
          if (current.coveredNeighbors.some(c1 =>
            nt.coveredNeighbors.some(c2 => c1.x === c2.x && c1.y === c2.y)
          )) {
            chain.push(nt);
          } else {
            nextRemaining.push(nt);
          }
        }
        remaining = nextRemaining;
        i++;
      }
      chains.push(chain);
    }


    for (const chain of chains) {
      const probabilities = solveChain(chain);

      // Update cell probabilities. NaN when a wrong flag leaves no possible layout:
      // the tile then shows no hint, where undefined would show it as safe
      chain.forEach(nt => {
        nt.coveredNeighbors.forEach(cell => {
          cell.mineProbability = probabilities?.get(cell) ?? NaN;
        });
      });
    }


    // let certainBombs: CellType[] = [];
    // let certainSafe: CellType[] = [];
    // for (let chain of chains) {
    //   for (let nt of chain) {
    //     // check for 1s and 0s
    //     if (nt.minesLeft === 0) {
    //       nt.coveredNeighbors.forEach(c => {
    //         if (!certainSafe.includes(c)) {
    //           c.mineProbability = 0;
    //           certainSafe.push(c);
    //         }
    //       });
    //     } else if (nt.minesLeft === nt.coveredNeighbors.length) {
    //       nt.coveredNeighbors.forEach(c => {
    //         if (!certainBombs.includes(c)) {
    //           c.mineProbability = 1;
    //           certainBombs.push(c);
    //         }
    //       });
    //     }
    //   }
    // }

    // for (let chain of chains) {
    //   // process each chain
    //   for (let numberTile of chain) {
    //     for (let covered_cell of numberTile.coveredNeighbors) {
    //       // check for 1s and 0s
    //       if (numberTile.minesLeft === 0) {
    //         covered_cell.mineProbability = 0;
    //       } else if (numberTile.minesLeft === numberTile.coveredNeighbors.length) {
    //         covered_cell.mineProbability = 1;
    //       }
    //     }
    //   }
    // }

    // let mineMap: {loc: {info: numberedTileInfo[], cell: CellType}} = {};


    // for (let covered_cell of updatingCells) {
    //   let numbers: {numberTile: CellType, coveredNeighbors: CellType[], minesLeft: number}[] = [];
    //   numberedTiles.forEach(nt => {
    //     if (nt.coveredNeighbors.some(c => c.x === covered_cell.x && c.y === covered_cell.y)) {
    //       numbers.push(nt);
    //     }
    //   });

    //   // check for 1s and 0s
    //   for (let n of numbers) {
    //     if (n.minesLeft === 0) {
    //       covered_cell.mineProbability = 0;
    //       break;
    //     } else if (n.minesLeft === n.coveredNeighbors.length) {
    //       covered_cell.mineProbability = 1;
    //       break;
    //     }
    //   }

    // };

    //
    //
    // THIS CODE
    //
    //

    // type ProbabilityInfo = {
    //   probabilities: number[];
    //   currentProbability: number;
    // };

    // let probabilityBoard: ProbabilityInfo[][] = newBoard.map(row => 
    //   row.map(cell => ({ 
    //     probabilities: [] as number[],
    //     currentProbability: cell.mineProbability ?? 0
    //   }))
    // );

    // // Process each chain to find all valid mine configurations
    // for (let chain of chains) {
    //   // Get all unique cells in this chain
    //   const allCells = new Map<string, CellType>();
    //   chain.forEach(nt => {
    //     nt.coveredNeighbors.forEach(cell => {
    //       const key = `${cell.x},${cell.y}`;
    //       if (!allCells.has(key)) {
    //         allCells.set(key, cell);
    //       }
    //     });
    //   });

    //   const cellsArray = Array.from(allCells.values());
    //   const numCells = cellsArray.length;
      
    //   // Generate all possible mine configurations (2^n possibilities)
    //   const maxConfigurations = Math.pow(2, numCells);
    //   const validConfigurations: boolean[][] = [];

    //   // Check each possible configuration
    //   for (let config = 0; config < maxConfigurations; config++) {
    //     const mineConfig: boolean[] = [];
        
    //     // Convert number to binary representation
    //     for (let i = 0; i < numCells; i++) {
    //       mineConfig.push((config & (1 << i)) !== 0);
    //     }

    //     // Check if this configuration satisfies all constraints
    //     let isValid = true;
    //     for (let nt of chain) {
    //       // Count mines in this numbered tile's neighbors
    //       let mineCount = 0;
    //       for (let neighbor of nt.coveredNeighbors) {
    //         const cellIndex = cellsArray.findIndex(c => c.x === neighbor.x && c.y === neighbor.y);
    //         if (cellIndex !== -1 && mineConfig[cellIndex]) {
    //           mineCount++;
    //         }
    //       }

    //       // Check if mine count matches the constraint
    //       if (mineCount !== nt.minesLeft) {
    //         isValid = false;
    //         break;
    //       }
    //     }

    //     if (isValid) {
    //       validConfigurations.push(mineConfig);
    //     }
    //   }

    //   // Calculate probabilities based on valid configurations
    //   if (validConfigurations.length > 0) {
    //     for (let i = 0; i < numCells; i++) {
    //       const cell = cellsArray[i];
    //       let mineCount = 0;
          
    //       // Count how many valid configurations have a mine at this position
    //       for (let config of validConfigurations) {
    //         if (config[i]) {
    //           mineCount++;
    //         }
    //       }

    //       const probability = mineCount / validConfigurations.length;
    //       probabilityBoard[cell.y][cell.x].probabilities.push(probability);
    //     }
    //   } else {
    //     // No valid configurations found - might indicate incorrect flags
    //     console.warn("No valid configurations found for chain", chain);
    //     for (let cell of cellsArray) {
    //       probabilityBoard[cell.y][cell.x].probabilities.push(-1); // Error marker
    //     }
    //   }
    // }

    // // Update cell probabilities
    // for (let y = 0; y < rows; y++) {
    //   for (let x = 0; x < cols; x++) {
    //     const cell = newBoard[y][x];
        
    //     if (!cell.isRevealed && !cell.isFlagged) {
    //       const probs = probabilityBoard[y][x].probabilities;
          
    //       if (probs.length === 0) {
    //         // No information - use baseline probability
    //         const revealedCells = newBoard.flat().filter(c => c.isRevealed).length;
    //         const flaggedCells = newBoard.flat().filter(c => c.isFlagged).length;
    //         const totalCells = rows * cols;
    //         const coveredCells = totalCells - revealedCells - flaggedCells;
    //         const remainingMines = mines - flaggedCells;
            
    //         cell.mineProbability = coveredCells > 0 ? remainingMines / coveredCells : 0;
    //       } else if (probs.includes(-1)) {
    //         // Error state - conflicting information
    //         cell.mineProbability = -1;
    //       } else {
    //         // Use the calculated probability
    //         // All probabilities should be the same if calculated from valid configurations
    //         cell.mineProbability = probs[0];
    //       }
    //     }
    //   }
    // }

    //
    //
    // THAT CODE
    //
    //

    // let infoSets: {informer: CellType, targets: CellType[], probability: number}[] = [];
    // let probabilityBoard = newBoard.map(row => row.map(cell => ({ 
    //   probabilities: [] as number[], // Empty array for floats
    //   currentProbability: cell.mineProbability
    // })));

    // // first loop to gather all probabilities
    // for (let y = 0; y < rows; y++) {
    //   for (let x = 0; x < cols; x++) {
    //     const cell = newBoard[y][x];
    //     if (cell.isRevealed && cell.adjacentMines > 0) {

    //       const neighbors = getNeighbors(newBoard, x, y);
    //       const flagged = neighbors.filter(n => n.isFlagged);
    //       const covered = neighbors.filter(n => !n.isRevealed && !n.isFlagged);
    //       const minesLeft = cell.adjacentMines - flagged.length;

    //       // add to info sets
    //       infoSets.push({
    //         informer: cell,
    //         targets: covered,
    //         probability: minesLeft / covered.length,
    //       });

    //       // add to probability board
    //       for (let c of covered) {
    //         const probability = minesLeft / covered.length;
    //         probabilityBoard[c.y][c.x].probabilities.push(probability);
    //       }
    //     }
    //   }
    // }

    // // second loop, look for 1s and 0s
    // for (let y = 0; y < rows; y++) {
    //   for (let x = 0; x < cols; x++) {
    //     const cell = newBoard[y][x];

    //     if (cell.isRevealed && cell.adjacentMines > 0) {
    //       const neighbors = getNeighbors(newBoard, x, y);
    //       const flagged = neighbors.filter(n => n.isFlagged);
    //       const covered = neighbors.filter(n => !n.isRevealed && !n.isFlagged);
    //       const probNeighbors = covered.map(n => probabilityBoard[n.y][n.x]);
    //       let minesLeft = cell.adjacentMines - flagged.length;
    //       let zeros = 0;
    //       for (let n of probNeighbors) {
    //         if (n.probabilities.includes(1)) {
    //           minesLeft--;
    //           const index = probNeighbors.indexOf(n);
    //           if (index > -1) {
    //             probNeighbors.splice(index, 1);
    //           }
    //         } else if (n.probabilities.includes(0)) {
    //           zeros++;
    //         }
    //       }

    //     };

    //     if (!cell.isRevealed && !cell.isFlagged) {
    //       const probs = probabilityBoard[y][x].probabilities;
    //       if (probs.length > 0) {
            
    //         // handle incorrect falgs
    //         if (probs.includes(1) && probs.includes(0)) {
    //           console.error("Conflicting probabilities for cell", x, y, probs);
    //         }
            
    //         if (probs.includes(1)) {
    //           cell.mineProbability = 1;
    //         } else if (probs.includes(0)) {
    //           cell.mineProbability = 0;
    //         } else {
    //           // average the probabilities
    //           const avg = probs.reduce((a, b) => a + b, 0) / probs.length;
    //           const max = Math.max(...probs);
    //           cell.mineProbability = max;
    //         }
    //       }
    //     }
    //   }
    // }
  }

  // no more moves after a win or loss, so the winning flag can't be taken back
  const isOver = gameState === "won" || gameState === "lost";

  const flagCell = (cell: CellType, newBoard: CellType[][]) => {
    cell.isFlagged = !cell.isFlagged;

    // the last flag can be the winning move
    if (gameState === "playing" && checkWin(newBoard)) {
      setGameState("won");
    }
  };  

  const clickCell = (x: number, y: number) => {
    if (isOver) return;

    const newBoard = board.map(row => row.map(cell => ({ ...cell })));
    const cell = newBoard[y][x];

    if (flagging) {
      // not revealed
      if (!cell.isRevealed) {
        // flag it
        flagCell(cell, newBoard);

        // dont start the game with a flag
        if (gameState == "starting") {
          newMineProbabilities(newBoard);
          setBoard(newBoard);
          return;
        }
      // is revealed and not blank
      } else if (cell.adjacentMines > 0) {
        chordCell(x, y, newBoard);
      }
    } else {
      if (gameState == "starting") {
        // a flagged tile won't open, so it can't be the first click
        if (cell.isFlagged) return;
        firstClick(x, y, newBoard);
      }
      revealCell(x, y, newBoard);
    }

    newMineProbabilities(newBoard);
    setBoard(newBoard);
    if (gameState === "starting") setGameState("playing");
  };  

  const rightClickCell = (x: number, y: number) => {
    if (isOver) return;

    const newBoard = board.map(row => row.map(cell => ({ ...cell })));
    const cell = newBoard[y][x];

    if (!flagging) {
      // not revealed
      if (!cell.isRevealed) {
        // flag it
        flagCell(cell, newBoard);

        // dont start the game with a flag
        if (gameState == "starting") {
          newMineProbabilities(newBoard);
          setBoard(newBoard);
          return;
        }
      }
    } else {
      if (gameState == "starting") {
        // a flagged tile won't open, so it can't be the first click
        if (cell.isFlagged) return;
        firstClick(x, y, newBoard);
      }
      revealCell(x, y, newBoard);
    }

    newMineProbabilities(newBoard);
    setBoard(newBoard);
    if (gameState === "starting") setGameState("playing");
  };

  return { 
    board,
    clickCell,
    rightClickCell,
    gameState, 
    remainingMines, 
    resetGame, 
    elapsedTime,
    flagging,
    toggleFlagging,
  };
};

