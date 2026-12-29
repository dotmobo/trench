import Phaser from 'phaser';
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

/** Charge les textures PNG (art Aseprite) — mêmes clés que tileKey ; idempotent entre les restarts. */
export function loadTextures(scene: Phaser.Scene): void {
  const add = (key: string, file: string): void => {
    if (!scene.textures.exists(key)) scene.load.image(key, file);
  };
  TILE_COLORS.forEach((_, i) => {
    add(`tile_${i}`, `art/tile_${i}.png`);
    add(`tile_${i}_gold`, `art/tile_${i}_gold.png`);
  });
  add('stone', 'art/stone.png');
  add('mine', 'art/mine.png');
}