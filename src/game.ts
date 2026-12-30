import Phaser from 'phaser';
import { SCENES } from './scenes';
import { fadeTo } from './transitions';
import { FONT_FAMILY } from './font';
import { PALETTE, OUTLINE, TEXT, TEXT_DIM, css } from './palette';
import { COLS, ROWS, WAVE_SECONDS, newGrid, findGroup, MIN_GROUP, resolveTap, slamRow, slamRowsForLevel, stackHeight, countClearable, hasMoves, shuffleGrid, xpForClear, xpNeeded, scoreForClear, freshMods, freshOwned, applyUpgrade, draft, UPGRADES, type Grid, type Cell, type TapResult, type Mods, type UpgradeId } from './logic';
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
  private rushPending = false;
  private firstSlamDone = false;
  private touchPressId: number | null = null; // appui tactile en cours (press-drag-release)
  private rushLine!: Phaser.GameObjects.Rectangle;
  private dangerZone!: Phaser.GameObjects.Rectangle;
  private rushArrow!: Phaser.GameObjects.Graphics;
  private powerBar: Phaser.GameObjects.GameObject[] = [];


  private hint: Phaser.GameObjects.Text | null = null;

  // Preview au survol (desktop) : contour des tuiles qui seront détruites au clic (tir à blanc de resolveTap).
  private hoverKey = -1;
  private hoverN = 0; // [test] nb de tuiles surlignées, lu par le smoke
  private hoverGfx!: Phaser.GameObjects.Graphics;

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
    // Départ 7 rangées : au-dessus de la ligne RUSH L1 (seuil 6) → pas de RUSH au spawn, et la pile commence dans la zone de danger.
    this.grid = newGrid(Math.random, 7);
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
    this.rushPending = false;
    this.firstSlamDone = false;
    this.touchPressId = null;
    this.powerBar = [];
    this.hint = null;
    this.waveTime = WAVE_SECONDS;

    // [test] Hook de régression smoke : expose la scène (checkSync/tapRandomGroup). Inoffensif en prod.
    (window as unknown as { __scene?: GameScene }).__scene = this;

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
    this.lvText = this.add.text(this.scale.width - 30, 40, 'DEPTH 25', {
      fontFamily: FONT_FAMILY, fontSize: '36px', color: css(TEXT),
    }).setOrigin(1, 0.5);
    this.add.rectangle(this.scale.width / 2, 82, 660, 16, PALETTE.plum).setStrokeStyle(3, OUTLINE);
    this.xpFill = this.add.rectangle(30, 82, 660, 16, PALETTE.leaf).setOrigin(0, 0.5).setScale(0, 1);
    this.comboText = this.add.text(this.scale.width / 2, 255, '', {
      fontFamily: FONT_FAMILY, fontSize: '44px', color: css(PALETTE.sand),
    }).setOrigin(0.5).setVisible(false);
    this.refreshPowerBar();

    this.hoverGfx = this.add.graphics().setDepth(8); // au-dessus des tuiles, sous les popups +score (10)
    this.input.on('pointermove', this.onHover, this);
    this.input.on('pointerdown', this.onTap, this);
    this.input.on('pointerup', this.onRelease, this);
    this.input.on('pointerupoutside', this.onReleaseOutside, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.cleanupInput, this);

    // Ligne et zone RUSH : indicateur de survie dynamique.
    this.dangerZone = this.add.rectangle(0, 0, 0, 0, PALETTE.rust).setAlpha(0.12).setDepth(7);
    this.rushLine = this.add.rectangle(0, 0, 0, 4, PALETTE.rust).setDepth(8);
    this.rushArrow = this.add.graphics().setDepth(8);
    this.refreshRushLine();
  }



  private cleanupInput(): void {
    this.input.off('pointerdown', this.onTap, this);
    this.input.off('pointermove', this.onHover, this);
    this.input.off('pointerup', this.onRelease, this);
    this.input.off('pointerupoutside', this.onReleaseOutside, this);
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
      this.countdownText.setScale(sec <= 3 ? 1.7 : 1.3); // ≤ 3 s : pulse plus gros, la vague arrive
      this.tweens.add({ targets: this.countdownText, scale: 1, duration: 180, ease: 'Cubic.easeOut' });
    }

    if (this.waveTime <= 0 && !this.slamming && !this.locked) this.slam(); // pas de slam pendant un clear (gy des images périmé → désync) ; la vague attend la fin de la résolution

    // Anti-temps-mort : pile sous la ligne rouge → la vague monte d'elle-même, sans tap requis.
    this.maybeRush();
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
    if (this.locked || this.dead || this.draftOpen || this.slamming) return; // slamming inclus (cf onHover) : un tap dans la fenêtre de mort crashait dropVisual (tuiles hors plateau)
    const x = Math.floor((pointer.worldX - BOARD_X) / TILE);
    const y = Math.floor((pointer.worldY - BOARD_Y) / TILE);
    if (x < 0 || x >= COLS || y < 0 || y >= ROWS) return;
    if (pointer.wasTouch) {
      // Tactile : appui → preview seulement, l'action part au relâchement (onRelease).
      // Adoption inconditionnelle : un nouveau doigt prend la press — auto-guérison si un up/cancel a été manqué.
      this.touchPressId = pointer.id;
      this.previewAt(x, y);
      return;
    }
    this.resolveAt(x, y); // souris : tap immédiat
  }

  /** (Re)calcule la preview en (x,y) : cache + gardes + tir à blanc. Partagée souris (hover) et tactile (press/drag). */
  private previewAt(x: number, y: number): void {
    const key = y * COLS + x;
    if (key === this.hoverKey) return;
    this.clearHover();
    if (this.dead || this.draftOpen || this.locked || this.slamming) return;
    this.hoverKey = key;
    this.drawPreview(x, y);
  }

  /** Preview au survol (desktop) : resolveTap MUTE la grille → la preview tourne sur un clone
   *  (8×6, le copier à chaque changement de cellule est gratuit). Pouvoirs inclus automatiquement. */
  private onHover(pointer: Phaser.Input.Pointer): void {
    if (this.touchPressId !== null) {
      // Press tactile en cours : la preview suit le doigt (même pointeur uniquement).
      if (pointer.id === this.touchPressId) this.touchDragTo(pointer);
      return;
    }
    if (pointer.wasTouch) return; // tactile sans press : pas de hover (la souris a le survol)
    const x = Math.floor((pointer.worldX - BOARD_X) / TILE);
    const y = Math.floor((pointer.worldY - BOARD_Y) / TILE);
    const key = x < 0 || x >= COLS || y < 0 || y >= ROWS ? -1 : y * COLS + x;
    if (key === this.hoverKey) return; // recalcul seulement au changement de cellule
    this.clearHover(); // remet hoverKey à -1 et efface le contour
    if (key < 0 || this.dead || this.draftOpen || this.locked || this.slamming) return;
    this.hoverKey = key;
    this.drawPreview(x, y);
  }

  /** Tactile : le doigt bouge pendant la press → la preview suit la cellule (hors plateau → annule le contour). */
  private touchDragTo(pointer: Phaser.Input.Pointer): void {
    const x = Math.floor((pointer.worldX - BOARD_X) / TILE);
    const y = Math.floor((pointer.worldY - BOARD_Y) / TILE);
    if (x < 0 || x >= COLS || y < 0 || y >= ROWS) {
      this.clearHover();
      return;
    }
    this.previewAt(x, y);
  }

  /** Tir à blanc en (x,y) : clone + resolveTap + contour. Ne mute JAMAIS la vraie grille. */
  private drawPreview(x: number, y: number): void {
    const clone: Grid = this.grid.map((row) => row.map((c) => (c ? { ...c } : null)));
    const res = resolveTap(clone, x, y, this.mods);
    this.hoverN = res ? res.removed.length : 0;
    if (!res) return;
    this.hoverGfx.lineStyle(4, PALETTE.frost, 0.95);
    for (const [tx, ty] of res.removed) {
      const p = cellPos(tx, ty);
      this.hoverGfx.strokeRect(p.x - TILE / 2 + 4, p.y - TILE / 2 + 4, TILE - 8, TILE - 8);
    }
  }

  /** Tactile : relâchement = action sur la cellule relâchée. Gardes revérifiées (une vague peut avoir slam pendant la press). */
  private onRelease(pointer: Phaser.Input.Pointer): void {
    if (this.touchPressId === null || pointer.id !== this.touchPressId) return;
    this.touchPressId = null;
    this.clearHover();
    if (pointer.wasCanceled) return; // touchcancel (geste système iOS/Android) → aucune action
    const x = Math.floor((pointer.worldX - BOARD_X) / TILE);
    const y = Math.floor((pointer.worldY - BOARD_Y) / TILE);
    if (x < 0 || x >= COLS || y < 0 || y >= ROWS) return; // relâché hors plateau → annule
    if (this.locked || this.dead || this.draftOpen || this.slamming) return;
    this.resolveAt(x, y);
  }

  /** Tactile : relâchement hors du canvas (pointerupoutside) → annule, aucune action. */
  private onReleaseOutside(pointer: Phaser.Input.Pointer): void {
    if (this.touchPressId === null || pointer.id !== this.touchPressId) return;
    this.touchPressId = null;
    this.clearHover();
  }

  private clearHover(): void {
    this.hoverGfx.clear();
    this.hoverKey = -1;
    this.hoverN = 0;
  }

  /** Résout un tap en (x,y) : clear (ou wobble) + visuals + score. Extrait de onTap pour être pilotable par les tests. */
  private resolveAt(x: number, y: number): void {
    const res = resolveTap(this.grid, x, y, this.mods);
    if (!res) {
      this.wobbleTile(x, y); // tap invalide : la tuile tremble au lieu du silence
      this.ensureMoves(); // plateau bloqué + tap qui ne fait rien → shuffle ici, sans attendre la vague
      return;
    }
    this.clearHover(); // la grille va changer : un contour périmé mentirait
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
    this.maybeRush();
    this.ensureMoves();
  }

  /** [test] Première cellule d'un groupe ≥ MIN_GROUP (cible de la régression tactile press-drag-release). */
  firstGroupCell(): { x: number; y: number } | null {
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const c = this.grid[y][x];
        if (c && c.kind === 'tile' && findGroup(this.grid, x, y).length >= MIN_GROUP) return { x, y };
      }
    }
    return null;
  }

  /** [test] Vide un groupe valide au hasard (simule un tap). Renvoie true si un clear a eu lieu. */
  tapRandomGroup(): boolean {
    if (this.locked || this.dead || this.draftOpen) return false;
    const candidates: Array<[number, number]> = [];
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const c = this.grid[y][x];
        if (c && c.kind === 'tile' && findGroup(this.grid, x, y).length >= MIN_GROUP) candidates.push([x, y]);
      }
    }
    if (candidates.length === 0) return false;
    const [x, y] = candidates[Math.floor(Math.random() * candidates.length)];
    this.resolveAt(x, y);
    return true;
  }

  /** [test] Force une vague immédiate (slam) pour tester la sync après slam. */
  forceWave(): void {
    this.waveTime = 0;
  }

  /** [test] Force un plateau bloqué (2 tuiles de couleurs différentes) pour tester la rangée de secours. */
  forceStuck(): void {
    // Vider la grille et les tuiles existantes
    for (const t of this.tiles) t.destroy();
    this.tiles = [];
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) this.grid[y][x] = null;
    
    // Placer 2 tuiles de couleurs différentes en bas (pas de groupe possible)
    this.grid[7][0] = { color: 0, kind: 'tile', gold: false };
    this.grid[7][1] = { color: 1, kind: 'tile', gold: false };
    this.spawnTile(0, 7, this.grid[7][0]!);
    this.spawnTile(1, 7, this.grid[7][1]!);
    
    // Déclencher la vérification (devrait appeler addRescueRow)
    this.ensureMoves();
  }

  /** [test] Verifie image ≡ grille (régression désync). Renvoie la liste des problèmes (vide = sync). */
  checkSync(): string[] {
    const issues: string[] = [];
    let gridCount = 0;
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (this.grid[y][x]) gridCount++;
    if (this.tiles.length !== gridCount) issues.push(`count ${this.tiles.length}≠${gridCount}`);
    for (const t of this.tiles) {
      const gx = t.getData('gx') as number;
      const gy = t.getData('gy') as number;
      const cell = this.grid[gy] ? this.grid[gy][gx] : undefined;
      if (!cell) { issues.push(`orphan(${gx},${gy})`); continue; }
      if (t.texture.key !== tileKey(cell)) issues.push(`tex(${gx},${gy}):${t.texture.key}≠${tileKey(cell)}`);
    }
    return issues;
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
    this.time.delayedCall(150, () => { this.locked = false; }); // tap possible dès la fondu (grille déjà à jour,cf resolveTap)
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
        this.tweens.killTweensOf(img); // la chute précédente (pas finie) cède la place, pas de tween qui se battent
        img.setScale(1).setAlpha(1); // killTweensOf peut figer un pulse (Paint) en cours → tuile bloquée grossie ; une tuile vivante est toujours 1/1
        const cell = this.grid[ny][x]; // grid = source de vérité
        if (cell) img.setTexture(tileKey(cell)); // re-texture : l'image ≡ la grille (auto-répare tout désync texture/position)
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

    // L'XP ne compte que les tuiles de couleur : les chaines de mines/pierres ne doivent pas faire décoller les niveaux.
    this.xp += Math.floor(xpForClear(res.tiles) * this.mods.xpMult);
    let ups = 0;
    while (this.xp >= xpNeeded(this.level)) {
      this.xp -= xpNeeded(this.level);
      this.level++;
      ups++;
    }

    this.scoreText.setText(`SCORE ${this.score}`);
    this.lvText.setText(`DEPTH ${26 - this.level}`);
    this.xpFill.setScale(Math.min(this.xp / xpNeeded(this.level), 1), 1);

    // Surface atteinte : fin de partie victorieuse
    if (this.level >= 26) {
      this.reachSurface();
      return;
    }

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
      this.refreshRushLine();
      this.openDraft();

    }
  }

  // --- Draft roguelite (point 5) ---

  private comboWindowMs(): number {
    return (COMBO_WINDOW_S + this.mods.comboBonus) * 1000;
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
    this.draftObjects = objs; // enregistré tout de suite : closeDraft doit pouvoir détruire l'overlay même sans carte proposée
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
  }

  private pickUpgrade(id: UpgradeId): void {
    if (!this.draftOpen) return;
    this.locked = true; // évite que le tap de la carte ne retombe sur le plateau
    applyUpgrade(this.mods, id);
    this.owned[id]++;
    this.pendingLevels--;
    this.closeDraft();
    this.refreshPowerBar();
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
      this.ensureMoves(); // un clear level-up avait bloqué le check (draftOpen) → on le relance
      this.maybeRush(); // pile basse → la RUSH prend le relais (écrase la grace)
    }
  }

  /** Barre du bas : pouvoirs pris (ordre fixe UPGRADES), icône ×0.5 + niveau ; le bouclier affiche ses charges restantes. */
  private refreshPowerBar(): void {
    for (const o of this.powerBar) o.destroy();
    this.powerBar = [];
    const owned = UPGRADES.filter((u) => this.owned[u.id] > 0);
    const step = 68;
    const x0 = this.scale.width / 2 - ((owned.length - 1) * step) / 2;
    owned.forEach((u, i) => {
      const x = x0 + i * step;
      this.powerBar.push(
        this.add.image(x, 1160, `ic_${u.id}`).setScale(0.5),
        this.add.text(x, 1202, u.id === 'shield' ? `x${this.mods.shields}` : `LV ${this.owned[u.id]}`, {
          fontFamily: FONT_FAMILY, fontSize: '20px', color: css(TEXT_DIM),
        }).setOrigin(0.5),
      );
    });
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

  /** Place zone/ligne/flèche de RUSH : la pile doit descendre sous la ligne pour trigger le slam anticipé. */
  private refreshRushLine(): void {
    const quota = slamRowsForLevel(this.level);
    const lineY = BOARD_Y + quota * TILE;
    
    // Zone de danger : recouvre tout ce qui est AU-DESSUS de la ligne cible.
    this.dangerZone.setPosition(BOARD_X + (COLS * TILE) / 2, BOARD_Y + (quota * TILE) / 2);
    this.dangerZone.setSize(COLS * TILE, quota * TILE);
    
    // La ligne elle-même.
    this.rushLine.setPosition(BOARD_X + (COLS * TILE) / 2, lineY);
    this.rushLine.setSize(COLS * TILE, 4);
    
    // Flèche indicatrice sur le côté gauche.
    this.rushArrow.clear();
    this.rushArrow.fillStyle(PALETTE.rust, 1);
    this.rushArrow.fillTriangle(BOARD_X - 10, lineY - 8, BOARD_X - 10, lineY + 8, BOARD_X, lineY);
  }


  private maybeRush(): void {
    // Pas de garde « première vague » : le départ 7 rangées > seuil L1 (6) exclut déjà le RUSH au spawn.
    if (this.dead || this.draftOpen || this.slamming || this.rushPending) return;
    // Le RUSH se déclenche si la pile est assez basse pour survivre au slam du niveau actuel.
    if (stackHeight(this.grid) > ROWS - slamRowsForLevel(this.level)) return;
    this.rushPending = true;
    this.waveTime = 0.7; // anticipation immédiate
  }

  /** Plus aucun coup possible → permutation des couleurs sur place (fin du temps mort). */
  private ensureMoves(): void {
    if (this.dead || this.draftOpen || this.rushPending) return;
    if (countClearable(this.grid) === 0 || hasMoves(this.grid)) return;
    shuffleGrid(this.grid, Math.random);
    this.clearHover(); // les couleurs ont changé sous le curseur : la preview doit se recalculer
    for (const t of this.tiles) {
      const gx = t.getData('gx') as number;
      const gy = t.getData('gy') as number;
      const cell = this.grid[gy][gx];
      if (cell) t.setTexture(tileKey(cell));
    }
    
    // Si toujours bloqué après shuffle → rangée de secours
    if (!hasMoves(this.grid)) {
      this.addRescueRow();
    } else {
      this.flashMessage('SHUFFLE !', PALETTE.teal);
    }
  }

  /** Rangée de secours : le shuffle n'a pas pu créer de coup valide (multiset trop petit).
   *  Ajoute 1 rangée sans reset du chrono ni vérification d'overflow — juste un coup de pouce. */
  private addRescueRow(): void {
    slamRow(this.grid, Math.random, this.mods, 1);
    
    // Sync visuals : pousser les tuiles existantes vers le haut
    for (const tile of this.tiles) {
      const gx = tile.getData('gx') as number;
      const gy = tile.getData('gy') as number;
      const ny = gy - 1;
      if (ny < 0) {
        // Tuile poussée hors plateau : détruire (edge case, rare)
        this.tiles = this.tiles.filter((t) => t !== tile);
        tile.destroy();
        continue;
      }
      tile.setData('gy', ny);
      this.tweens.add({ targets: tile, y: cellPos(gx, ny).y, duration: 200, ease: 'Cubic.easeOut' });
    }
    
    // Ajouter la nouvelle rangée en bas
    const gy = ROWS - 1;
    for (let x = 0; x < COLS; x++) {
      const cell = this.grid[gy][x];
      if (cell) {
        const p = cellPos(x, gy);
        const img = this.add.image(p.x, p.y, tileKey(cell));
        img.setData('gx', x);
        img.setData('gy', gy);
        this.tiles.push(img);
        this.tweens.add({ targets: img, y: p.y, duration: 200, ease: 'Cubic.easeOut' });
      }
    }
    
    this.flashMessage('RESCUE', PALETTE.teal);
    // NE PAS reset waveTime, NE PAS appeler die()
  }

  // --- Vague de 10 s (point 2) ---

  private slam(): void {
    // 1re vague = 1 rangée (tuto) : depuis une pile de 7, une vague de 2 serait un piège mortel pour un joueur passif.
    // Ensuite : pleine taille selon le niveau (RUSH comprise).
    const rows = this.firstSlamDone ? slamRowsForLevel(this.level) : 1;

    const { overflow, shieldUsed } = slamRow(this.grid, Math.random, this.mods, rows);
    this.slamming = true;
    this.clearHover(); // la grille a bougé : un contour périmé mentirait
    this.sound.play('slam');

    if (shieldUsed) {
      this.cameras.main.flash(200, 0xc0, 0xd1, 0xcc);
      this.flashMessage('SHIELD !', PALETTE.teal);
      this.refreshPowerBar();
    }

    // Les tuiles existantes montent de `rows` rangées ; si le bouclier a sauvé le run,
    // celles qui finissent dans les 2 rangées du haut sont détruites.
    for (const tile of this.tiles) {
      const gx = tile.getData('gx') as number;
      const gy = tile.getData('gy') as number;
      const ny = gy - rows;
      if ((shieldUsed && ny <= 1) || ny < 0) {
        // Bouclier : les 2 rangées du haut sautent ; ny<0 (poussée hors plateau) : détruite — un fantôme
        // gonfle le compteur de colonne et le prochain dropVisual lirait grid[-1] (crash à la mort).
        this.tiles = this.tiles.filter((t) => t !== tile);
        tile.destroy();
        continue;
      }
      tile.setData('gy', ny);
      this.tweens.add({ targets: tile, y: cellPos(gx, ny).y, duration: 200, ease: 'Cubic.easeOut' });
    }

    // Les nouvelles rangées glissent depuis sous l'écran, décalées les unes des autres.
    for (let r = 0; r < rows; r++) {
      const gy = ROWS - 1 - r;
      for (let x = 0; x < COLS; x++) {
        const cell = this.grid[gy][x];
        if (cell) {
          const p = cellPos(x, gy);
          const img = this.add.image(p.x, p.y + TILE * (r + 1), tileKey(cell));
          img.setData('gx', x);
          img.setData('gy', gy);
          this.tiles.push(img);
          this.tweens.add({ targets: img, y: p.y, duration: 200, delay: r * 90, ease: 'Cubic.easeOut' });
        }
      }
    }

    this.cameras.main.shake(150, 0.004 + 0.004 * rows); // plus de rangées = secousse plus forte

    this.time.delayedCall(220 + (rows - 1) * 90, () => {
      if (overflow) {
        this.die();
      } else {
        // Thème de la jam : le chrono reste 10 s, quoi qu'il arrive (pas de grace même après un gros slam).
        this.waveTime = WAVE_SECONDS;
        this.lastSecond = -1;
        this.slamming = false;
        this.rushPending = false;
        this.firstSlamDone = true;
        this.refreshRushLine();
        this.ensureMoves(); // l'auto-RUSH (plateau ≤ seuil) est géré par update(), pas ici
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

  /** Surface atteinte : fin victorieuse du run. */
  private reachSurface(): void {
    this.dead = true;
    this.locked = true;
    this.sound.play('levelup'); // son de victoire (réutilise levelup)
    this.cameras.main.flash(500, 255, 255, 255); // flash blanc
    this.time.delayedCall(600, () => fadeTo(this, SCENES.gameOver, { score: this.score, victory: true }));
  }
}