import Phaser from 'phaser';
import { SCENES } from './scenes';
import { fadeTo } from './transitions';
import { FONT_FAMILY } from './font';
import { TEXT, TEXT_DIM, css } from './palette';
import { getBest } from './best';

export class MenuScene extends Phaser.Scene {
  constructor() { super(SCENES.menu); }

  create(): void {
    const { width: W, height: H } = this.scale;

    this.add.text(W / 2, H / 2 - 160, '10-SECOND\nDEPTHS', {
      fontFamily: FONT_FAMILY, fontSize: '72px', color: css(TEXT), align: 'center',
    }).setOrigin(0.5);

    const best = getBest();
    if (best > 0) {
      this.add.text(W / 2, H / 2 - 30, `BEST : ${best}`, {
        fontFamily: FONT_FAMILY, fontSize: '32px', color: css(TEXT_DIM),
      }).setOrigin(0.5);
    }

    const tap = this.add.text(W / 2, H / 2 + 120, 'TAP TO START', {
      fontFamily: FONT_FAMILY, fontSize: '32px', color: css(TEXT_DIM),
    }).setOrigin(0.5);

    this.tweens.add({ targets: tap, alpha: 0.2, duration: 600, yoyo: true, repeat: -1 });

    this.input.once('pointerdown', () => fadeTo(this, SCENES.game));
  }
}