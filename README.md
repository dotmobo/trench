# TRENCH

Roguelite de puzzle de tuiles pour mobile portrait — un round dure **10 secondes**.

Tous les 10 s, une vague slamme depuis le bas et pousse de nouvelles rangées. Vide le plateau avant que la tranchée ne se referme. Mort = fin du run, score attack pur.

<img src="screenshot.png" alt="TRENCH en jeu : la ligne rouge de RUSH et la pile qui descend" width="320">

- **Jouable** : build web HTML5 (Phaser 4), mobile portrait 720×1280, tactile.
- **Jam** : Slapjam #4 — thème « 10 Seconds ».

## Gameplay

- **Tap** un groupe de 3+ tuiles de même couleur → il explose, gravité, combos en enchaînant.
- **Vague 10 s** : des rangées montent du bas (2 à 7 selon le niveau). Le sommet atteint le haut → mort.
- **RUSH** : une ligne rouge marque la zone de survie. Si la pile descend dessous, la vague arrive en avance — le rythme ne s'arrête jamais.
- **Level-up** : draft 1 pouvoir sur 3 (BOMB, SHIELD, DYNAMITE, PAINT, GOLD, CROSS, COMBO, STUDY, TREASURE). Builds cumulables.
- Tuiles spéciales : **pierre** (se craèle si un clear est à côté), **mine** (explose en 3×3, réactions en chaîne), **or** (bonus score/XP).

## Dev

```bash
npm install
npm run dev      # serveur de dev
npm test         # vitest — logique pure (src/logic.ts)
npm run build    # tsc strict + vite build → dist/
npm run smoke    # smoke test puppeteer (boot, désync, overlays)
npm run zip      # build + submission.zip (index.html à la racine)
npm run shots    # captures 720×1280 → shots/
```

Avant tout commit : `npm test` + `npm run build` + `npm run smoke` verts.

## Structure

| Fichier | Rôle |
|---|---|
| `src/logic.ts` | Logique pure du jeu (zéro Phaser) — testée avec Vitest |
| `src/game.ts` | Scène de jeu Phaser (input, rendu, vague, draft) |
| `src/board.ts` | Géométrie de la grille + textures |
| `scripts/smoke.mjs` | Test runtime (puppeteer, chromium headless) |
| `plan.md` / `TODO.md` | Plan de jam et suivi des points |
| `AGENTS.md` | Guide pour agents IA |

## Credits

- Police : [m6x11plus](https://managore.itch.io/m6x11plus) par Daniel Linssen
- Palette : Steam Lords par Slynyrd (Lospec)
- SFX : [soundza.com](https://soundza.com)
- Code & art : Qwen 4 + OpenCode + Aseprite (assistés par IA)
