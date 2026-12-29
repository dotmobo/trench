// Logique pure du jeu « Trench » — aucun import Phaser (testable avec vitest).
// Point 1 : modèle + cœur tap-clear + gravité. Point 2 : vague de 10 s (slamRow).
// Point 3 : progression (score, XP, niveaux, combo). Point 4 : pierres + mines (chaînes).
// Point 5 : mods/pouvoirs (draft roguelite) + bouclier.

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

/** Une cellule au spawn : mine (~5 %), pierre (~8 %) ou tuile couleur (or selon goldChance). */
function spawnTile(rng: Rng, goldChance: number): Cell {
  const roll = rng();
  if (roll < MINE_RATE) return { color: -1, kind: 'mine', gold: false };
  if (roll < MINE_RATE + STONE_RATE) return { color: -1, kind: 'stone', gold: false };
  const gold = goldChance > 0 && rng() < goldChance;
  return { color: randomColor(rng), kind: 'tile', gold };
}

// --- Génération ---

/** Remplit les `filledRows` dernières rangées de tuiles couleur ; le haut reste vide. */
export function newGrid(rng: Rng, filledRows: number = 4): Grid {
  const grid: Grid = Array.from({ length: ROWS }, () => Array<Cell | null>(COLS).fill(null));
  for (let y = ROWS - filledRows; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      grid[y][x] = spawnTile(rng, 0);
    }
  }
  if (!hasMoves(grid)) shuffleGrid(grid, rng); // sans coup jouable au démarrage, le joueur est bloqué jusqu'à la 1re vague
  return grid;
}

// --- Détection de groupe ---

export const RUSH_THRESHOLD = 10; // playtest 29/12 : à 5, le plateau trainait en zone morte (6-15 tuiles, petits taps épars).
export const BOARD_CLEAR_BONUS = 500;

/** Nb de tuiles cliquables (or compris ; pierre/mine exclues) — détection de vague RUSH. */
export function countClearable(grid: Grid): number {
  let n = 0;
  for (const row of grid) for (const cell of row) if (cell && cell.kind === 'tile') n++;
  return n;
}

/** Taille minimale d'un groupe pour qu'un tap soit valide. */
export const MIN_GROUP = 3;

/** Existe-t-il un coup valide (groupe connecté ≥ MIN_GROUP) ? */
export function hasMoves(grid: Grid): boolean {
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const c = grid[y][x];
      if (c && c.kind === 'tile' && findGroup(grid, x, y).length >= MIN_GROUP) return true;
    }
  }
  return false;
}

/**
 * Permute les couleurs des tuiles en place (pierres/mines immobiles, or suivi de sa tuile).
 * Retente jusqu'à 30 fois d'obtenir un coup possible ; sinon garde la dernière permutation
 * (cas rarissime : multiset sans trinome possible — la vague suivante débloquera).
 */
export function shuffleGrid(grid: Grid, rng: Rng): void {
  const positions: Array<[number, number]> = [];
  const originals: Cell[] = [];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const c = grid[y][x];
      if (c && c.kind === 'tile') {
        positions.push([x, y]);
        originals.push(c);
      }
    }
  }
  for (let attempt = 0; attempt < 30; attempt++) {
    const shuffled = originals.slice();
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    positions.forEach(([x, y], i) => {
      grid[y][x] = shuffled[i];
    });
    if (hasMoves(grid)) return;
  }
}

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
  /** Cellules repeintes (Paint) — position avant gravité + nouvelle couleur/or. */
  readonly painted: Array<{ x: number; y: number; color: number; gold: boolean }>;
}

/**
 * Tap sur (x,y) : si le groupe de même couleur fait ≥ 2, le retire, puis résolution en
 * chaîne jusqu'à stabilisation — une pierre adjacente à une tuile couleur retirée se
 * craèle (et explose si Dynamite) ; une mine adjacente à une cellule retirée (ou touchée
 * par une explosion) explose en 3×3. Applique les mods : Bomb (zone autour du tap),
 * Cross (ligne + colonne), Paint (recolorie les voisines), puis la gravité.
 * Renvoie null si le groupe fait < 2 (grille inchangée).
 */
export function resolveTap(grid: Grid, x: number, y: number, mods: Mods = freshMods()): TapResult | null {
  const group = findGroup(grid, x, y);
  if (group.length < MIN_GROUP) return null;
  const groupColor = grid[y][x]!.color;

  const set = new Set<number>();
  for (const [cx, cy] of group) set.add(cy * COLS + cx);

  // Bomb : zone (2r+1)² autour du tap. Cross : ligne + colonne du tap.
  if (mods.bombRadius > 0 || mods.cross > 0) {
    const addArea = (x0: number, y0: number, x1: number, y1: number): void => {
      for (let cy = y0; cy <= y1; cy++) {
        for (let cx = x0; cx <= x1; cx++) {
          if (!inBounds(cx, cy)) continue;
          const key = cy * COLS + cx;
          if (grid[cy][cx] && !set.has(key)) set.add(key);
        }
      }
    };
    if (mods.bombRadius > 0) {
      addArea(x - mods.bombRadius, y - mods.bombRadius, x + mods.bombRadius, y + mods.bombRadius);
    }
    if (mods.cross > 0) {
      addArea(0, y, COLS - 1, y);
      addArea(x, 0, x, ROWS - 1);
    }
  }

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
          // Mines : explosion 3×3 (adjacence ou touchée par une explosion → chaîne).
          // Pierres : explosent aussi si Dynamite (rayon = niveau du pouvoir).
          const radius = cell.kind === 'mine' ? 1 : (cell.kind === 'stone' && mods.dynamite > 0 ? mods.dynamite : 0);
          if (radius > 0 && !exploded.has(key)) {
            exploded.add(key);
            for (let by = cy - radius; by <= cy + radius; by++) {
              for (let bx = cx - radius; bx <= cx + radius; bx++) {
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

  // Paint : recolorie les tuiles (hors set) à distance Manhattan ≤ paintRadius d'une
  // cellule retirée — elles restent sur le plateau, avec la couleur du groupe.
  const painted: Array<{ x: number; y: number; color: number; gold: boolean }> = [];
  if (mods.paintRadius > 0) {
    const removedPos = [...set].map((skey) => [skey % COLS, Math.floor(skey / COLS)] as const);
    for (let cy = 0; cy < ROWS; cy++) {
      for (let cx = 0; cx < COLS; cx++) {
        const cell = grid[cy][cx];
        if (!cell || cell.kind !== 'tile' || set.has(cy * COLS + cx)) continue;
        const near = removedPos.some(([sx, sy]) => Math.abs(sx - cx) + Math.abs(sy - cy) <= mods.paintRadius);
        if (!near) continue;
        grid[cy][cx] = { ...cell, color: groupColor };
        painted.push({ x: cx, y: cy, color: groupColor, gold: cell.gold });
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
  return { removed, tiles, stones, mines, golds, painted };
}

// --- Vague de 10 secondes ---

/**
 * Une rangée slampe en bas : toute la grille est poussée d'une rangée vers le haut,
 * puis une nouvelle rangée pleine est ajoutée en bas.
 * Renvoie `overflow: true` si la rangée du haut était occupée (débordement → mort).
 * Bouclier : si overflow et `mods.shields > 0` → le bouclier est consommé, les 2 rangées
 * du haut sont vidées et `shieldUsed: true` (le run continue au lieu de mourir).
 */
/** Rangées ajoutées par slam selon le niveau : 2 (L1-3) → 7 (L20+, plafond). Le palier max arrive
 *  quand le joueur a pris toutes les améliorations (~20 drafts) : le mur final exige le build complet. */
export function slamRowsForLevel(level: number): number {
  return Math.min(7, 2 + Math.floor(level / 4));
}

export function slamRow(grid: Grid, rng: Rng, mods?: Mods, rows: number = 1): { overflow: boolean; shieldUsed: boolean } {
  // Overflow détecté pendant la poussée, puis bouclier résolu UNE FOIS à la fin : on vide
  // les 2 rangées du haut de l'état FINAL → le visuel « détruire les 2 du haut » correspond toujours.
  let overflow = false;
  for (let i = 0; i < rows; i++) {
    if (grid[0].some((c) => c !== null)) overflow = true;
    for (let y = 0; y < ROWS - 1; y++) grid[y] = grid[y + 1];
    grid[ROWS - 1] = Array.from({ length: COLS }, () => spawnTile(rng, mods?.goldChance ?? 0));
  }
  if (overflow && mods && mods.shields > 0) {
    mods.shields--;
    grid[0] = Array.from({ length: COLS }, () => null);
    grid[1] = Array.from({ length: COLS }, () => null);
    return { overflow: false, shieldUsed: true };
  }
  return { overflow, shieldUsed: false };
}

// --- Progression (point 3) ---

/** Multiplicateur de combo : ×1 à chain 1, +0.25 par maillon enchaîné, plafond ×3. */
export function comboMult(chain: number): number {
  return Math.min(1 + 0.25 * (chain - 1), 3);
}

/** XP gagnée pour `n` tuiles retirées d'un coup (courbe quadratique). */
export function xpForClear(n: number): number {
  return n * 2; // linéaire : le quadratique (n²/2) faisait décoller les niveaux avec les chaines de mines.
}

/** XP nécessaire pour passer du niveau `level` au suivant. */
export function xpNeeded(level: number): number {
  return 20 + level * 10; // réglé le 29/12 : l'ancienne courbe (8+6L) faisait monter trop vite.
}

/**
 * Score d'un clear : base par tuile (couleur ×10, pierre ×20, gold ×50)
 * × scoreMult × combo, borné à MAX_SCORE.
 */
export function scoreForClear(removed: number, stones: number, golds: number, chain: number, scoreMult: number): number {
  const raw = (removed * 10 + stones * 20 + golds * 50) * scoreMult * comboMult(chain);
  return Math.min(Math.floor(raw), MAX_SCORE);
}

// --- Mods / pouvoirs (point 5) ---

/** Effets des pouvoirs choisis au draft ; `freshMods()` = aucune modification. */
export interface Mods {
  /** Secondes ajoutées à chaque vague (Stretch). */
  waveBonus: number;
  /** Rayon d'explosion autour du tap (Bomb) ; 0 = off. */
  bombRadius: number;
  /** Rayon (Manhattan) de recoloriage des voisines (Paint) ; 0 = off. */
  paintRadius: number;
  /** Secondes ajoutées à la fenêtre de combo (Combo). */
  comboBonus: number;
  /** Multiplicateur d'XP (Study) — défaut 1. */
  xpMult: number;
  /** Multiplicateur de score (Treasure) — défaut 1. */
  scoreMult: number;
  /** 1 = ligne + colonne du tap (Cross). */
  cross: number;
  /** Boucliers disponibles (Shield) : survivent à un débordement. */
  shields: number;
  /** Chance de tuile or au spawn (Gold). */
  goldChance: number;
  /** Rayon d'explosion des pierres craélées (Dynamite) ; 0 = craèlement simple. */
  dynamite: number;
}

export function freshMods(): Mods {
  return {
    waveBonus: 0, bombRadius: 0, paintRadius: 0, comboBonus: 0,
    xpMult: 1, scoreMult: 1, cross: 0, shields: 0, goldChance: 0, dynamite: 0,
  };
}

export type UpgradeId =
  | 'stretch' | 'bomb' | 'paint' | 'combo' | 'study'
  | 'treasure' | 'cross' | 'shield' | 'gold' | 'dynamite';

export interface UpgradeDef {
  readonly id: UpgradeId;
  readonly name: string;
  readonly desc: string;
  /** Nombre maximal de stacks. */
  readonly max: number;
}

/** Les 10 pouvoirs (texte EN — in-game). */
export const UPGRADES: readonly UpgradeDef[] = [
  { id: 'stretch', name: 'STRETCH', desc: '+2s per wave', max: 3 },
  { id: 'bomb', name: 'BOMB', desc: 'Clears explode 3x3 around tap', max: 1 },
  { id: 'paint', name: 'PAINT', desc: 'Repaints neighbors of the group', max: 2 },
  { id: 'combo', name: 'COMBO', desc: '+1.5s combo window', max: 3 },
  { id: 'study', name: 'STUDY', desc: '+50% XP', max: 2 },
  { id: 'treasure', name: 'TREASURE', desc: '+50% score', max: 3 },
  { id: 'cross', name: 'CROSS', desc: 'Clears row + column of tap', max: 1 },
  { id: 'shield', name: 'SHIELD', desc: 'Survive one overflow', max: 2 },
  { id: 'gold', name: 'GOLD', desc: '10% gold tiles', max: 2 },
  { id: 'dynamite', name: 'DYNAMITE', desc: 'Crumbling stones explode', max: 1 },
];

/** Stacks possédés par pouvoir (0 au début d'un run). */
export function freshOwned(): Record<UpgradeId, number> {
  return Object.fromEntries(UPGRADES.map((u) => [u.id, 0])) as Record<UpgradeId, number>;
}

/** Applique un pouvoir : incrémente le champ correspondant de `mods` (mute). */
export function applyUpgrade(mods: Mods, id: UpgradeId): void {
  switch (id) {
    case 'stretch': mods.waveBonus += 2; break;
    case 'bomb': mods.bombRadius += 1; break;
    case 'paint': mods.paintRadius += 1; break;
    case 'combo': mods.comboBonus += 1.5; break;
    case 'study': mods.xpMult += 0.5; break;
    case 'treasure': mods.scoreMult += 0.5; break;
    case 'cross': mods.cross = 1; break;
    case 'shield': mods.shields += 1; break;
    case 'gold': mods.goldChance += 0.1; break;
    case 'dynamite': mods.dynamite += 1; break;
  }
}

/**
 * Tire `count` pouvoirs DISTINCTS non maxés (`owned[id] < max`) — shuffle partiel
 * Fisher-Yates. Pool vide ou < count → renvoie moins de cartes (ou []).
 */
export function draft(rng: Rng, owned: Record<UpgradeId, number>, count: number = 3): UpgradeId[] {
  const pool = UPGRADES.filter((u) => (owned[u.id] ?? 0) < u.max).map((u) => u.id);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return pool.slice(0, count);
}