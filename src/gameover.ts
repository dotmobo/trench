import Phaser from 'phaser';
import { SCENES } from './scenes';
import { fadeTo } from './transitions';
import { FONT_FAMILY } from './font';
import { PALETTE, TEXT, TEXT_DIM, css } from './palette';
import { getBest, setBest } from './best';

/** Données reçues via scene.start (frontière : on valide ce qu'on affiche). */
interface GameOverData {
  readonly score: number;
  readonly victory?: boolean;
}

export class GameOverScene extends Phaser.Scene {
  constructor() { super(SCENES.gameOver); }

  create(data: Partial<GameOverData>): void {
    const { width: W, height: H } = this.scale;
    const score = typeof data.score === 'number' && Number.isFinite(data.score) ? data.score : 0;
    const victory = data.victory === true;
    const newBest = setBest(score);

    this.add.text(W / 2, H / 2 - 120, victory ? 'SURFACE REACHED' : 'GAME OVER', {
      fontFamily: FONT_FAMILY, fontSize: '48px', color: css(victory ? PALETTE.leaf : TEXT),
    }).setOrigin(0.5);

    this.add.text(W / 2, H / 2, `SCORE : ${score}`, {
      fontFamily: FONT_FAMILY, fontSize: '32px', color: css(TEXT_DIM),
    }).setOrigin(0.5);

    this.add.text(W / 2, H / 2 + 60, newBest ? 'NEW BEST !' : `BEST : ${getBest()}`, {
      fontFamily: FONT_FAMILY, fontSize: '32px', color: css(newBest ? PALETTE.sand : TEXT_DIM),
    }).setOrigin(0.5);

    const retry = this.add.text(W / 2, H / 2 + 140, 'TAP TO RETRY', {
      fontFamily: FONT_FAMILY, fontSize: '32px', color: css(TEXT_DIM),
    }).setOrigin(0.5);
    this.tweens.add({ targets: retry, alpha: 0.2, duration: 600, yoyo: true, repeat: -1 });

    this.input.once('pointerdown', () => fadeTo(this, SCENES.game));
  }
}