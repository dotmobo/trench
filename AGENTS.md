# Agents Guide - TRENCH

## Core Architecture
- **Logic**: Pure TypeScript in `src/logic.ts`. No Phaser imports. All game rules (clear, gravity, slam, XP) are testable via Vitest.
- **Orchestration**: `src/game.ts` handles Phaser scene management, input, and rendering.
- **State**: The `grid` (2D array) is the single source of truth.
- **Coordinates**: `(0,0)` is top-left. `y` increases downwards.

## Critical Gotchas
- **Grid Mutation**: `resolveTap` and `applyGravity` mutate the grid. For previews/dry-runs (like hover), you **must** deep-clone the grid first.
- **Slam/Overflow**: Death occurs if the top row (`grid[0]`) is occupied during a slam. Shields consume a charge to clear the top 2 rows and prevent death.
- **Desync**: To prevent texture/position drift, `dropVisual` and `slam` must strictly synchronize the Phaser Image positions with the `grid` state. Use `checkSync()` hook in smoke tests to verify.

## Developer Commands
- **Test**: `npm test` (Runs Vitest suite).
- **Build**: `npm run build` (Tsc typecheck + Vite build).
- **Smoke**: `npm run smoke` (Puppeteer test for boot, desync, and overlay regressions).
- **Packaging**: `npm run zip` (Builds and packages for itch.io).

## Gameplay Mechanics (current v1)
- **Slam**: Every 10s, `slamRowsForLevel(level)` rows are added. Escalates from 2 (L1) to 7 (L20).
- **RUSH**: Triggered when `stackHeight(grid) <= ROWS - slamRowsForLevel(level)`, and only after the first natural wave (`firstSlamDone` — at spawn the 5-row stack is already under the L1 threshold). Triggers the wave immediately (0.7s). The red line / danger zone / arrow stay hidden until the first wave completes, so the visual rule appears exactly when it becomes true.
- **Progression**: XP curve is `100 + level * 50`.
- **Draft**: Level-up pauses the game and offers 1 of 3 upgrades.

## Verification Flow
Whenever changing gameplay or rendering:
1. `npm test` $\rightarrow$ Ensure no logic regressions.
2. `npm run build` $\rightarrow$ Ensure no TS type errors.
3. `npm run smoke` $\rightarrow$ Ensure no visual desync or boot errors.
4. Playtest $\rightarrow$ Verify "feel" and balance.
