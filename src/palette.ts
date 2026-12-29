// Palette Steam Lords (Slynyrd, Lospec) — 16 couleurs, figée pour la jam.
// Source: https://lospec.com/palette-list/steam-lords  |  .ase/.hex dans public/palettes/
// Noms par famille de teinte + clarté ; les rôles UI sont aliasés en bas.

export const PALETTE = {
  ink: 0x170e19,        // presque noir violacé — OUTLINE
  nightPlum: 0x2f213b,  // prune profond — BG
  plum: 0x3b2137,       // prune
  rust: 0x603b3a,       // brun-rouge sombre
  umber: 0x775c4f,      // brun
  olive: 0x77744f,      // olive
  sand: 0xa19f7c,       // kaki clair (chaud)
  forest: 0x213b25,     // vert foncé
  moss: 0x3a604a,       // vert
  leaf: 0x4f7754,       // vert clair
  indigo: 0x433a60,     // violet-bleu
  slate: 0x4f5277,      // bleu-gris
  steel: 0x65738c,      // gris-bleu
  mist: 0x7c94a1,       // gris-bleu clair
  teal: 0xa0b9ba,       // turquoise clair
  frost: 0xc0d1cc,      // turquoise pâle — TEXT
} as const;

// Rôles UI (source unique de vérité pour fond/texte/contour).
export const BG = PALETTE.nightPlum;
export const OUTLINE = PALETTE.ink;
export const TEXT = PALETTE.frost;
export const TEXT_DIM = PALETTE.mist;

/** Liste des 16 couleurs (pour Aseprite / debug). */
export const PALETTE_LIST: readonly number[] = Object.values(PALETTE);

/** Convertit une couleur palette (number) en chaîne CSS '#rrggbb' (Phaser Text attend une string). */
export function css(color: number): string {
  return '#' + color.toString(16).padStart(6, '0');
}