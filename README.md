# TRENCH

<img src="cover.png" alt="TRENCH cover" width="480">

A tile-matching roguelite for mobile portrait — one round lasts **10 seconds**.

Every 10 s, a wave slams in from the bottom and pushes new rows up. Empty the board before the trench closes in. Death ends the run — pure score attack.

<img src="screenshot.png" alt="TRENCH in game: the red RUSH line and the stack" width="320">

- **Playable**: HTML5 web build (Phaser 4), mobile portrait 720×1280, touch.
- **Jam**: Slapjam #4 — theme "10 Seconds".

## Gameplay

- **Tap** (mobile: press to preview, release to clear) a group of 3+ same-color tiles → it explodes, gravity kicks in, chain taps for combos.
- **10 s wave**: rows rise from the bottom — 1 row for the first wave, then 2 to 7 depending on level. Stack reaches the top → death. You start with 7 rows, already inside the danger zone.
- **RUSH**: a red line marks the survival zone. Dig the stack below it and the wave comes early — the pace never stops.
- **Level-up**: draft 1 of 3 powers (BOMB, SHIELD, DYNAMITE, PAINT, GOLD, CROSS, COMBO, STUDY, TREASURE). Builds stack.
- Special tiles: **stone** (crumbles when a clear happens next to it), **mine** (3×3 explosion, chain reactions), **gold** (score/XP bonus).

## Dev

```bash
npm install
npm run dev      # dev server
npm test         # vitest — pure logic (src/logic.ts)
npm run build    # tsc strict + vite build → dist/
npm run smoke    # puppeteer smoke test (boot, desync, overlays)
npm run zip      # build + submission.zip (index.html at root)
npm run shots    # 720×1280 screenshots → shots/
```

Before any commit: `npm test` + `npm run build` + `npm run smoke` green.

## Structure

| File | Role |
|---|---|
| `src/logic.ts` | Pure game logic (zero Phaser) — tested with Vitest |
| `src/game.ts` | Phaser game scene (input, rendering, waves, draft) |
| `src/board.ts` | Grid geometry + textures |
| `scripts/smoke.mjs` | Runtime test (puppeteer, headless chromium) |
| `plan.md` / `TODO.md` | Jam plan and task tracking |
| `AGENTS.md` | Guide for AI agents |

## Credits

- Font: [m6x11plus](https://managore.itch.io/m6x11plus) by Daniel Linssen
- Palette: Steam Lords by Slynyrd (Lospec)
- SFX: [soundza.com](https://soundza.com)
- Code & art: Qwen 4 + OpenCode + Aseprite (AI-assisted)
