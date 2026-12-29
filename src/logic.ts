// Logique pure du jeu « 10-Second Depths » — aucun import Phaser (testable avec vitest).
// Point 1 : modèle + cœur tap-clear + gravité. Point 2 : vague de 10 s (slamRow).
// Point 3 : progression (score, XP, niveaux, combo).
// (stone/mine : point 4 ; mods : point 5.)

import { PALETTE } from './palette';

// --- Constantes de grille ---

export const COLS = 6;
export const ROWS = 8;

/** Couleurs des tuiles (palette Steam Lords) — choisies pour être distinguables. */
export const TILE_COLORS: readonly number[] = [
  PALETTE.rust,
  PALETTE.sand,
  PALETTE.indigo,
  PALETTE.teal,
  PALETTE.leaf,
];

/** Score maximum atteignable. */
export const MAX_SCORE = 999_999;

/** Durée d'une vague (secondes) — le thème central du jeu. */
export const WAVE_SECONDS = 10;

// --- Modèle ---

/** Type de tuile. `stone`/`mine` sont servis dès le point 4. */
export type TileKind = 'tile' | 'stone' | 'mine';

export interface Cell {
  /** Index dans TILE_COLORS ; -1 pour pierre/mine (pas de couleur). */
  readonly color: number;
  readonly kind: TileKind;
  readonly gold: boolean;
}

/** `grid[y][x]` avec y=0 en haut, x=0 à gauche. `null` = vide. */
export type Grid = (Cell | null)[][];

/** Générateur aléatoire [0,1) — injecté pour les tests (seedé). */
export type Rng = () => number;

// --- Helpers internes ---

function inBounds(x: number, y: number): boolean {
  return x >= 0 && x < COLS && y >= 0 && y < ROWS;
}

function randomColor(rng: Rng): number {
  return Math.floor(rng() * TILE_COLORS.length);
}

/** Crée une tuile couleur (au point 1, seul kind produit). */
function colorTile(rng: Rng): Cell {
  return { color: randomColor(rng), kind: 'tile', gold: false };
}

// --- Génération ---

/** Remplit les `filledRows` dernières rangées de tuiles couleur ; le haut reste vide. */
export function newGrid(rng: Rng, filledRows: number = 4): Grid {
  const grid: Grid = Array.from({ length: ROWS }, () => Array<Cell | null>(COLS).fill(null));
  for (let y = ROWS - filledRows; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      grid[y][x] = colorTile(rng);
    }
  }
  return grid;
}

// --- Détection de groupe ---

/**
 * Flood fill 4-connecté des tuiles de même couleur (kind 'tile') depuis (x,y).
 * Renvoie [] si le départ est vide, pierre/mine, ou hors plateau.
 */
export function findGroup(grid: Grid, x: number, y: number): Array<[number, number]> {
  if (!inBounds(x, y)) return [];
  const start = grid[y][x];
  if (!start || start.kind !== 'tile') return [];

  const color = start.color;
  const seen = new Set<number>();
  const stack: Array<[number, number]> = [[x, y]];
  const out: Array<[number, number]> = [];

  while (stack.length > 0) {
    const [cx, cy] = stack.pop() as [number, number];
    if (!inBounds(cx, cy)) continue;
    const key = cy * COLS + cx;
    if (seen.has(key)) continue;
    const cell = grid[cy][cx];
    if (!cell || cell.kind !== 'tile' || cell.color !== color) continue;
    seen.add(key);
    out.push([cx, cy]);
    stack.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
  }
  return out;
}

// --- Gravité ---

/** Compacte chaque colonne vers le bas en gardant l'ordre (mute la grille). */
export function applyGravity(grid: Grid): void {
  for (let x = 0; x < COLS; x++) {
    let write = ROWS - 1;
    for (let y = ROWS - 1; y >= 0; y--) {
      const cell = grid[y][x];
      if (cell !== null) {
        if (write !== y) {
          grid[write][x] = cell;
          grid[y][x] = null;
        }
        write--;
      }
    }
  }
}

// --- Résolution d'un tap ---

export interface TapResult {
  /** Positions [x, y] des tuiles retirées (avant gravité). */
  readonly removed: Array<[number, number]>;
}

/**
 * Tap sur (x,y) : si le groupe de même couleur fait ≥ 2, le retire + applique la gravité.
 * Renvoie null si le groupe fait < 2 (grille inchangée).
 */
export function resolveTap(grid: Grid, x: number, y: number): TapResult | null {
  const group = findGroup(grid, x, y);
  if (group.length < 2) return null;
  for (const [cx, cy] of group) grid[cy][cx] = null;
  applyGravity(grid);
  return { removed: group };
}

// --- Vague de 10 secondes ---

/**
 * Une rangée slampe en bas : toute la grille est poussée d'une rangée vers le haut,
 * puis une nouvelle rangée pleine est ajoutée en bas.
 * Renvoie `overflow: true` si la rangée du haut était occupée (débordement → mort).
 */
export function slamRow(grid: Grid, rng: Rng): { overflow: boolean } {
  const overflow = grid[0].some((c) => c !== null);
  for (let y = 0; y < ROWS - 1; y++) grid[y] = grid[y + 1];
  grid[ROWS - 1] = Array.from({ length: COLS }, () => colorTile(rng));
  return { overflow };
}

// --- Progression (point 3) ---

/** Multiplicateur de combo : ×1 à chain 1, +0.25 par maillon enchaîné, plafond ×3. */
export function comboMult(chain: number): number {
  return Math.min(1 + 0.25 * (chain - 1), 3);
}

/** XP gagnée pour `n` tuiles retirées d'un coup (courbe quadratique). */
export function xpForClear(n: number): number {
  return Math.floor((n * n) / 2);
}

/** XP nécessaire pour passer du niveau `level` au suivant. */
export function xpNeeded(level: number): number {
  return 8 + level * 6;
}

/**
 * Score d'un clear : base par tuile (couleur ×10, pierre ×20, gold ×50)
 * × scoreMult × combo, borné à MAX_SCORE.
 * stones/golds valent 0 au point 3 (tuiles spéciales au point 4).
 */
export function scoreForClear(removed: number, stones: number, golds: number, chain: number, scoreMult: number): number {
  const raw = (removed * 10 + stones * 20 + golds * 50) * scoreMult * comboMult(chain);
  return Math.min(Math.floor(raw), MAX_SCORE);
}