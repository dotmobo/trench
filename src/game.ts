import Phaser from 'phaser';
import { SCENES } from './scenes';
import { fadeTo } from './transitions';
import { FONT_FAMILY } from './font';
import { PALETTE, OUTLINE, TEXT, css } from './palette';
import { COLS, ROWS, WAVE_SECONDS, newGrid, resolveTap, slamRow, xpForClear, xpNeeded, scoreForClear, type Grid, type Cell, type TapResult } from './logic';
import { TILE, BOARD_X, BOARD_Y, cellPos, tileKey, buildTextures } from './board';

type TileImg = Phaser.GameObjects.Image;

/** Fenêtre de combo : chain++ si un clear a lieu dans ce délai (sinon reset). */
const COMBO_WINDOW_MS = 3000;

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

  // Progression (point 3).
  private score = 0;
  private xp = 0;
  private level = 1;
  private chain = 0;
  private lastClearAt = -1e9;
  private scoreText!: Phaser.GameObjects.Text;
  private lvText!: Phaser.GameObjects.Text;
  private xpFill!: Phaser.GameObjects.Rectangle;
  private comboText!: Phaser.GameObjects.Text;

  create(): void {
    this.grid = newGrid(Math.random, 4);
    this.tiles = [];
    this.locked = false;
    this.dead = false;
    this.slamming = false;
    this.waveTime = WAVE_SECONDS;
    this.lastSecond = -1;
    this.score = 0;
    this.xp = 0;
    this.level = 1;
    this.chain = 0;
    this.lastClearAt = -1e9;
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

    // HUD (point 3) : score, niveau, barre d'XP, combo.
    this.scoreText = this.add.text(30, 40, 'SCORE 0', {
      fontFamily: FONT_FAMILY, fontSize: '36px', color: css(TEXT),
    }).setOrigin(0, 0.5);
    this.lvText = this.add.text(this.scale.width - 30, 40, 'LV 1', {
      fontFamily: FONT_FAMILY, fontSize: '36px', color: css(TEXT),
    }).setOrigin(1, 0.5);
    this.add.rectangle(this.scale.width / 2, 82, 660, 16, PALETTE.plum).setStrokeStyle(3, OUTLINE);
    this.xpFill = this.add.rectangle(30, 82, 660, 16, PALETTE.leaf).setOrigin(0, 0.5).setScale(0, 1);
    this.comboText = this.add.text(this.scale.width / 2, 255, '', {
      fontFamily: FONT_FAMILY, fontSize: '44px', color: css(PALETTE.sand),
    }).setOrigin(0.5).setVisible(false);

    this.input.on('pointerdown', this.onTap, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.cleanupInput, this);
  }

  private cleanupInput(): void {
    this.input.off('pointerdown', this.onTap, this);
  }

  update(_time: number, delta: number): void {
    if (this.dead) return;
    this.waveTime -= delta / 1000;

    // Fin de fenêtre de combo : le multiplicateur se reset après ~3 s d'inactivité.
    if (this.chain > 0 && this.time.now - this.lastClearAt > COMBO_WINDOW_MS) {
      this.chain = 0;
      this.comboText.setVisible(false);
    }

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
    this.awardClear(res, cellPos(x, y));
    this.clearVisual(res.removed);
  }

  private clearVisual(removed: Array<[number, number]>): void {
    let mines = 0;
    for (const [x, y] of removed) {
      const img = this.tileAt(x, y);
      if (img) {
        if (img.texture.key === 'mine') {
          mines++;
          const p = cellPos(x, y);
          const flash = this.add.circle(p.x, p.y, TILE * 0.6, PALETTE.frost, 0.9).setDepth(15);
          this.tweens.add({
            targets: flash, scale: 1.9, alpha: 0, duration: 260, ease: 'Cubic.easeOut',
            onComplete: () => flash.destroy(),
          });
        }
        this.tiles = this.tiles.filter((t) => t !== img);
        this.tweens.add({
          targets: img, scale: 1.3, alpha: 0, duration: 140,
          onComplete: () => img.destroy(),
        });
      }
    }
    if (mines > 0) this.cameras.main.shake(160, 0.004 + 0.004 * mines);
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

  // --- Progression (point 3) ---

  /** Appelée à chaque clear réussi : combo, score, XP/niveau, popup « +n », HUD. */
  private awardClear(res: TapResult, pos: { x: number; y: number }): void {
    this.chain = this.time.now - this.lastClearAt < COMBO_WINDOW_MS ? this.chain + 1 : 1;
    this.lastClearAt = this.time.now;

    const gained = scoreForClear(res.tiles, res.stones, res.golds, this.chain, 1);
    this.score += gained;

    // L'XP compte toutes les cellules retirées (chaînes comprises) — à calibrer au point 10.
    this.xp += xpForClear(res.removed.length);
    let ups = 0;
    while (this.xp >= xpNeeded(this.level)) {
      this.xp -= xpNeeded(this.level);
      this.level++;
      ups++;
    }

    this.scoreText.setText(`SCORE ${this.score}`);
    this.lvText.setText(`LV ${this.level}`);
    this.xpFill.setScale(Math.min(this.xp / xpNeeded(this.level), 1), 1);

    if (this.chain >= 2) {
      this.comboText.setText(`COMBO x${this.chain}`).setVisible(true).setScale(1.25);
      this.tweens.add({ targets: this.comboText, scale: 1, duration: 150, ease: 'Cubic.easeOut' });
    }

    const popup = this.add.text(pos.x, pos.y - 20, `+${gained}`, {
      fontFamily: FONT_FAMILY, fontSize: '32px', color: css(PALETTE.sand),
    }).setOrigin(0.5).setDepth(10);
    this.tweens.add({
      targets: popup, y: pos.y - 90, alpha: 0, duration: 600, ease: 'Cubic.easeOut',
      onComplete: () => popup.destroy(),
    });

    if (ups > 0) this.levelUpFlash();
  }

  /** Flash « LEVEL UP ! » — placeholder ; les vraies cartes 1-of-3 arrivent au point 5. */
  private levelUpFlash(): void {
    const t = this.add.text(this.scale.width / 2, BOARD_Y + (ROWS * TILE) / 2, 'LEVEL UP !', {
      fontFamily: FONT_FAMILY, fontSize: '64px', color: css(PALETTE.teal),
    }).setOrigin(0.5).setDepth(20).setScale(0.4).setAlpha(0).setStroke(css(OUTLINE), 8);
    this.tweens.add({
      targets: t, scale: 1, alpha: 1, duration: 200, ease: 'Back.easeOut',
      onComplete: () => this.tweens.add({
        targets: t, alpha: 0, delay: 500, duration: 300, onComplete: () => t.destroy(),
      }),
    });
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
    this.time.delayedCall(450, () => fadeTo(this, SCENES.gameOver, { score: this.score }));
  }
}