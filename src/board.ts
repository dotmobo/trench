import Phaser from 'phaser';
import { PALETTE, OUTLINE } from './palette';
import { COLS, TILE_COLORS, type Cell } from './logic';

export const TILE = 100;
export const BOARD_X = (720 - COLS * TILE) / 2; // 60
export const BOARD_Y = 320; // HUD au-dessus (à partir du point 3)

/** Centre pixel d'une cellule. */
export function cellPos(x: number, y: number): { x: number; y: number } {
  return { x: BOARD_X + x * TILE + TILE / 2, y: BOARD_Y + y * TILE + TILE / 2 };
}

/** Clé de texture d'une cellule. */
export function tileKey(cell: Cell): string {
  if (cell.kind === 'stone') return 'stone';
  if (cell.kind === 'mine') return 'mine';
  return cell.gold ? `tile_${cell.color}_gold` : `tile_${cell.color}`;
}

function shade(color: number, f: number): number {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const r = clamp(((color >> 16) & 0xff) * f);
  const g = clamp(((color >> 8) & 0xff) * f);
  const b = clamp((color & 0xff) * f);
  return (r << 16) | (g << 8) | b;
}

/** Génère les textures de tuiles biseautées (idempotent — survit aux restarts de scène). */
export function buildTextures(scene: Phaser.Scene): void {
  if (scene.textures.exists('tile_0')) return;
  const g = scene.add.graphics();
  TILE_COLORS.forEach((color, i) => {
    g.clear();
    g.fillStyle(OUTLINE, 1);
    g.fillRoundedRect(0, 0, TILE, TILE, 14);
    g.fillStyle(color, 1);
    g.fillRoundedRect(4, 4, TILE - 8, TILE - 8, 11);
    // Relief : clair en haut/gauche, sombre en bas/droite.
    g.lineStyle(4, shade(color, 1.45), 1);
    g.lineBetween(13, 9, TILE - 13, 9);
    g.lineBetween(9, 13, 9, TILE - 13);
    g.lineStyle(4, shade(color, 0.6), 1);
    g.lineBetween(13, TILE - 9, TILE - 13, TILE - 9);
    g.lineBetween(TILE - 9, 13, TILE - 9, TILE - 13);
    g.generateTexture(`tile_${i}`, TILE, TILE);
    // Variante or (pouvoir Gold) : liseré + point sand par-dessus la tuile couleur.
    g.lineStyle(5, PALETTE.sand, 1);
    g.strokeRoundedRect(7, 7, TILE - 14, TILE - 14, 9);
    g.fillStyle(PALETTE.sand, 1);
    g.fillCircle(TILE - 26, 26, 6);
    g.generateTexture(`tile_${i}_gold`, TILE, TILE);
  });

  // Pierre : gris acier + fissures sombres.
  g.clear();
  g.fillStyle(OUTLINE, 1);
  g.fillRoundedRect(0, 0, TILE, TILE, 14);
  g.fillStyle(PALETTE.steel, 1);
  g.fillRoundedRect(4, 4, TILE - 8, TILE - 8, 11);
  g.lineStyle(4, shade(PALETTE.steel, 1.4), 1);
  g.lineBetween(13, 9, TILE - 13, 9);
  g.lineBetween(9, 13, 9, TILE - 13);
  g.lineStyle(3, shade(PALETTE.steel, 0.5), 1);
  g.lineBetween(28, 22, 46, 44);
  g.lineBetween(46, 44, 36, 72);
  g.lineBetween(46, 44, 72, 56);
  g.generateTexture('stone', TILE, TILE);

  // Mine : corps foncé, cœur turquoise, étincelles claires.
  g.clear();
  g.fillStyle(OUTLINE, 1);
  g.fillRoundedRect(0, 0, TILE, TILE, 14);
  g.fillStyle(PALETTE.nightPlum, 1);
  g.fillRoundedRect(4, 4, TILE - 8, TILE - 8, 11);
  g.fillStyle(PALETTE.teal, 1);
  g.fillCircle(TILE / 2, TILE / 2, 13);
  g.lineStyle(4, PALETTE.frost, 1);
  g.lineBetween(TILE / 2, TILE / 2 - 30, TILE / 2, TILE / 2 - 19);
  g.lineBetween(TILE / 2, TILE / 2 + 19, TILE / 2, TILE / 2 + 30);
  g.lineBetween(TILE / 2 - 30, TILE / 2, TILE / 2 - 19, TILE / 2);
  g.lineBetween(TILE / 2 + 19, TILE / 2, TILE / 2 + 30, TILE / 2);
  g.generateTexture('mine', TILE, TILE);

  g.destroy();
}