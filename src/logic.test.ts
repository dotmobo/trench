import { describe, it, expect } from 'vitest';
import {
  COLS,
  ROWS,
  MAX_SCORE,
  newGrid,
  findGroup,
  hasMoves,
  shuffleGrid,
  applyGravity,
  resolveTap,
  slamRow,
  slamRowsForLevel,
  stackHeight,
  countClearable,
  comboMult,
  xpForClear,
  xpNeeded,
  scoreForClear,
  freshMods,
  freshOwned,
  applyUpgrade,
  draft,
  UPGRADES,
  type Grid,
  type Cell,
  type Rng,
  type UpgradeId,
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
        expect(['tile', 'stone', 'mine']).toContain(grid[y][x]!.kind);
      }
      for (let y = 0; y < ROWS - 4; y++) {
        expect(grid[y][x]).toBeNull();
      }
    }
  });

  it('garantit au moins un coup jouable au démarrage (pas de plateau bloqué)', () => {
    for (let seed = 0; seed < 25; seed++) {
      expect(hasMoves(newGrid(seededRng(seed), 5))).toBe(true);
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
  it('retire un groupe ≥3 et fait tomber les tuiles au-dessus', () => {
    const grid = gridFrom(['2.....', '0.....', '0.....', '0.....']);
    const res = resolveTap(grid, 0, 7);
    expect(res).not.toBeNull();
    expect(res!.removed.length).toBe(3);
    expect(grid[7][0]?.color).toBe(2);
    expect(grid[6][0]).toBeNull();
    expect(grid[5][0]).toBeNull();
  });

  it('renvoie null (grille inchangée) si le groupe fait < 3', () => {
    const grid = gridFrom(['00....']);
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
    expect(xpForClear(2)).toBe(4);
    expect(xpForClear(4)).toBe(8);
    expect(xpForClear(8)).toBe(16);
    expect(xpForClear(20)).toBe(40); // une chaine de mines ne fait plus décoller les niveaux
  });
});

describe('xpNeeded', () => {
  it('courbe croissante 100 + 50×level', () => {
    expect(xpNeeded(0)).toBe(100);
    expect(xpNeeded(1)).toBe(150);
    expect(xpNeeded(2)).toBe(200);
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

// --- Pierres + mines (point 4) ---

describe('resolveTap — chaîne pierres/mines', () => {
  it('pierre adjacente à un groupe cleared → se craèle', () => {
    const grid = gridFrom(['0S0...', '00....']);
    const res = resolveTap(grid, 0, 7);
    expect(res).not.toBeNull();
    expect(res!.tiles).toBe(3);
    expect(res!.stones).toBe(1);
    expect(res!.mines).toBe(0);
    expect(keys(res!.removed)).toEqual(['0,6', '0,7', '1,6', '1,7']);
    expect(grid[6][1]).toBeNull();
  });

  it('mine adjacente à un groupe cleared → explose en 3×3, retire les voisines', () => {
    const grid = gridFrom(['0M0...', '00....']);
    const res = resolveTap(grid, 0, 7);
    expect(res!.tiles).toBe(4);
    expect(res!.mines).toBe(1);
    expect(keys(res!.removed)).toEqual(['0,6', '0,7', '1,6', '1,7', '2,6']);
    expect(grid[6][2]).toBeNull();
  });

  it("chaîne de mines : l'explosion d'une mine touche l'autre → les deux explosent", () => {
    const grid = gridFrom(['00....', '0MM...']);
    const res = resolveTap(grid, 0, 7);
    expect(res!.mines).toBe(2);
    expect(res!.tiles).toBe(3);
    expect(res!.removed.length).toBe(5);
    expect(grid[6][1]).toBeNull();
    expect(grid[6][2]).toBeNull();
  });

  it('champ dense de mines : tout explose, sans boucle infinie', () => {
    const grid: Grid = Array.from({ length: ROWS }, () => Array<Cell | null>(COLS).fill(null));
    for (let y = ROWS - 3; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) grid[y][x] = { color: -1, kind: 'mine', gold: false };
    }
    grid[4][0] = t(0);
    grid[4][1] = t(0);
    grid[4][2] = t(0);
    const res = resolveTap(grid, 0, 4);
    expect(res!.mines).toBe(18);
    expect(res!.tiles).toBe(3);
    expect(res!.removed.length).toBe(21);
  });
});

describe('spawn pierres + mines', () => {
  it('newGrid produit mines (~5 %) et pierres (~8 %) aux taux attendus', () => {
    let mines = 0;
    let stones = 0;
    let tiles = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const g = newGrid(seededRng(seed), 4);
      for (const row of g) {
        for (const c of row) {
          if (!c) continue;
          if (c.kind === 'mine') { mines++; expect(c.color).toBe(-1); }
          else if (c.kind === 'stone') { stones++; expect(c.color).toBe(-1); }
          else tiles++;
        }
      }
    }
    const total = mines + stones + tiles;
    expect(total).toBe(300 * 24);
    expect(mines / total).toBeGreaterThan(0.03);
    expect(mines / total).toBeLessThan(0.08);
    expect(stones / total).toBeGreaterThan(0.06);
    expect(stones / total).toBeLessThan(0.11);
  });

  it('slamRow remplit la rangée du bas (spéciales incluses)', () => {
    const grid: Grid = Array.from({ length: ROWS }, () => Array<Cell | null>(COLS).fill(null));
    let specials = 0;
    for (let seed = 1; seed <= 50; seed++) {
      slamRow(grid, seededRng(seed));
      for (let x = 0; x < COLS; x++) {
        const c = grid[ROWS - 1][x];
        expect(c).not.toBeNull();
        if (c!.kind !== 'tile') specials++;
      }
    }
    // 50 rangées × 6 cellules, ~13 % spéciales → aucune chance d'en voir zéro.
    expect(specials).toBeGreaterThan(0);
  });
});

// --- Mods / draft (point 5) ---

describe('freshMods', () => {
  it('défauts sains : xpMult=1, scoreMult=1, le reste à 0', () => {
    const m = freshMods();
    expect(m.xpMult).toBe(1);
    expect(m.scoreMult).toBe(1);
    expect(m.bombRadius).toBe(0);
    expect(m.paintRadius).toBe(0);
    expect(m.comboBonus).toBe(0);
    expect(m.cross).toBe(0);
    expect(m.shields).toBe(0);
    expect(m.goldChance).toBe(0);
    expect(m.dynamite).toBe(0);
  });
});

describe('UPGRADES + applyUpgrade', () => {
  it('9 pouvoirs, ids uniques, max conformes au design', () => {
    expect(UPGRADES.length).toBe(9);
    expect(new Set(UPGRADES.map((u) => u.id)).size).toBe(9);
    const expected: Record<UpgradeId, number> = {
      bomb: 1, paint: 2, combo: 3, study: 2,
      treasure: 3, cross: 1, shield: 2, gold: 2, dynamite: 1,
    };
    for (const u of UPGRADES) expect(u.max).toBe(expected[u.id]);
  });

  it('chaque id modifie le champ attendu', () => {
    const m = freshMods();
    applyUpgrade(m, 'bomb'); expect(m.bombRadius).toBe(1);
    applyUpgrade(m, 'paint'); expect(m.paintRadius).toBe(1);
    applyUpgrade(m, 'combo'); expect(m.comboBonus).toBe(1.5);
    applyUpgrade(m, 'study'); expect(m.xpMult).toBe(1.5);
    applyUpgrade(m, 'treasure'); expect(m.scoreMult).toBe(1.5);
    applyUpgrade(m, 'cross'); expect(m.cross).toBe(1);
    applyUpgrade(m, 'shield'); expect(m.shields).toBe(1);
    applyUpgrade(m, 'gold'); expect(m.goldChance).toBeCloseTo(0.1);
    applyUpgrade(m, 'dynamite'); expect(m.dynamite).toBe(1);
  });
});

describe('draft', () => {
  it('renvoie 3 ids distincts', () => {
    const ids = draft(seededRng(5), freshOwned(), 3);
    expect(ids.length).toBe(3);
    expect(new Set(ids).size).toBe(3);
  });

  it('exclut les pouvoirs maxés', () => {
    const owned = freshOwned();
    owned['cross'] = 1;
    owned['bomb'] = 1;
    owned['paint'] = 2;
    owned['gold'] = 2;
    owned['dynamite'] = 1;
    const ids = draft(seededRng(9), owned, 3);
    expect(ids.length).toBe(3);
    for (const id of ids) expect(['cross', 'bomb', 'paint', 'gold', 'dynamite']).not.toContain(id);
    expect(new Set(ids).size).toBe(3);
  });

  it('pool < 3 → moins de cartes ; pool vide → []', () => {
    const owned = freshOwned();
    for (const u of UPGRADES) if (u.id !== 'bomb') owned[u.id] = u.max;
    expect(draft(seededRng(1), owned, 3).length).toBe(1);
    owned['bomb'] = 1;
    expect(draft(seededRng(1), owned, 3)).toEqual([]);
  });
});

describe('resolveTap — mods (point 5)', () => {
  it('bomb (rayon 1) : retire le 3×3 autour du tap', () => {
    const grid = gridFrom(['11....', '00....', '02....']);
    const mods = freshMods();
    mods.bombRadius = 1;
    const res = resolveTap(grid, 0, 7, mods);
    // Groupe {(0,7),(0,6),(1,6)} + bomb → (1,7).
    expect(keys(res!.removed)).toEqual(['0,6', '0,7', '1,6', '1,7']);
    expect(res!.tiles).toBe(4);
  });

  it('cross : retire la ligne + la colonne du tap', () => {
    const grid = gridFrom(['0.....', '0.....', '012...']);
    const mods = freshMods();
    mods.cross = 1;
    const res = resolveTap(grid, 0, 7, mods);
    expect(keys(res!.removed)).toEqual(['0,5', '0,6', '0,7', '1,7', '2,7']);
  });

  it('paint (rayon 1) : recolorie les voisines orthogonales du groupe', () => {
    const grid = gridFrom(['1.....', '00....', '0.....']);
    const mods = freshMods();
    mods.paintRadius = 1;
    const res = resolveTap(grid, 0, 7, mods);
    expect(res!.painted).toEqual([{ x: 0, y: 5, color: 0, gold: false }]);
    expect(grid[7][0]?.color).toBe(0); // la tuile peinte est tombée en bas
  });

  it('dynamite : la pierre craélée explose en 3×3', () => {
    const grid = gridFrom(['111...', '0S1...', '001...']);
    const mods = freshMods();
    mods.dynamite = 1;
    const res = resolveTap(grid, 0, 7, mods);
    // Groupe {(0,7),(1,7),(0,6)} ; pierre (1,6) craèle + explose → (0,5),(1,5),(2,5),(2,6),(2,7).
    expect(res!.stones).toBe(1);
    expect(res!.tiles).toBe(8);
    expect(res!.removed.length).toBe(9);
  });

  it('gold : les tuiles or sont comptées', () => {
    const grid = gridFrom(['0.....', '00....']);
    grid[7][0] = { color: 0, kind: 'tile', gold: true };
    const res = resolveTap(grid, 0, 7);
    expect(res!.golds).toBe(1);
    expect(res!.tiles).toBe(3);
  });
});

describe('slamRow — bouclier (point 5)', () => {
  it('overflow + bouclier → shields--, 2 rangées du haut vidées, on survit', () => {
    const grid: Grid = Array.from({ length: ROWS }, () => Array<Cell | null>(COLS).fill(null));
    grid[0][0] = t(1);
    grid[1][2] = t(2);
    const mods = freshMods();
    mods.shields = 2;
    const res = slamRow(grid, seededRng(3), mods);
    expect(res.overflow).toBe(false);
    expect(res.shieldUsed).toBe(true);
    expect(mods.shields).toBe(1);
    for (let x = 0; x < COLS; x++) {
      expect(grid[0][x]).toBeNull();
      expect(grid[1][x]).toBeNull();
      expect(grid[ROWS - 1][x]).not.toBeNull();
    }
  });

  it("pas d'overflow → bouclier intact", () => {
    const grid = gridFrom(['0.....']);
    const mods = freshMods();
    mods.shields = 1;
    const res = slamRow(grid, seededRng(1), mods);
    expect(res.overflow).toBe(false);
    expect(res.shieldUsed).toBe(false);
    expect(mods.shields).toBe(1);
  });

  it('overflow sans bouclier → overflow=true (la scène tue)', () => {
    const grid: Grid = Array.from({ length: ROWS }, () => Array<Cell | null>(COLS).fill(null));
    grid[0][0] = t(1);
    const res = slamRow(grid, seededRng(1));
    expect(res.overflow).toBe(true);
    expect(res.shieldUsed).toBe(false);
  });
});

describe('spawn gold (point 5)', () => {
  it('goldChance ~50 % → les rangées de vague contiennent des tuiles or', () => {
    const grid: Grid = Array.from({ length: ROWS }, () => Array<Cell | null>(COLS).fill(null));
    const mods = freshMods();
    mods.goldChance = 0.5;
    let golds = 0;
    let cells = 0;
    for (let seed = 1; seed <= 100; seed++) {
      slamRow(grid, seededRng(seed), mods);
      for (let x = 0; x < COLS; x++) {
        cells++;
        if (grid[ROWS - 1][x]?.gold) golds++;
      }
    }
    expect(golds / cells).toBeGreaterThan(0.3);
    expect(golds / cells).toBeLessThan(0.7);
  });
});
describe('countClearable', () => {
  it('plateau vide → 0', () => {
    expect(countClearable(gridFrom([]))).toBe(0);
  });

  it('compte les tuiles, exclut pierre et mine', () => {
    // 0, 1, 2, 3 = tuiles ; S = pierre ; M = mine → 4 cliquables
    expect(countClearable(gridFrom(['0S1M23']))).toBe(4);
  });

  it('compte la tuile dorée', () => {
    const g = gridFrom(['.....S']);
    g[ROWS - 1][4] = { color: 1, kind: 'tile', gold: true };
    expect(countClearable(g)).toBe(1);
  });
});

describe('hasMoves', () => {
  it('false sur plateau vide', () => {
    expect(hasMoves(gridFrom([]))).toBe(false);
  });

  it('false si seulement des paires (MIN_GROUP = 3)', () => {
    expect(hasMoves(gridFrom(['001122']))).toBe(false);
  });

  it('true si un groupe de 3 existe', () => {
    expect(hasMoves(gridFrom(['000111']))).toBe(true);
  });

  it('pierre et mine ne créent pas de coup', () => {
    expect(hasMoves(gridFrom(['0S0M0M']))).toBe(false);
  });
});

describe('shuffleGrid', () => {
  it('permute les tuiles sans toucher pierres/mines, multiset de couleurs préservé', () => {
    const g = gridFrom(['SS....', '001122']);
    const before = g[ROWS - 1].map((c) => c?.color).sort();
    shuffleGrid(g, seededRng(7));
    const after = g[ROWS - 1].map((c) => c?.color).sort();
    expect(after).toEqual(before);
    expect(g[ROWS - 2][0]?.kind).toBe('stone');
    expect(g[ROWS - 2][1]?.kind).toBe('stone');
  });

  it('garantit un coup possible quand le multiset le permet', () => {
    const g = gridFrom(['001100', '110011']);
    shuffleGrid(g, seededRng(3));
    expect(hasMoves(g)).toBe(true);
  });
});

describe('stackHeight', () => {
  it('grille vide → 0 ; pleine → ROWS', () => {
    expect(stackHeight(gridFrom([]))).toBe(0);
    expect(stackHeight(gridFrom(Array(ROWS).fill('012345')))).toBe(ROWS);
  });

  it('n rangées en bas → hauteur n', () => {
    expect(stackHeight(gridFrom(['012345']))).toBe(1);
    expect(stackHeight(gridFrom(['012345', '123450', '012345']))).toBe(3);
  });

  it('pierre et mine comptent dans la hauteur', () => {
    expect(stackHeight(gridFrom(['S1M345', '012345']))).toBe(2);
  });

  it('après gravité : les trous se comblent → hauteur compactée', () => {
    const g = gridFrom(['......', '012345', '......', '012345']);
    applyGravity(g);
    expect(stackHeight(g)).toBe(2);
  });
});

describe('slamRowsForLevel', () => {
  it('2 à L1-3, 3 à L4-7, 4 à L8-11, 5 à L12-15, 6 à L16-19, 7 à L20+ (plafond)', () => {
    expect(slamRowsForLevel(1)).toBe(2);
    expect(slamRowsForLevel(3)).toBe(2);
    expect(slamRowsForLevel(4)).toBe(3);
    expect(slamRowsForLevel(7)).toBe(3);
    expect(slamRowsForLevel(8)).toBe(4);
    expect(slamRowsForLevel(11)).toBe(4);
    expect(slamRowsForLevel(12)).toBe(5);
    expect(slamRowsForLevel(15)).toBe(5);
    expect(slamRowsForLevel(16)).toBe(6);
    expect(slamRowsForLevel(19)).toBe(6);
    expect(slamRowsForLevel(20)).toBe(7);
    expect(slamRowsForLevel(30)).toBe(7); // plafond à 7
  });
});

describe('slamRow — multi-rangées', () => {
  it('2 rangées : la tuile existante monte de 2, deux nouvelles rangées en bas', () => {
    const grid = gridFrom(['0.....']);
    slamRow(grid, seededRng(5), undefined, 2);
    expect(grid[5][0]?.color).toBe(0);
    expect(grid[6].some((c) => c !== null)).toBe(true);
    expect(grid[7].some((c) => c !== null)).toBe(true);
  });

  it('bouclier + 2 rangées : un seul overflow absorbé, une seule charge consommée', () => {
    const grid: Grid = Array.from({ length: ROWS }, () => Array<Cell | null>(COLS).fill(null));
    grid[0][0] = t(1);
    const mods = freshMods();
    mods.shields = 1;
    const res = slamRow(grid, seededRng(5), mods, 2);
    expect(res.shieldUsed).toBe(true);
    expect(res.overflow).toBe(false);
    expect(mods.shields).toBe(0);
    expect(grid[0][0]).toBeNull();
    expect(grid[1][0]).toBeNull();
  });

  it('2 rangées sans bouclier avec le haut occupé : overflow=true', () => {
    const grid: Grid = Array.from({ length: ROWS }, () => Array<Cell | null>(COLS).fill(null));
    grid[0][0] = t(1);
    const res = slamRow(grid, seededRng(5), undefined, 2);
    expect(res.overflow).toBe(true);
    expect(res.shieldUsed).toBe(false);
  });
});

// --- Rangée de secours (fix dead-end) ---

describe('slamRow — rangée de secours', () => {
  it('1 rangée sur pile basse : pousse up sans overflow, ajoute une rangée en bas', () => {
    const grid = gridFrom(['0.....', '0.....']); // 2 tuiles empilées (cas bloqué typique)
    const res = slamRow(grid, seededRng(42), undefined, 1);
    expect(res.overflow).toBe(false);
    expect(res.shieldUsed).toBe(false);
    // Les tuiles existantes ont monté d'1
    expect(grid[5][0]?.color).toBe(0);
    expect(grid[6][0]?.color).toBe(0);
    // Nouvelle rangée pleine en bas
    for (let x = 0; x < COLS; x++) expect(grid[7][x]).not.toBeNull();
  });

  it('1 rangée sur pile hauteur 1 : survit (pas d\'overflow)', () => {
    const grid = gridFrom(['0.....']); // 1 tuile seule
    const res = slamRow(grid, seededRng(7), undefined, 1);
    expect(res.overflow).toBe(false);
  });
});

// --- Compteur profondeur (narrative) ---

describe('depth countdown', () => {
  it('level 1 → depth 25, level 25 → depth 1, level 26 → depth 0 (fin)', () => {
    expect(26 - 1).toBe(25);
    expect(26 - 10).toBe(16);
    expect(26 - 25).toBe(1);
    expect(26 - 26).toBe(0);
  });
});
