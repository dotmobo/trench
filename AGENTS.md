# Agents Guide - TRENCH

## Core Architecture
- **Logic**: Pure TypeScript in `src/logic.ts`. No Phaser imports. All game rules (clear, gravity, slam, XP) are testable via Vitest.
- **Orchestration**: `src/game.ts` handles Phaser scene management, input, and rendering.
- **State**: The `grid` (2D array) is the single source of truth.
- **Coordinates**: `(0,0)` is top-left. `y` increases downwards.
- **Input**: mouse = tap immédiat + preview au survol. Tactile = press → preview, drag → la preview suit, release → action (`touchPressId` ; relâchement hors plateau / `touchcancel` annule ; un nouveau doigt adopte la press — auto-guérison). La preview est un tir à blanc sur clone (`drawPreview`) — ne mute jamais la grille.

## Critical Gotchas
- **Grid Mutation**: `resolveTap` and `applyGravity` mutate the grid. For previews/dry-runs (like hover), you **must** deep-clone the grid first.
- **Slam/Overflow**: Death occurs if the top row (`grid[0]`) is occupied during a slam. Shields consume a charge to clear the top 2 rows and prevent death.
- **Desync**: To prevent texture/position drift, `dropVisual` and `slam` must strictly synchronize the Phaser Image positions with the `grid` state. Tiles pushed off-board (`ny < 0`) are destroyed and removed from `this.tiles` — a ghost inflates the column count and `dropVisual` reads `grid[-1]` (crash in the death window). Use `checkSync()` hook in smoke tests to verify.

## Developer Commands
- **Test**: `npm test` (Runs Vitest suite).
- **Build**: `npm run build` (Tsc typecheck + Vite build).
- **Smoke**: `npm run smoke` (Puppeteer test for boot, desync, and overlay regressions).
- **Packaging**: `npm run zip` (Builds and packages for itch.io).

## Gameplay Mechanics (current v1)
- **Slam**: Every 10s, rows are added. The first wave is always 1 row (tutorial — a 2-row wave on the 7-row starting stack would kill a passive player); after that, `slamRowsForLevel(level)` rows, escalating from 2 (L1) to 7 (L20).
- **RUSH**: Triggered when `stackHeight(grid) <= ROWS - slamRowsForLevel(level)`. Triggers the wave immediately (0.7s). The run starts with 7 rows — above the L1 threshold (6) — so no RUSH can fire at spawn, and the red line / danger zone / arrow are visible and honest from second 0.
- **Progression**: XP curve is `100 + level * 50`.
- **Draft**: Level-up pauses the game and offers 1 of 3 upgrades.

## Verification Flow
Whenever changing gameplay or rendering:
1. `npm test` $\rightarrow$ Ensure no logic regressions.
2. `npm run build` $\rightarrow$ Ensure no TS type errors.
3. `npm run smoke` $\rightarrow$ Ensure no visual desync or boot errors.
4. Playtest $\rightarrow$ Verify "feel" and balance.
