import Phaser from 'phaser';
import { SCENES } from './scenes';
import { fadeTo } from './transitions';
import { FONT_FAMILY } from './font';
import { PALETTE, OUTLINE, TEXT, css } from './palette';
import { COLS, ROWS, WAVE_SECONDS, newGrid, resolveTap, slamRow, type Grid, type Cell } from './logic';
import { TILE, BOARD_X, BOARD_Y, cellPos, tileKey, buildTextures } from './board';

type TileImg = Phaser.GameObjects.Image;

export class GameScene extends Phaser.Scene {
  constructor() { super(SCENES.game); }

  private grid!: Grid;
  private tiles: TileImg[] = [];
  private locked = false;
  private dead = false;
  private slamming = false;
  private waveTime = WAVE_SECONDS;
  private lastSecond = -1;
  private countdownText!: Phaser.GameObjects.Text;

  create(): void {
    this.grid = newGrid(Math.random, 4);
    this.tiles = [];
    this.locked = false;
    this.dead = false;
    this.slamming = false;
    this.waveTime = WAVE_SECONDS;
    this.lastSecond = -1;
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

    // Compte à rebours (thème : 10 s).
    this.countdownText = this.add.text(this.scale.width / 2, 150, String(WAVE_SECONDS), {
      fontFamily: FONT_FAMILY, fontSize: '96px', color: css(TEXT),
    }).setOrigin(0.5);

    this.input.on('pointerdown', this.onTap, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.cleanupInput, this);
  }

  private cleanupInput(): void {
    this.input.off('pointerdown', this.onTap, this);
  }

  update(_time: number, delta: number): void {
    if (this.dead) return;
    this.waveTime -= delta / 1000;

    const sec = Math.max(0, Math.ceil(this.waveTime));
    if (sec !== this.lastSecond) {
      this.lastSecond = sec;
      this.countdownText.setText(String(sec));
      this.countdownText.setColor(sec <= 3 ? css(PALETTE.rust) : css(TEXT));
      this.countdownText.setScale(1.3);
      this.tweens.add({ targets: this.countdownText, scale: 1, duration: 180, ease: 'Cubic.easeOut' });
    }

    if (this.waveTime <= 0 && !this.slamming) this.slam();
  }

  // --- Saisie tuiles (point 1) ---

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
    if (this.locked || this.dead) return;
    const x = Math.floor((pointer.worldX - BOARD_X) / TILE);
    const y = Math.floor((pointer.worldY - BOARD_Y) / TILE);
    if (x < 0 || x >= COLS || y < 0 || y >= ROWS) return;

    const res = resolveTap(this.grid, x, y);
    if (!res) return;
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
        const ny = ROWS - count + i;
        img.setData('gy', ny);
        this.tweens.add({ targets: img, y: cellPos(x, ny).y, duration: 200, ease: 'Cubic.easeIn' });
      });
    }
  }

  // --- Vague de 10 s (point 2) ---

  private slam(): void {
    const { overflow } = slamRow(this.grid, Math.random);
    this.slamming = true;

    // Les tuiles existantes montent d'une rangée.
    for (const tile of this.tiles) {
      const gx = tile.getData('gx') as number;
      const gy = tile.getData('gy') as number;
      const ny = gy - 1;
      tile.setData('gy', ny);
      if (ny >= 0) {
        this.tweens.add({ targets: tile, y: cellPos(gx, ny).y, duration: 200, ease: 'Cubic.easeOut' });
      }
      // ny < 0 : poussée hors plateau (overflow) → mort juste après.
    }

    // La nouvelle rangée du bas glisse depuis sous l'écran.
    for (let x = 0; x < COLS; x++) {
      const cell = this.grid[ROWS - 1][x];
      if (cell) {
        const p = cellPos(x, ROWS - 1);
        const img = this.add.image(p.x, p.y + TILE, tileKey(cell));
        img.setData('gx', x);
        img.setData('gy', ROWS - 1);
        this.tiles.push(img);
        this.tweens.add({ targets: img, y: p.y, duration: 200, ease: 'Cubic.easeOut' });
      }
    }

    this.cameras.main.shake(150, 0.008);

    this.time.delayedCall(220, () => {
      if (overflow) {
        this.die();
      } else {
        this.waveTime = WAVE_SECONDS;
        this.lastSecond = -1;
        this.slamming = false;
      }
    });
  }

  private die(): void {
    this.dead = true;
    this.locked = true;
    this.cameras.main.shake(300, 0.012);
    this.time.delayedCall(450, () => fadeTo(this, SCENES.gameOver, { score: 0 }));
  }
}