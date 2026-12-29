/** Police du jeu (m6x11plus, Daniel Linssen, OFL — credits dans la page itch). */
export const FONT_FAMILY = '"m6x11plus", monospace';

/** Attend que la police (@font-face dans index.html) soit prête avant le premier rendu. */
export async function loadFont(): Promise<void> {
  await document.fonts.load('32px "m6x11plus"');
}