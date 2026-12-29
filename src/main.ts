import Phaser from 'phaser';
import { MenuScene } from './menu';
import { GameScene } from './game';
import { GameOverScene } from './gameover';
import { loadFont } from './font';
import { BG } from './palette';

async function boot(): Promise<void> {
  // Le jeu DOIT démarrer même si la police échoue (fallback monospace déjà prévu).
  try {
    await loadFont();
  } catch (e) {
    console.warn('Police non chargée, fallback monospace', e);
  }
  new Phaser.Game({
    type: Phaser.AUTO,
    width: 720,
    height: 1280,
    backgroundColor: BG,
    pixelArt: true,
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene: [MenuScene, GameScene, GameOverScene],
  });
}

boot();