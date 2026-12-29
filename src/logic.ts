// Logique pure du jeu « 10-Second Depths » — aucun import Phaser (testable avec vitest).
// Point 1 : modèle + cœur tap-clear + gravité. Point 2 : vague de 10 s (slamRow).
// Point 3 : progression (score, XP, niveaux, combo). Point 4 : pierres + mines (chaînes).
// (mods : point 5.)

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

/** Taux de spawn des tuiles spéciales (à calibrer au point 10). */
export const STONE_RATE = 0.08;
export const MINE_RATE = 0.05;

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

/** Les 4 voisins orthogonaux. */
const ORTHO: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function randomColor(rng: Rng): number {
  return Math.floor(rng() * TILE_COLORS.length);
}

/** Une cellule au spawn : mine (~5 %), pierre (~8 %) ou tuile couleur. */
function spawnTile(rng: Rng): Cell {
  const roll = rng();
  if (roll < MINE_RATE) return { color: -1, kind: 'mine', gold: false };
  if (roll < MINE_RATE + STONE_RATE) return { color: -1, kind: 'stone', gold: false };
  return { color: randomColor(rng), kind: 'tile', gold: false };
}

// --- Génération ---

/** Remplit les `filledRows` dernières rangées de tuiles couleur ; le haut reste vide. */
export function newGrid(rng: Rng, filledRows: number = 4): Grid {
  const grid: Grid = Array.from({ length: ROWS }, () => Array<Cell | null>(COLS).fill(null));
  for (let y = ROWS - filledRows; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      grid[y][x] = spawnTile(rng);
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
  /** Toutes les positions retirées (couleur, pierres, mines), avant gravité. */
  readonly removed: Array<[number, number]>;
  /** Compteurs pour le score : tuiles couleur, pierres craélées, mines explosées, tuiles gold. */
  readonly tiles: number;
  readonly stones: number;
  readonly mines: number;
  readonly golds: number;
}

/**
 * Tap sur (x,y) : si le groupe de même couleur fait ≥ 2, le retire, puis résolution en
 * chaîne jusqu'à stabilisation — une pierre adjacente à une tuile couleur retirée se
 * craèle ; une mine adjacente à une cellule retirée (ou touchée par une explosion)
 * explose en 3×3. Applique la gravité.
 * Renvoie null si le groupe fait < 2 (grille inchangée) — grille alors inchangée.
 */
export function resolveTap(grid: Grid, x: number, y: number): TapResult | null {
  const group = findGroup(grid, x, y);
  if (group.length < 2) return null;

  const set = new Set<number>();
  for (const [cx, cy] of group) set.add(cy * COLS + cx);
  const exploded = new Set<number>();

  // Boucle jusqu'à stabilisation : le set ne fait que grossir (borné) → terminaison garantie.
  let changed = true;
  while (changed) {
    changed = false;
    for (let cy = 0; cy < ROWS; cy++) {
      for (let cx = 0; cx < COLS; cx++) {
        const key = cy * COLS + cx;
        const cell = grid[cy][cx];
        if (!cell) continue;
        if (set.has(key)) {
          // Toute mine du set explose : déclenchée par adjacence ou touchée par une explosion (chaîne).
          if (cell.kind === 'mine' && !exploded.has(key)) {
            exploded.add(key);
            for (let by = cy - 1; by <= cy + 1; by++) {
              for (let bx = cx - 1; bx <= cx + 1; bx++) {
                if (!inBounds(bx, by)) continue;
                const bkey = by * COLS + bx;
                if (grid[by][bx] && !set.has(bkey)) { set.add(bkey); changed = true; }
              }
            }
          }
          continue;
        }
        const adjacentRemoved = (pred: (c: Cell) => boolean): boolean =>
          ORTHO.some(([dx, dy]) => {
            const nx = cx + dx;
            const ny = cy + dy;
            if (!inBounds(nx, ny) || !set.has(ny * COLS + nx)) return false;
            const nc = grid[ny][nx];
            return nc !== null && pred(nc);
          });
        // Pierre : adjacente à une tuile couleur retirée. Mine : adjacente à une cellule retirée.
        if (cell.kind === 'stone' && adjacentRemoved((c) => c.kind === 'tile')) { set.add(key); changed = true; }
        else if (cell.kind === 'mine' && adjacentRemoved(() => true)) { set.add(key); changed = true; }
      }
    }
  }

  let tiles = 0;
  let stones = 0;
  let mines = 0;
  let golds = 0;
  const removed: Array<[number, number]> = [];
  for (const key of set) {
    const cx = key % COLS;
    const cy = Math.floor(key / COLS);
    const cell = grid[cy][cx] as Cell;
    if (cell.kind === 'stone') stones++;
    else if (cell.kind === 'mine') mines++;
    else { tiles++; if (cell.gold) golds++; }
    removed.push([cx, cy]);
    grid[cy][cx] = null;
  }
  applyGravity(grid);
  return { removed, tiles, stones, mines, golds };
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
  grid[ROWS - 1] = Array.from({ length: COLS }, () => spawnTile(rng));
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