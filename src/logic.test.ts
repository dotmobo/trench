import { describe, it, expect } from 'vitest';
import {
  COLS,
  ROWS,
  newGrid,
  findGroup,
  applyGravity,
  resolveTap,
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
    // 3 rangées en bas : (0,5),(0,6) verticaux + (0,7),(1,7) horizontal.
    const grid = gridFrom(['0.....', '0.....', '00....']);
    expect(keys(findGroup(grid, 0, 7))).toEqual(['0,5', '0,6', '0,7', '1,7']);
  });

  it('retourne seulement la tuile elle-même si isolée', () => {
    const grid = gridFrom(['010...']);
    expect(findGroup(grid, 1, 7)).toEqual([[1, 7]]);
  });

  it("n'inclut jamais une pierre ou une mine", () => {
    // (0,7)=0 et (2,7)=0 séparés par une pierre en (1,7).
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
    grid[0][0] = t(1); // haut
    grid[2][0] = t(2); // milieu
    applyGravity(grid);
    expect(grid[7][0]?.color).toBe(2); // le plus bas reste en bas
    expect(grid[6][0]?.color).toBe(1); // l'autre juste au-dessus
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
    // Colonne 0 : couleur 2 en haut, deux 0 en dessous (groupe de 2 exactement).
    const grid = gridFrom(['2.....', '0.....', '0.....']);
    const res = resolveTap(grid, 0, 7); // tap le groupe de 0
    expect(res).not.toBeNull();
    expect(res!.removed.length).toBe(2);
    // Les deux 0 partis → le 2 tombe en bas.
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