import Phaser from 'phaser';
import { SCENES } from './scenes';
import { fadeTo } from './transitions';
import { FONT_FAMILY } from './font';
import { TEXT, TEXT_DIM, css } from './palette';

export class MenuScene extends Phaser.Scene {
  constructor() { super(SCENES.menu); }

  create(): void {
    const { width: W, height: H } = this.scale;

    this.add.text(W / 2, H / 2 - 100, 'TITRE\nDU JEU', {
      fontFamily: FONT_FAMILY, fontSize: '48px', color: css(TEXT), align: 'center',
    }).setOrigin(0.5);

    const tap = this.add.text(W / 2, H / 2 + 120, 'TAP TO START', {
      fontFamily: FONT_FAMILY, fontSize: '32px', color: css(TEXT_DIM),
    }).setOrigin(0.5);

    this.tweens.add({ targets: tap, alpha: 0.2, duration: 600, yoyo: true, repeat: -1 });

    this.input.once('pointerdown', () => fadeTo(this, SCENES.game));
  }
}