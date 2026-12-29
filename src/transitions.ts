import Phaser from 'phaser';
import { BG } from './palette';

/** Fondu sortant vers la couleur du fond (pas le noir) puis lancement de la scène cible. */
export function fadeTo(scene: Phaser.Scene, target: string, data?: Record<string, unknown>): void {
  const r = (BG >> 16) & 0xff;
  const g = (BG >> 8) & 0xff;
  const b = BG & 0xff;
  scene.cameras.main.fadeOut(300, r, g, b);
  scene.cameras.main.once('camerafadeoutcomplete', () => scene.scene.start(target, data));
}