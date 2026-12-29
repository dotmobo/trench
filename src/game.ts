import Phaser from 'phaser';
import { SCENES } from './scenes';
import { PALETTE, OUTLINE } from './palette';
import { COLS, ROWS, newGrid, resolveTap, type Grid, type Cell } from './logic';
import { TILE, BOARD_X, BOARD_Y, cellPos, tileKey, buildTextures } from './board';

type TileImg = Phaser.GameObjects.Image;

export class GameScene extends Phaser.Scene {
  constructor() { super(SCENES.game); }

  private grid!: Grid;
  private tiles: TileImg[] = [];
  private locked = false;

  create(): void {
    this.grid = newGrid(Math.random, 4);
    this.tiles = [];
    this.locked = false;
    buildTextures(this);

    // Panneau de fond derrière les tuiles.
    const cx = BOARD_X + (COLS * TILE) / 2;
    const cy = BOARD_Y + (ROWS * TILE) / 2;
    this.add.rectangle(cx, cy, COLS * TILE + 16, ROWS * TILE + 16, PALETTE.plum).setStrokeStyle(4, OUTLINE);

    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const cell = this.grid[y][x];
        if (cell) this.spawnTile(x, y, cell);
      }
    }

    this.input.on('pointerdown', this.onTap, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.cleanupInput, this);
  }

  private cleanupInput(): void {
    this.input.off('pointerdown', this.onTap, this);
  }

  private spawnTile(x: number, y: number, cell: Cell): void {
    const p = cellPos(x, y);
    const img = this.add.image(p.x, p.y, tileKey(cell));
    img.setData('gx', x);
    img.setData('gy', y);
    this.tiles.push(img);
  }

  private tileAt(x: number, y: number): TileImg | undefined {
    return this.tiles.find((t) => t.getData('gx') === x && t.getData('gy') === y);
  }

  private onTap(pointer: Phaser.Input.Pointer): void {
    if (this.locked) return;
    const x = Math.floor((pointer.worldX - BOARD_X) / TILE);
    const y = Math.floor((pointer.worldY - BOARD_Y) / TILE);
    if (x < 0 || x >= COLS || y < 0 || y >= ROWS) return;

    const res = resolveTap(this.grid, x, y);
    if (!res) return; // groupe < 2 : rien ne se passe
    this.locked = true;
    this.clearVisual(res.removed);
  }

  private clearVisual(removed: Array<[number, number]>): void {
    for (const [x, y] of removed) {
      const img = this.tileAt(x, y);
      if (img) {
        this.tiles = this.tiles.filter((t) => t !== img);
        this.tweens.add({
          targets: img, scale: 1.3, alpha: 0, duration: 140,
          onComplete: () => img.destroy(),
        });
      }
    }
    this.time.delayedCall(140, () => this.dropVisual());
    this.time.delayedCall(360, () => { this.locked = false; });
  }

  /** Repositionne les tuiles survivantes vers le bas (mimique applyGravity, avec animation). */
  private dropVisual(): void {
    for (let x = 0; x < COLS; x++) {
      const col = this.tiles
        .filter((t) => t.getData('gx') === x)
        .sort((a, b) => (a.getData('gy') as number) - (b.getData('gy') as number));
      const count = col.length;
      col.forEach((img, i) => {
        const ny = ROWS - count + i; // aligné en bas, ordre conservé
        img.setData('gy', ny);
        this.tweens.add({ targets: img, y: cellPos(x, ny).y, duration: 200, ease: 'Cubic.easeIn' });
      });
    }
  }
}