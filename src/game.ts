import Phaser from 'phaser';
import { SCENES } from './scenes';
import { fadeTo } from './transitions';
import { FONT_FAMILY } from './font';
import { PALETTE, OUTLINE, TEXT, TEXT_DIM, css } from './palette';
import { COLS, ROWS, WAVE_SECONDS, newGrid, resolveTap, slamRow, xpForClear, xpNeeded, scoreForClear, freshMods, freshOwned, applyUpgrade, draft, UPGRADES, type Grid, type Cell, type TapResult, type Mods, type UpgradeId } from './logic';
import { TILE, BOARD_X, BOARD_Y, cellPos, tileKey, loadTextures } from './board';

type TileImg = Phaser.GameObjects.Image;

/** Fenêtre de combo de base (s) — le pouvoir Combo ajoute comboBonus. */
const COMBO_WINDOW_S = 3;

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

  // Draft roguelite (point 5).
  private mods!: Mods;
  private owned!: Record<UpgradeId, number>;
  private pendingLevels = 0;
  private draftOpen = false;
  private draftObjects: Phaser.GameObjects.GameObject[] = [];
  private shieldText!: Phaser.GameObjects.Text;
  private hint: Phaser.GameObjects.Text | null = null;

  preload(): void {
    loadTextures(this);
    for (const u of UPGRADES) {
      if (!this.textures.exists(`ic_${u.id}`)) this.load.image(`ic_${u.id}`, `art/ic_${u.id}.png`);
    }
    this.load.audio('clear', 'audio/clear.mp3');
    this.load.audio('slam', 'audio/slam.mp3');
    this.load.audio('levelup', 'audio/levelup.mp3');
    this.load.audio('combo', 'audio/combo.mp3');
    this.load.audio('gameover', 'audio/gameover.mp3');
  }

  create(): void {
    this.grid = newGrid(Math.random, 4);
    this.tiles = [];
    this.locked = false;
    this.dead = false;
    this.slamming = false;
    this.lastSecond = -1;
    this.score = 0;
    this.xp = 0;
    this.level = 1;
    this.chain = 0;
    this.lastClearAt = -1e9;
    this.mods = freshMods();
    this.owned = freshOwned();
    this.pendingLevels = 0;
    this.draftOpen = false;
    this.draftObjects = [];
    this.hint = null;
    this.waveTime = this.waveDuration();

    // Panneau de fond derrière les tuiles.
    const cx = BOARD_X + (COLS * TILE) / 2;
    const cy = BOARD_Y + (ROWS * TILE) / 2;
    this.add.rectangle(cx, cy, COLS * TILE + 16, ROWS * TILE + 16, PALETTE.plum).setStrokeStyle(4, OUTLINE);

    // Hint première vague : au centre du plateau, disparaît au premier clear.
    this.hint = this.add.text(this.scale.width / 2, BOARD_Y + (ROWS * TILE) / 2, 'TAP GROUPS', {
      fontFamily: FONT_FAMILY, fontSize: '48px', color: css(TEXT),
    }).setOrigin(0.5).setDepth(25).setAlpha(0.9);
    this.tweens.add({ targets: this.hint, alpha: 0.35, duration: 500, yoyo: true, repeat: -1 });

    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const cell = this.grid[y][x];
        if (cell) this.spawnTile(x, y, cell);
      }
    }

    // Compte à rebours (thème : 10 s).
    this.countdownText = this.add.text(this.scale.width / 2, 150, String(Math.ceil(this.waveTime)), {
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
    this.shieldText = this.add.text(30, 1235, '', {
      fontFamily: FONT_FAMILY, fontSize: '24px', color: css(TEXT_DIM),
    }).setOrigin(0, 0.5);

    this.input.on('pointerdown', this.onTap, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.cleanupInput, this);
  }

  private cleanupInput(): void {
    this.input.off('pointerdown', this.onTap, this);
  }

  update(_time: number, delta: number): void {
    if (this.dead || this.draftOpen) return; // draft : timer de vague gelé
    this.waveTime -= delta / 1000;

    // Fin de fenêtre de combo : le multiplicateur se reset après inactivité.
    if (this.chain > 0 && this.time.now - this.lastClearAt > this.comboWindowMs()) {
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

  /** Tap invalide (groupe < 2, pierre, mine) : petit tremblement de la tuile cliquée. */
  private wobbleTile(x: number, y: number): void {
    const img = this.tileAt(x, y);
    if (!img) return;
    this.tweens.add({
      targets: img, x: cellPos(x, y).x + 7, duration: 45, yoyo: true, repeat: 3, ease: 'Sine.easeInOut',
      onComplete: () => { img.x = cellPos(x, y).x; },
    });
  }

  private onTap(pointer: Phaser.Input.Pointer): void {
    if (this.locked || this.dead || this.draftOpen) return;
    const x = Math.floor((pointer.worldX - BOARD_X) / TILE);
    const y = Math.floor((pointer.worldY - BOARD_Y) / TILE);
    if (x < 0 || x >= COLS || y < 0 || y >= ROWS) return;

    const res = resolveTap(this.grid, x, y, this.mods);
    if (!res) {
      this.wobbleTile(x, y); // tap invalide : la tuile tremble au lieu du silence
      return;
    }
    if (this.hint) {
      this.tweens.killTweensOf(this.hint);
      this.hint.destroy();
      this.hint = null;
    }
    this.sound.play('clear', { rate: 0.92 + Math.random() * 0.16 }); // légère variation par tap
    this.locked = true;
    this.awardClear(res, cellPos(x, y));
    this.clearVisual(res.removed);
    this.paintVisual(res.painted);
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
    this.chain = this.time.now - this.lastClearAt < this.comboWindowMs() ? this.chain + 1 : 1;
    this.lastClearAt = this.time.now;

    const gained = scoreForClear(res.tiles, res.stones, res.golds, this.chain, this.mods.scoreMult);
    this.score += gained;

    // L'XP compte toutes les cellules retirées (chaînes comprises) — à calibrer au point 10.
    this.xp += Math.floor(xpForClear(res.removed.length) * this.mods.xpMult);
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
      this.sound.play('combo', { rate: Math.min(1 + 0.08 * (this.chain - 2), 1.6) }); // pitch monte avec le combo
    }

    const popup = this.add.text(pos.x, pos.y - 20, `+${gained}`, {
      fontFamily: FONT_FAMILY, fontSize: '32px', color: css(PALETTE.sand),
    }).setOrigin(0.5).setDepth(10);
    this.tweens.add({
      targets: popup, y: pos.y - 90, alpha: 0, duration: 600, ease: 'Cubic.easeOut',
      onComplete: () => popup.destroy(),
    });

    // Gros clear (seuil 10, à calibrer au point 10) : flash chaud + shake renforcé.
    if (res.removed.length >= 10) {
      this.cameras.main.flash(180, 0xa1, 0x9f, 0x7c);
      this.cameras.main.shake(200, 0.009);
    }

    if (ups > 0) {
      this.pendingLevels += ups;
      this.sound.play('levelup');
      this.openDraft();
    }
  }

  // --- Draft roguelite (point 5) ---

  private comboWindowMs(): number {
    return (COMBO_WINDOW_S + this.mods.comboBonus) * 1000;
  }

  private waveDuration(): number {
    return WAVE_SECONDS + this.mods.waveBonus;
  }

  /** Overlay de draft : 3 cartes, timer gelé ; un tap applique le pouvoir. */
  private openDraft(): void {
    this.draftOpen = true;
    const ids = draft(Math.random, this.owned, 3);
    const objs: Phaser.GameObjects.GameObject[] = [
      this.add.rectangle(this.scale.width / 2, this.scale.height / 2, this.scale.width, this.scale.height, OUTLINE, 0.85).setDepth(30),
      this.add.text(this.scale.width / 2, 205, 'LEVEL UP !', {
        fontFamily: FONT_FAMILY, fontSize: '64px', color: css(PALETTE.sand),
      }).setOrigin(0.5).setDepth(31),
    ];
    if (ids.length === 0) {
      // Tous les pouvoirs sont maxés : on relance sans carte.
      this.pendingLevels = 0;
      this.closeDraft();
      return;
    }
    ids.forEach((id, i) => {
      const def = UPGRADES.find((u) => u.id === id)!;
      const ccx = this.scale.width / 2;
      const ccy = 420 + i * 280; // cartes empilées : grosses cibles tactiles sur mobile
      const card = this.add.rectangle(ccx, ccy, 620, 240, PALETTE.plum).setStrokeStyle(4, PALETTE.sand).setInteractive().setDepth(31);
      const icon = this.add.image(ccx - 235, ccy + 5, `ic_${id}`).setDepth(32);
      const name = this.add.text(ccx - 160, ccy - 65, def.name, {
        fontFamily: FONT_FAMILY, fontSize: '40px', color: css(TEXT),
      }).setOrigin(0, 0.5).setDepth(32);
      const lvl = this.add.text(ccx + 280, ccy - 65, this.owned[id] > 0 ? `LV ${this.owned[id]}/${def.max}` : 'NEW', {
        fontFamily: FONT_FAMILY, fontSize: '28px', color: css(TEXT_DIM),
      }).setOrigin(1, 0.5).setDepth(32);
      const desc = this.add.text(ccx - 160, ccy - 5, def.desc, {
        fontFamily: FONT_FAMILY, fontSize: '28px', color: css(TEXT_DIM), wordWrap: { width: 420 },
      }).setOrigin(0, 0).setDepth(32);
      card.on('pointerdown', () => this.pickUpgrade(id));
      objs.push(card, icon, name, lvl, desc);
    });
    this.draftObjects = objs;
  }

  private pickUpgrade(id: UpgradeId): void {
    if (!this.draftOpen) return;
    this.locked = true; // évite que le tap de la carte ne retombe sur le plateau
    applyUpgrade(this.mods, id);
    this.owned[id]++;
    this.pendingLevels--;
    this.closeDraft();
    this.refreshShieldHud();
    this.time.delayedCall(100, () => { this.locked = false; });
    if (this.pendingLevels > 0) this.openDraft();
  }

  private closeDraft(): void {
    for (const o of this.draftObjects) o.destroy();
    this.draftObjects = [];
    if (this.pendingLevels <= 0) {
      this.draftOpen = false;
      // Mini-grace à la reprise : pas de slam immédiat.
      this.waveTime = Math.max(this.waveTime, 1.5);
    }
  }

  private refreshShieldHud(): void {
    this.shieldText.setText(this.mods.shields > 0 ? `SHIELD x${this.mods.shields}` : '');
  }

  /** Recolorie les tuiles peintes (Paint) avec un petit pulse. */
  private paintVisual(painted: Array<{ x: number; y: number; color: number; gold: boolean }>): void {
    for (const p of painted) {
      const img = this.tileAt(p.x, p.y);
      if (img) {
        img.setTexture(tileKey({ color: p.color, kind: 'tile', gold: p.gold }));
        this.tweens.add({ targets: img, scale: 1.25, duration: 90, yoyo: true, ease: 'Quad.easeOut' });
      }
    }
  }

  /** Petit message central qui pop et disparaît (« SHIELD ! »...). */
  private flashMessage(msg: string, color: number): void {
    const t = this.add.text(this.scale.width / 2, 640, msg, {
      fontFamily: FONT_FAMILY, fontSize: '56px', color: css(color),
    }).setOrigin(0.5).setDepth(25).setScale(0.4).setAlpha(0).setStroke(css(OUTLINE), 8);
    this.tweens.add({
      targets: t, scale: 1, alpha: 1, duration: 180, ease: 'Back.easeOut',
      onComplete: () => this.tweens.add({
        targets: t, alpha: 0, delay: 450, duration: 250, onComplete: () => t.destroy(),
      }),
    });
  }

  // --- Vague de 10 s (point 2) ---

  private slam(): void {
    const { overflow, shieldUsed } = slamRow(this.grid, Math.random, this.mods);
    this.slamming = true;
    this.sound.play('slam');

    if (shieldUsed) {
      this.cameras.main.flash(200, 0xc0, 0xd1, 0xcc);
      this.flashMessage('SHIELD !', PALETTE.teal);
      this.refreshShieldHud();
    }

    // Les tuiles existantes montent d'une rangée ; si le bouclier a sauvé le run,
    // celles qui finissent dans les 2 rangées du haut sont détruites.
    for (const tile of this.tiles) {
      const gx = tile.getData('gx') as number;
      const gy = tile.getData('gy') as number;
      const ny = gy - 1;
      if (shieldUsed && ny <= 1) {
        this.tiles = this.tiles.filter((t) => t !== tile);
        tile.destroy();
        continue;
      }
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
        this.waveTime = this.waveDuration();
        this.lastSecond = -1;
        this.slamming = false;
      }
    });
  }

  private die(): void {
    this.dead = true;
    this.locked = true;
    this.sound.play('gameover');
    this.cameras.main.shake(300, 0.012);
    this.time.delayedCall(450, () => fadeTo(this, SCENES.gameOver, { score: this.score }));
  }
}