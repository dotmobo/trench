import { describe, it, expect } from 'vitest';
import {
  COLS,
  ROWS,
  MAX_SCORE,
  newGrid,
  findGroup,
  applyGravity,
  resolveTap,
  slamRow,
  comboMult,
  xpForClear,
  xpNeeded,
  scoreForClear,
  type Grid,
  type Cell,
  type Rng,
} from './logic';

// --- Helpers de test ---

/** Tuile couleur. */
function t(color: number): Cell {
  return { color, kind: 'tile', gold: false };
}

/**
 * Construit une grille depuis des chaînes, alignées en BAS (la gravité tire vers le bas).
 * '.' = vide, digit = index de couleur, 'S' = pierre, 'M' = mine.
 */
function gridFrom(rows: string[]): Grid {
  const grid: Grid = Array.from({ length: ROWS }, () => Array<Cell | null>(COLS).fill(null));
  const start = ROWS - rows.length;
  rows.forEach((row, i) => {
    const y = start + i;
    for (let x = 0; x < COLS; x++) {
      const ch = row[x] ?? '.';
      if (ch === '.') grid[y][x] = null;
      else if (ch === 'S') grid[y][x] = { color: -1, kind: 'stone', gold: false };
      else if (ch === 'M') grid[y][x] = { color: -1, kind: 'mine', gold: false };
      else grid[y][x] = t(Number(ch));
    }
  });
  return grid;
}

/** RNG déterministe (LCG 32 bits) pour les tests de spawn. */
function seededRng(seed = 1): Rng {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Clé lisible 'x,y' pour comparer des groupes indépendamment de l'ordre. */
function keys(cells: Array<[number, number]>): string[] {
  return cells.map(([x, y]) => `${x},${y}`).sort();
}

// --- newGrid ---

describe('newGrid', () => {
  it('remplit les dernières rangées et laisse le haut vide', () => {
    const grid = newGrid(seededRng(42), 4);
    for (let x = 0; x < COLS; x++) {
      for (let y = ROWS - 4; y < ROWS; y++) {
        expect(grid[y][x]).not.toBeNull();
        expect(grid[y][x]!.kind).toBe('tile');
      }
      for (let y = 0; y < ROWS - 4; y++) {
        expect(grid[y][x]).toBeNull();
      }
    }
  });
});

// --- findGroup ---

describe('findGroup', () => {
  it('retourne tout un groupe en L', () => {
    const grid = gridFrom(['0.....', '0.....', '00....']);
    expect(keys(findGroup(grid, 0, 7))).toEqual(['0,5', '0,6', '0,7', '1,7']);
  });

  it('retourne seulement la tuile elle-même si isolée', () => {
    const grid = gridFrom(['010...']);
    expect(findGroup(grid, 1, 7)).toEqual([[1, 7]]);
  });

  it("n'inclut jamais une pierre ou une mine", () => {
    const grid = gridFrom(['0S0...']);
    expect(findGroup(grid, 0, 7)).toEqual([[0, 7]]);
  });

  it('renvoie [] hors plateau', () => {
    const grid = gridFrom(['00....']);
    expect(findGroup(grid, -1, 7)).toEqual([]);
    expect(findGroup(grid, 0, 99)).toEqual([]);
  });
});

// --- applyGravity ---

describe('applyGravity', () => {
  it('fait tomber les tuiles en bas en gardant l’ordre', () => {
    const grid: Grid = Array.from({ length: ROWS }, () => Array<Cell | null>(COLS).fill(null));
    grid[0][0] = t(1);
    grid[2][0] = t(2);
    applyGravity(grid);
    expect(grid[7][0]?.color).toBe(2);
    expect(grid[6][0]?.color).toBe(1);
    expect(grid[5][0]).toBeNull();
  });

  it('laisse une colonne déjà en bas inchangée', () => {
    const grid: Grid = Array.from({ length: ROWS }, () => Array<Cell | null>(COLS).fill(null));
    grid[7][0] = t(1);
    applyGravity(grid);
    expect(grid[7][0]?.color).toBe(1);
    expect(grid[6][0]).toBeNull();
  });
});

// --- resolveTap ---

describe('resolveTap', () => {
  it('retire un groupe ≥2 et fait tomber les tuiles au-dessus', () => {
    const grid = gridFrom(['2.....', '0.....', '0.....']);
    const res = resolveTap(grid, 0, 7);
    expect(res).not.toBeNull();
    expect(res!.removed.length).toBe(2);
    expect(grid[7][0]?.color).toBe(2);
    expect(grid[6][0]).toBeNull();
    expect(grid[5][0]).toBeNull();
  });

  it('renvoie null (grille inchangée) si le groupe fait < 2', () => {
    const grid = gridFrom(['1.....']);
    const before = JSON.stringify(grid);
    expect(resolveTap(grid, 0, 7)).toBeNull();
    expect(JSON.stringify(grid)).toBe(before);
  });
});

// --- slamRow (vague de 10 s) ---

describe('slamRow', () => {
  it('pousse les rangées vers le haut et ajoute une rangée pleine en bas', () => {
    const grid: Grid = Array.from({ length: ROWS }, () => Array<Cell | null>(COLS).fill(null));
    grid[1][0] = t(3);
    slamRow(grid, seededRng(7));
    expect(grid[0][0]?.color).toBe(3); // ancienne rangée 1 → rangée 0
    for (let x = 0; x < COLS; x++) expect(grid[ROWS - 1][x]).not.toBeNull();
  });

  it('overflow=false si la rangée du haut est vide', () => {
    const grid = gridFrom(['0.....']);
    expect(slamRow(grid, seededRng(1)).overflow).toBe(false);
  });

  it('overflow=true si la rangée du haut est occupée', () => {
    const grid: Grid = Array.from({ length: ROWS }, () => Array<Cell | null>(COLS).fill(null));
    grid[0][2] = t(1);
    expect(slamRow(grid, seededRng(1)).overflow).toBe(true);
  });
});

// --- Progression (point 3) ---

describe('comboMult', () => {
  it('chain 1 → ×1, +0.25 par maillon enchaîné', () => {
    expect(comboMult(1)).toBe(1);
    expect(comboMult(2)).toBe(1.25);
    expect(comboMult(4)).toBe(1.75);
  });

  it('plafonne à ×3 (chain ≥ 9)', () => {
    expect(comboMult(9)).toBe(3);
    expect(comboMult(50)).toBe(3);
  });
});

describe('xpForClear', () => {
  it('courbe quadratique floor(n²/2)', () => {
    expect(xpForClear(0)).toBe(0);
    expect(xpForClear(2)).toBe(2);
    expect(xpForClear(4)).toBe(8);
    expect(xpForClear(8)).toBe(32);
  });
});

describe('xpNeeded', () => {
  it('courbe croissante 8 + 6×level', () => {
    expect(xpNeeded(0)).toBe(8);
    expect(xpNeeded(1)).toBe(14);
    expect(xpNeeded(2)).toBe(20);
    expect(xpNeeded(5)).toBeGreaterThan(xpNeeded(4));
  });
});

describe('scoreForClear', () => {
  it('base : couleur ×10, pierre ×20, gold ×50', () => {
    expect(scoreForClear(10, 0, 0, 1, 1)).toBe(100);
    expect(scoreForClear(0, 2, 1, 1, 1)).toBe(90);
  });

  it('applique combo et scoreMult (avec floor)', () => {
    expect(scoreForClear(5, 0, 0, 2, 1)).toBe(62); // floor(50 × 1.25)
    expect(scoreForClear(10, 0, 0, 1, 1.5)).toBe(150);
  });

  it('plafonne à MAX_SCORE', () => {
    expect(scoreForClear(1_000_000, 0, 0, 9, 2)).toBe(MAX_SCORE);
  });
});