# TODO détaillée — « 10-Second Depths »

> **Workflow (strict) :** on déroule les points **dans l'ordre**, un à un.
> Après chaque point : **tests unitaires** (`npm test`) verts **+ test humain** (tu joues sur `npm run dev`) validé → **commit** → point suivant.
> Pas de point sauté, pas de deux points dans un même commit.
>
> Légende : ⬜ à faire · 🟡 en cours · ✅ fait
> Chiffres = valeurs de départ, **à calibrer au playtest (point 10)**.

---

## Point 1 — Cœur tuiles ✅

**But :** un plateau 6×8 de tuiles colorées ; on tape un groupe (≥2 de même couleur adjacentes) → il explose, les tuiles au-dessus tombent.

**Fichiers :** `src/logic.ts` (réécrit le scaffold), `src/logic.test.ts`, `src/board.ts` (nouveau), `src/game.ts`.

**Modèle de données (`logic.ts`) :**
- [x] Constantes `COLS = 6`, `ROWS = 8`, `TILE_COLORS` = 5 couleurs palette (rust, sand, indigo, teal, leaf).
- [x] Type `TileKind = 'tile' | 'stone' | 'mine'` (stone/mine servis aux points 4+ ; definis des maintenant pour stabiliser le modèle).
- [x] Type `Cell = { color: number; kind: TileKind; gold: boolean }` ; `Grid = (Cell | null)[][]` avec `grid[y][x]`, y=0 en haut.
- [x] `type Rng = () => number` (injecté pour les tests).

**Logique pure (`logic.ts`) :**
- [x] `newGrid(rng, filledRows = 4): Grid` — remplit les `filledRows` dernières rangées de tuiles couleur aléatoires (kind 'tile', gold false) ; rangées du haut à null.
- [x] `findGroup(grid, x, y): Array<[number, number]>` — flood fill 4-connecté même couleur (kind 'tile') ; `[]` si départ vide/pierre/mine ou hors plateau.
- [x] `applyGravity(grid): void` — par colonne, compacte les cellules non-null vers le bas en gardant l'ordre (mute la grille).
- [x] `resolveTap(grid, x, y): { removed: Array<[number, number]> } | null` — `findGroup` ; si < 2 → `null` ; sinon retire ces cellules (→ null) + `applyGravity` ; renvoie les positions retirées. *(Gagnera le score au point 3, les spéciales au point 4, les mods au point 5.)*

**Tests unitaires (`logic.test.ts`, vitest) :**
- [x] `findGroup` : forme en L → toutes les cellules ; tuile isolée → `[elle-même]` (mais `resolveTap` la rejettera) ; pierre/mine jamais incluses ; hors plateau → `[]`.
- [x] `resolveTap` : groupe ≥2 retiré + mis à null ; groupe de 1 → `null` (grille inchangée) ; après retrait les colonnes se compactent (gravité).
- [x] `applyGravity` : les tuiles tombent en bas en gardant l'ordre ; colonne vide reste vide.
- [x] `newGrid` : 4 dernières rangées remplies, 4 du haut vides, tout kind 'tile'.

**Rendu (`board.ts` + `game.ts`) :**
- [x] `board.ts` : `TILE = 100`, `BOARD_X = 60`, `BOARD_Y ≈ 320` (HUD au-dessus), `cellPos(x,y)`, `tileKey(cell)`, `buildTextures(scene)` — carré biseauté par couleur (remplissage palette + contour `ink` + relief clair haut/gauche, sombre bas/droite).
- [x] `game.ts` : affiche la grille en images ; `pointerdown` → coordonnées cellule → `resolveTap` → si valide : pop des tuiles retirées (scale+fade ~150 ms) puis tween des tuiles restantes vers leurs nouvelles positions (chute ~200 ms) ; input verrouillé pendant l'animation.
- [x] Panneau de fond derrière les tuiles (plum + contour ink).

**Test humain :**
- [x] Le plateau 6×8 s'affiche (bas rempli), couleurs distinguables.
- [x] Je tape un groupe → il explose, les tuiles au-dessus tombent ; zéro erreur console.
- [x] Tape une tuile isolée / le vide → rien ne se passe (pas de crash).
- [x] Taper vite et répétitivement ne casse pas la grille.

**Commit :** `feat(core): tap-clear + gravity`

---

## Point 2 — La vague de 10 secondes ✅

**But :** gros compte à rebours 10→0 ; une rangée slampe en bas toutes les 10 s ; débordement en haut → mort → game over.

**Fichiers :** `logic.ts`, `logic.test.ts`, `game.ts`, `gameover.ts` (existe déjà).

**Logique pure :**
- [x] `WAVE_SECONDS = 10`.
- [x] `slamRow(grid, rng): { overflow: boolean }` — détecte l'overflow (une cellule présente dans `grid[0]`), pousse toutes les rangées d'une vers le haut (`grid[y] = grid[y+1]`), ajoute une rangée aléatoire pleine en bas (`grid[ROWS-1]`) ; mute la grille ; renvoie `overflow`.

**Tests unitaires :**
- [x] `slamRow` : les rangées montent (ancienne rangée 1 → rangée 0), nouvelle rangée pleine en bas.
- [x] `slamRow` : `overflow=false` si rangée du haut vide ; `overflow=true` si une cellule y est.
- [x] `slamRow` plateau plein → `overflow=true`.

**Rendu :**
- [x] Countdown (grand texte, centre haut), tick chaque seconde ; pulsation au changement d'entier ; passe en rouge/rust ≤ 3 s.
- [x] `update(time, delta)` : décrément `waveTime` si non-pausé/non-mort ; à ≤ 0 → `slamRow` + animation.
- [x] Animation slam : les images de tuiles montent d'une rangée (tween), la nouvelle rangée du bas glisse depuis sous l'écran ; shake caméra (~150 ms).
- [x] Sur overflow : mort → shake + `fadeTo(gameOver, { score })` *(le bouclier arrive au point 5)*.
- [x] Reset `waveTime = WAVE_SECONDS` après chaque slam.

**Test humain :**
- [x] Le countdown est visible et décompte ; une rangée arrive en bas toutes les 10 s.
- [x] Le plateau monte d'une rangée à chaque slam ; la nouvelle rangée entre en bas.
- [x] Je laisse le plateau se remplir → overflow → écran GAME OVER → TAP TO RETRY relance un run neuf.
- [x] Le countdown devient rouge dans les 3 dernières secondes.

**Commit :** `feat(core): 10s wave + slam + death`

---

## Point 3 — Score + XP + Niveau + Combo ✅

**But :** la boucle de récompense — score, barre d'XP, niveau, combo si j'enchaîne vite.

**Fichiers :** `logic.ts`, `logic.test.ts`, `game.ts`.

**Logique pure :**
- [x] `MAX_SCORE = 999_999` (garder l'existant).
- [x] `comboMult(chain): number` = `min(1 + 0.25 * (chain - 1), 3)`.
- [x] `xpForClear(n): number` = `floor(n * n / 2)` (n = nb de tuiles retirées).
- [x] `xpNeeded(level): number` = `8 + level * 6`.
- [x] `scoreForClear(removed, stones, golds, chain, scoreMult): number` = `min(floor((removed*10 + stones*20 + golds*50) * scoreMult * comboMult(chain)), MAX_SCORE)`. *(stones/golds = 0 au point 3 ; servis au point 4.)*
- [x] `resolveTap` : `removed` (positions) suffit au point 3 (`removed.length`) ; les compteurs stones/golds arriveront au point 4.

**Tests unitaires :**
- [x] `comboMult` : chain 1 → 1 ; chain 2 → 1.25 ; chain ≥ 9 → plafond 3.
- [x] `xpForClear` : n=2 → 2 ; n=4 → 8 ; n=8 → 32.
- [x] `xpNeeded` : courbe croissante (level 1 → 14, level 2 → 20…).
- [x] `scoreForClear` : calcul de base + plafond `MAX_SCORE` respecté.

**Rendu (HUD) :**
- [x] Textes « SCORE n », « LV n », barre d'XP (rect fond + rect remplissage mis à l'échelle `xp / xpNeeded(level)`), compteur combo « COMBO xN » (affiché si chain ≥ 2).
- [x] Timing combo : `comboWindow = 3 s` ; chain++ si temps depuis dernier clear < window, sinon chain = 1.
- [x] Sur clear : ajouter score + XP ; tant que `xp ≥ xpNeeded(level)` : `xp -= needed`, `level++` (`pendingLevels` arrivera au point 5 avec le draft).
- [x] Flash « LEVEL UP ! » (placeholder — les vraies cartes arrivent au point 5).
- [x] Popup de score au tap (« +n » qui monte et disparaît).

**Test humain :**
- [x] Clear des tuiles → le score monte, la barre d'XP se remplit.
- [x] XP pleine → flash LEVEL UP, le niveau monte.
- [x] J'enchaîne des clears vite → combo ×2, ×3 affiché ; le combo se reset après ~3 s d'inactivité.
- [x] Le score ne dépasse jamais MAX_SCORE.

**Commit :** `feat(progression): score + xp + level + combo`

---

## Point 4 — Tuiles spéciales (pierre + mine) ✅

**But :** profondeur du plateau + **le fix** : la mine est interactive dès la vague 1 (pas d'obstacle mort).

**Fichiers :** `logic.ts`, `logic.test.ts`, `board.ts`, `game.ts`.

**Logique pure (étend `resolveTap` + le spawn) :**
- [x] Spawn : `newGrid`/`slamRow` génèrent aussi des pierres (~8 %) et des mines (~5 %) en plus des tuiles couleur (via rng ; kind 'stone'/'mine', color -1).
- [x] Étendre le set de retrait de `resolveTap` avec une **résolution en chaîne** (boucle jusqu'à stabilisation, le set ne fait que grossir) :
  - Pierre **adjacente (orthogonale)** à une cellule 'tile' retirée → se craèle (ajoutée au set).
  - Mine **adjacente (orthogonale)** à une cellule retirée → explose : ajoute son 3×3 au set ; les mines voisines de ce 3×3 explosent à leur tour (chaîne).
- [x] `resolveTap` renvoie les compteurs incluant pierres/mines retirées.

**Tests unitaires :**
- [x] Pierre adjacente à un groupe cleared → retirée (craèle).
- [x] Mine adjacente à un groupe cleared → explose en 3×3, retire les voisines.
- [x] Chaîne de mines : l'explosion d'une mine touche une autre mine → les deux explosent.
- [x] Pas de boucle infinie sur un champ dense de mines.
- [x] Spawn : `newGrid`/`slamRow` produisent pierres et mines aux taux attendus (rng seedé).

**Rendu :**
- [x] `board.ts` : texture pierre (gris + fissures), texture mine (foncée + cœur/étincelle claire).
- [x] `game.ts` : animation d'explosion (flash/shake) sur les mines, craèlement sur les pierres.

**Test humain :**
- [x] Les pierres sont visibles ; je clear à côté → elle se craèle.
- [x] Les mines sont visibles ; je clear à côté → explosion 3×3 ; chaîne si plusieurs mines proches.
- [x] Aucune mine ne devient un obstacle mort (toujours retirable via un clear adjacent).
- [x] Zéro erreur console / aucun hang sur les chaînes d'explosions.

**Commit :** `feat(core): stone + mine + chain explosions`

---

## Point 5 — Draft roguelite (10 pouvoirs) ✅

**But :** level up → pause (timer gelé) → choix 1 carte sur 3 → pouvoir appliqué → reprise avec grace.

**Fichiers :** `logic.ts`, `logic.test.ts`, `game.ts`.

**Logique pure :**
- [x] Interface `Mods` + `freshMods(): Mods` — champs : `waveBonus, bombRadius, paintRadius, comboBonus, xpMult (déf. 1), scoreMult (déf. 1), cross, shields, goldChance, dynamite`.
- [x] Type `UpgradeId` + `UPGRADES: readonly UpgradeDef[]` — les 10 pouvoirs `{ id, name, desc, max }` (Stretch ×3, Bomb ×2, Paint ×2, Combo ×3, Study ×3, Treasure ×3, Cross ×1, Shield ×3, Gold ×2, Dynamite ×2).
- [x] `applyUpgrade(mods, id): void` — incrémente le bon champ (stretch→waveBonus+2, bomb→bombRadius+1, combo→comboBonus+1.5, study→xpMult+0.5, treasure→scoreMult+0.5, cross→cross=1, shield→shields+1, gold→goldChance+0.1, paint→paintRadius+1, dynamite→dynamite+1).
- [x] `draft(rng, owned, count = 3): UpgradeId[]` — tire `count` ids **distincts** parmi les pouvoirs dont `owned[id] < max` (shuffle partiel).
- [x] `resolveTap(grid, x, y, mods)` applique les mods : Bomb (3×3 autour du tap), Cross (ligne + colonne du tap), Paint (recolorie les voisines de la couleur du groupe), Dynamite (les pierres retirées explosent) ; renvoie aussi les cellules peintes.
- [x] Bouclier : sur overflow, si `shields > 0` → `shields--`, vider les 2 rangées du haut, continuer (au lieu de mourir).

**Tests unitaires :**
- [x] `draft` : renvoie 3 ids distincts ; exclut les pouvoirs maxés ; gère un pool < 3.
- [x] `applyUpgrade` : chaque id modifie le champ attendu.
- [x] `resolveTap` avec `bombRadius=1` → retire le 3×3 autour du tap.
- [x] `resolveTap` avec `cross=1` → retire la ligne + la colonne du tap.
- [x] `resolveTap` avec `paintRadius=1` → recolorie les voisines orthogonales de la couleur du groupe.
- [x] `freshMods` : défauts sains (xpMult=1, scoreMult=1, le reste à 0).

**Rendu (overlay de draft) :**
- [x] Sur level up (`pendingLevels > 0`) : overlay — rect assombri + « LEVEL UP ! » + **3 cartes empilées** (grosses cibles tactiles ; nom + description + niveau si déjà possédé).
- [x] Gèle le timer de vague (`uiPaused`) ; cartes interactives ; tap → `applyUpgrade` + `owned[id]++` + fermer l'overlay.
- [x] Si `pendingLevels > 1` → rouvrir pour le suivant.
- [x] À la reprise : grace `waveTime = max(waveTime, 1.5)`.
- [x] Stretch modifie la prochaine vague : `WAVE_SECONDS + waveBonus`.

**Test humain :**
- [x] Level up → 3 cartes apparaissent, le timer est gelé (countdown arrêté).
- [x] Je choisis une carte → l'overlay se ferme, le pouvoir est actif (ex. Stretch → prochaine vague 12 s ; Bomb → les clears explosent en 3×3).
- [x] Plusieurs level-ups empilés → je repioche.
- [x] La reprise a une mini-grace (pas de slam immédiat).
- [x] Avec Bouclier : un débordement me tue pas, il consomme le bouclier.

**Commit :** `feat(roguelite): upgrade draft + 10 powers`

---

## Point 6 — Juice ✅

**But :** que ça feel bon — animations et retours satisfaisants.

- [x] Pop des tuiles (scale + fade), chute avec easing.
- [x] Shake caméra sur slam + sur grosses explosions.
- [x] Popups score/combo ; pulsation du countdown ; flash écran sur gros clear.
- [x] Explosion des mines (flash) ; particules **si** le temps le permet (émetteur Phaser ou carrés en tween) — sinon skip. → **skip** (inutile : le reste suffit).
- [x] Tap invalide : la tuile tremble (feedback reporté des points 4/5).
- [x] **Tests :** aucun (visuel) → vérifier zéro erreur console + pas de jank (48 tuiles + tweens).

**Test humain :** c'est juicy et réactif ; un gros clear fait plaisir ; aucune saccade.

**Commit :** `feat(juice): animations + feedback`

---

## Point 7 — Sons (Soundza) ✅

**But :** SFX via le MCP Soundza.

- [x] `search_sounds` → « pop/clear », « slam/impact », « level up », « combo », « game over » → `download_sound` vers `public/audio/`. Retenu : Pop 3, Giant Sound 4, Retro Level-Up Chime, Blip 8, Lose 1 (MP3 via `listen_url` — les URL signées se corrompaient en transit).
- [x] Loader Phaser dans `game.ts` ; brancher sur : clear (pitch légèrement varié par tap), slam, level up, combo (pitch monte avec la chaîne), mort.
- [x] **Tests :** aucun → vérifier que le zip inclut bien `public/audio/`. ✓ `submission.zip` contient `audio/` (5 mp3, ~34 Ko).

**Test humain :** les sons tombent au bon moment, ne lassent pas, volume OK.

**Commit :** `feat(audio): soundza sfx`

---

## Point 8 — Art (Aseprite) ✅

**But :** remplacer les textures générées par du pixel art Aseprite.

- [x] `preflight` Aseprite MCP (live) → `sprite_info`.
- [x] Dessiner : tuiles (5 couleurs + dorée + pierre + mine), icônes de cartes, titre/logo — palette Steam Lords, style simple (pas de sprites complexes).
- [x] Export PNG vers `public/` ; câbler dans `board.ts` (`tileKey`/`buildTextures`).
- [ ] **Tests :** aucun.

**Test humain :** c'est jolie, cohérent, pas moche ; lisible sur mobile ; fidèle à la palette.

**Commit :** `feat(art): aseprite tiles + cards + title`

---

## Point 9 — Menu + Game over (polish) ✅

**But :** finaliser le flow.

- [x] `best.ts` : get/set du meilleur score (localStorage).
- [x] Menu : vrai titre + best score + « TAP TO START ».
- [x] Game over : score + best + « TAP TO RETRY ».
- [x] Hint « TAP GROUPS » sur la 1ʳᵉ vague (disparaît au premier clear).
- [ ] **Tests :** get/set du best score (vitest).

**Test humain :** flow complet menu → jeu → game over → retry ; best score persiste ; hint clair ; titre correct.

**Commit :** `feat(ui): menu + gameover + best score`

---

## Point 10 — Playtest + équilibrage ⬜

**But :** jouer pour de vrai, calibrer, rule les points de surveillance du plan.

- [ ] Plusieurs runs complets ; calibrer : taille plateau, taux spawn (pierre/mine/or), courbe XP, fenêtre combo, équilibrage des pouvoirs.
- [ ] **Pacing (discuté le 29/12) :** « temps morts » quand le plateau est vidé → envisager vague RUSH (slam immédiat + bonus BOARD CLEAR) et/ou départ plus dense (4→5 rangées). Décider avec les données de playtest. XP : courbe ralentie le 29/12 (20+10×L, au lieu de 8+6×L — level-ups trop vite, drafts empilés) ; revalider en playtest, ajuster si besoin.
- [ ] Lisibilité des couleurs : si rust/indigo se confondent → changer de couleur ou ajouter un symbole par couleur.
- [ ] Blocage « aucun coup » : si ça arrive → « shuffle » auto du plateau (fonction pure + test).
- [ ] Corriger tous les bugs trouvés.
- [ ] **Tests :** ajouter un test pour toute nouvelle logique (ex. shuffle).

**Test humain :** plusieurs runs feel fair, fun, difficulté qui monte ; aucun déséquilibre évident ; aucun blocage frustrant.

**Commit :** `tune: playtest balance`

---

## Point 11 — Soumission ⬜

**But :** tout livrer proprement avant la deadline (31 déc 15:00 UTC).

- [ ] Checklist §6 du plan ; `npm test` + `npm run build` + `npm run smoke` verts.
- [ ] Description en **anglais** + credits : police m6x11plus (Daniel Linssen), palette Steam Lords (Slynyrd), thanks soundza.com (optionnel).
- [ ] `npm run zip` → `submission.zip` (index.html à la racine).
- [ ] Upload sur la jam page + cocher « This file will be played in the browser ».
- [ ] Test en **navigation privée** (iframe itch) ; cocher les outils IA utilisés.
- [ ] **Gel du code : 31 déc 09:00 UTC** (6 h avant) → après = corrections uniquement.

**Test humain :** le jeu se lance en iframe itch en navigation privée ; tout marche.

**Commit :** `chore: submission`

---

**Rappel workflow :** un point à la fois → `npm test` vert → tu joues → tu valides → commit → point suivant.