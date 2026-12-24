// components/Cell.tsx
import React from "react";
import type { CellType } from "../types";
import { getProbabilityStyle } from "../utils/probabilityStyle";
import "../styles/Cell.css";

type CellProps = {
    cell: CellType;
    onClick: () => void;
    onRightClick: (e: React.MouseEvent) => void;
    mineProbability: number;
    hintsEnabled: boolean;
};

export const Cell: React.FC<CellProps> = ({ cell, onClick, onRightClick, hintsEnabled }) => {

    let className = "cell";
    if (cell.isRevealed) className += " revealed";
    if (cell.isFlagged) className += " flagged";
    if (cell.isRevealed && !cell.hasMine && cell.adjacentMines) className += ` n${cell.adjacentMines}`;

    // null when hints don't apply to this tile
    const hint = hintsEnabled && !cell.isRevealed && !cell.isFlagged
        ? getProbabilityStyle(cell.mineProbability ?? 0)
        : null;

    let content = "";
    if (cell.isRevealed) {
        content = cell.hasMine ? "💣" : cell.adjacentMines ? cell.adjacentMines.toString() : "";
    } else if (cell.isFlagged) {
        content = "🚩";
    } else if (hintsEnabled && cell.mineProbability && cell.mineProbability > 0) {
        // Show probability as percentage when hints are enabled
        content = `${Math.round(cell.mineProbability * 100)}%`;
    }

    return (
        <button
            onClick={onClick}
            onContextMenu={onRightClick}
            className={className}
            // `background`, not `backgroundColor`: it has to replace the gradient in Cell.css
            style={hint ? { ...hint, fontSize: 'clamp(8px, 2.4vw, 11px)' } : undefined}
        >
            {content}
        </button>
    );
};