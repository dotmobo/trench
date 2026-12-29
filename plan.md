# Plan — Slapjam #4 (29–31 déc 2026)

## 1. Contrantes (fixées par la jam)

- Fenêtre : 48h, thème révélé au démarrage (15:00 UTC le 29/12).
- Format : portrait mobile **720×1280**, contrôles tactiles.
- Livrable : jeu HTML5 jouable **dans le navigateur itch.io**, upload en .zip avec `index.html` à la racine, option « played in the browser » cochée.
- Outils IA : obligatoires / bienvenus (solo, équipe ou agent autonome).
- Code et art génériques réutilisables OK si on en possède les droits ; **le jeu doit être construit pendant les 48h**.
- **Aucune mise à jour après la deadline** — pas même un fix de bug bloquant.
- Soumissions multiples autorisées (chaque entrée jugée séparément).
- Description du jeu : anglais recommandée.
- Deadline de soumission : 31/12 15:00 UTC. Résultats : après le period de jugement (7 jours), ~07/01.

## 2. Stack technique ✅ validée

- **Moteur : Phaser 4** (v4.3.0, types TS inclus). API vérifiée compatible avec ce qu'on utilize : `Scene`, `Text`, `add.particles(x,y,tex,config)`, tweens, arcade physics, `this.sound` — tous présents en v4.
  - Justification : c'est déjà du web — pas d'étape d'export fragile, bundle ~1 Mo, tactile intégré, boucle de dev instantanée, pilotage direct par IA.
  - Alternative écartée : Godot 4 (export HTML5 lourd et capricieux = pire risque à J-1).
  - **Fallback 3D : World3D** (nouveau en 4.3 « Arrakis », déc. 2026) — objet jeu qui dessine un monde 3D rétro (FPS donjon, racer low-poly, backdrop) sans loader de modèles ni physique 3D. Préféré à Three.js : même moteur, pas de deps. Docs : phaser.io/oss/docs + 305 tutos avec exemples runnables.
  - Bonus 4.3 : formes SDF, dégradés (utiles pour UI/arts procéduraux).
- **Langage : TypeScript** (choisi par l'utilisateur).
- **Build : Vite** (`base: './'` pour les sous-chemins itch.io).
- **Assets : pixel art dessiné via Aseprite** (outil MCP dispo), export spritesheets PNG. Pas d'asset store externe.
- **Audio : Soundza** (soundza.com) — bibliothèque +20 000 sons non-AI, royalty-free, usage commercial. **MCP configuré** (serveur global OpenCode, 20 outils : `search_sounds`, `download_sound`, `generate_sound`, `generate_music`, `process_sound`, `mix_sounds`…). Clé dans `~/.config/soundza/api-key` (hors repo, chmod 600), référencée par `{file:...}` — jamais en clair dans la config ni le repo. Workflow : `search_sounds` → `download_sound` → `public/audio/` → loader Phaser → `this.sound.play()`. Musique/ambience : `generate_music` (loop seamless) ou OGG via `/v1/process` convert. **Credit optionnel apprécié** : un lien/thanks soundza.com dans la description itch.
- **Palette : Steam Lords** (Slynyrd, Lospec, 16 couleurs) — validée « pour le moment ». Fichiers `.ase`/`.hex` dans `public/palettes/` (import Aseprite direct). Constantes nommées dans `src/palette.ts` (noms par teinte + rôles UI `BG`/`OUTLINE`/`TEXT`/`TEXT_DIM`). Helper `css(n)` pour les couleurs de texte Phaser (attend une string). Apollo (46c, subsets) en alternative si le thème appelle autre chose.
- **Police : m6x11plus** (Daniel Linssen, la font de Balatro, OFL/libre avec attribution) — validée. Fichier dans `public/fonts/`, chargée via `@font-face` + `document.fonts.load()` avant le premier rendu (`src/font.ts`). Corps 16/32/48 px (multiples de 11 recommandés par l'auteur). Credits à mettre dans la description itch.
- **Pas de backend** : 100% client. Persistance : **`localStorage`** (validé) — high-score et prefs si utile ; logique de lecture/écriture dans `logic.ts` (testable), scenes = orchestration. Pas de SQLite/IndexedDB (surdimensionné pour une jam).
- **Tests** : logique pure dans `src/logic.ts` testée avec **vitest** (`npm test`, 3 tests au point de départ) ; l'utilisateur est playtester sur dev server local à chaque étape clé ; test final navigation privée sur itch.io avant soumission.

### Notes API vérifiées (Phaser 4.3.0, lu dans les types locaux)

- **Particles (API 3.60+)** : `this.add.particles(x, y, texture, config)` retourne directement l'émetteur. Config : `speed`, `lifespan`, `quantity`, `scale`, `alpha`, etc.
- **Text** : rendu canvas → la police custom doit être chargée dans le DOM **avant** le `create()`. Pattern : `@font-face` avec le fichier dans `public/` (Vite le copie tel quel) + `await document.fonts.load('16px "Press Start 2P"')` dans un preload async, puis `fontFamily: '"Press Start 2P"'` dans le style.
- **Input** : `this.input.on('pointerdown', cb)` couvre tactile + souris d'un coup ; `pointer.x/y` en coordonnées jeu (720×1280 gérées par Scale.FIT).
- **Tween** : `this.tweens.add({ targets, props..., duration, ease, yoyo, repeat })`.
- **SFX via Soundza** : sounds téléchargés en WAV (level-matched) dans `public/audio/`, chargés via `this.load.audio(key, url)` puis `this.sound.play(key)`. Pour la musique/ambience, préférer OGG (via `/v1/process` convert) — plus léger que WAV. L'audio ne démarre qu'après un premier `pointerdown` (policy navigateur) — déjà géré par le flow tap-to-start.
- **Physics** : arcade dispo si besoin (`matter`/`impact` en option, non prévus).

### Bonnes pratiques de code (adaptées du skill python-best-practices)

- **KISS/YAGNI** : pas d'option ni d'abstraction spéculative ; attendre la 3e occurrence avant de factoriser (DRY).
- **Logique pure hors framework** : toute règle de jeu va dans `src/logic.ts`, sans import Phaser — testable à vitest, zéro I/O. Les scènes Phaser ne font que de l'orchestration/render.
- **Modules plats, groupés par feature** : un fichier = une raison de changer. Pas d'arborescence entités/repositories pour une jam.
- **Style fonctionnel quand ça se lit** : fonctions pures, immuabilité (objets `readonly`, pas de mutation globale) ; impératif si plus clair.
- **Types** : `strict` activé ; annoter les signatures exportées ; pas de `any` sauf pont legacy justifié. Docstring courte (TSDoc) sur les fonctions exportées de `logic.ts`, jamais de re-dire le type ou le nom.
- **Erreurs** : catch spécifique, jamais d'empty catch silencieux ; relogger avec contexte (`throw new Error('..., cause: ' + e)`). EAFP ok.
- **Données externes** (sauvegarde `localStorage`, inputs) : valider/normaliser à la frontière avant d'entrer dans la logique.
- **Tests** : comportement via l'interface publique, inclure les cas d'erreur ; bug fix = test de reproduction d'abord ; pas de tests creux pour le coverage.
- **Avant de finir une étape** : `npm test` + `npm run build` (tsc strict) verts, puis commit.

## 3. Jugement (à garder en tête pour les choices)

- Places 1-5 ($150/100/60/40/25) selon le **rank Overall itch.io** → le vote du public compte : jouable immédiatement, obvious dès la première seconde, tutorial minimal.
- Prix « Best use of the theme » ($125) : **Theme Following score** → le thème doit être évident et central, pas décoratif.
- Sponsors : Meshy (3D) offre Premium aux 3 premiers ; Nimble Fox / FinalForge / Quadcode ont des prix propres → cocher les outils IA Used dans la soumission.

## 4. Concept de jeu — « Trench » (roguelite de tuiles)

**Thème : « 10 Seconds »** — un round/une vie/un niveau dure 10 s, ou quelque chose d'important arrive toutes les 10 s. « Race the clock, loop it, stretch it or break it. » Jugement : Theme Following + Fun + Visual Appeal à poids égaux.

**Cœur gameplay :**
- Grille portrait (~6×8 tuiles, calibré en playtest) de tuiles colorées (palette Steam Lords).
- **Tap** un groupe de tuiles de même couleur adjacentes (2+) → il explose, celles au-dessus tombent (gravité).
- **Toutes les 10 s** : une vague slampe en bas (gros compte à rebours 10→0). Débordement en haut → mort → fin du run.
- **RUSH (Accélérateur)** : Une ligne rouge indique la zone de survie. Si le sommet de la pile descend sous cette ligne, la vague est déclenchée immédiatement pour maintenir le rythme.
- Score = survie + gros clears + combos.

**Tuiles spéciales (dès le départ) :**
- **Pierre** : ne match pas ; se craèle et disparaît quand un clear a lieu juste à côté (obstacle souple, + score).
- **Mine** : ne match pas ; **se déclenche quand un clear a lieu juste à côté** → explose en 3×3, retire des tuiles → peut déclencher d'autres mines → **réactions en chaîne** dès la vague 1. *(Fix : la mine est interactive sans upgrade, pas un obstacle mort injouable au départ.)*

**Couche roguelite (XP / niveaux) :**
- Clear des tuiles → **XP** (groupe plus gros = plus d'XP).
- Barre d'XP → **level up** → pause (timer gelé) → choix **1 pouvoir sur 3** → reprise avec mini-grace.
- Courbe XP : niveaux rapides au début (dopamine), plus lents ensuite.
- Upgrades **se cumulent** → builds + synergies (façon Isaac).

**Pouvoirs (10 — liste définitive, ajustable au playtest) :**
1. **Stretch** — +2 s par vague (empilable ×3) → le pouvoir « thème » (étire littéralement les 10 s).
2. **Bomb** — tes clears explosent en 3×3 autour du tap (empilable → 5×5).
3. **Paint** — les tuiles cleared peignent leurs voisines de leur couleur (empilable → + diagonales).
4. **Combo** — fenêtre de combo +1,5 s (empilable ×3).
5. **Study** — +50 % XP (empilable ×3).
6. **Treasure** — +50 % score (empilable ×3).
7. **Cross** — le tap vide aussi sa ligne et sa colonne (max 1).
8. **Shield** — survit à un débordement (empilable ×3).
9. **Gold** — 10 % des tuiles sont dorées : + score + XP (empilable ×2).
10. **Dynamite** — les pierres explosent en étant retirées (empilable ×2).

*(Retirés du brouillon : Joker / Gravité / Slow-mo / Clear large / Vague bonus — trop complexes ou redondants. Ajoutés : Shield / Gold / Dynamite / Treasure.)*

**Solutions aux 4 soucis de design :**
1. **Cœur skill + juice** : système de **combo** (enchaîner des clears < ~3 s = multiplicateur ×2, ×3…) ; **pierres + mines** dès le départ (voir Tuiles spéciales) ; juice lourd (particules, shake sur gros clear + slam, combo counter, score popups). Décision réelle : vider un petit groupe sûr vs construire un gros.
2. **Pause level-up** : **pause + timer gelé** (équitable, on ne meurt pas en choisissant), sélection rapide 3 cartes, **grace ~1 s** à la reprise.
3. **Rythme 10 s** : reframé en **burst d'action rapide** (la profondeur vient des upgrades, pas de la réflexion dans la vague) ; plateau petit + clears snappy (~250 ms) ; calibré en playtest.
4. **Scope upgrades** : **10-12 solides** d'abord, bien équilibrés ; n'en ajouter que si on finit en avance.

**Art :** tuiles colorées pixel art simples (Aseprite) + icônes de cartes + juice. Palette Steam Lords, police m6x11plus. **Pas** de sprites complexes.
**Audio :** Soundza (pop clear, slam rangée, level-up, combo).
**Boucle :** menu → jeu → mort → score → retry immédiat. **Run pur + score**, pas de méta-progression pour l'instant (gardée pour plus tard).

**Texte & titre :** texte en jeu en **anglais** (jam internationale, public itch.io ; menu déjà EN). Titre : « Trench » (décidé après playtest — « 10 » retirem du titre pour se démarquer des concurrents du jam).

**Points de surveillance (playtest, non bloquants) :**
1. **Lisibilité des couleurs** — Steam Lords est sombre/terreuse ; rust vs indigo (2 tuiles foncées) peut se confondre + risque daltonien. → Si trop proche au playtest : changer de couleur de palette ou ajouter un petit symbole par couleur.
2. **Blocage « aucun coup »** — règle passée à « groupe 3+ » au point 10 ; shuffle auto du plateau implémenté (`shuffleGrid` + `hasMoves`, testés) → plus de blocage.
3. **Rythme des premiers niveaux** — la courbe XP pourrait empiler 2-3 level-ups dans les 20 premières s → trop de pauses. → Étaler les premiers niveaux + hint « TAP GROUPS » sur la 1ʳᵉ vague (obvious dès la seconde = critère de jugement).

## 5. Découpage du temps (48h)

- ✅ **Fait :** scaffold, stack (Phaser 4.3 + TS + Vite), smoke, zip, thème, concept, plan.
- **Étape 1 (~4-5 h) :** cœur jouable — logique pure (grille, clear, gravité, vague 10 s, mort) + vitest + rendu simple. *(TODO points 1-2)*
- **Étape 2 (~4 h) :** roguelite — XP/niveaux, draft 1-sur-3, 10 pouvoirs, combos. *(TODO points 3-5)*
- **Étape 3 (~3 h) :** juice + sons — animations, shake, popups, SFX Soundza, menu/game over. *(TODO points 6-7, 9)*
- **Étape 4 (~3 h) :** art Aseprite — tuiles, cartes, titre. *(TODO point 8)*
- **Étape 5 (~3-4 h) :** playtest + équilibrage. *(TODO point 10)*
- **Final (~3 h) :** checklist §6, description anglaise, zip, upload itch, test privé. *(TODO point 11)*
- **Gel du code : 6 h avant la deadline** (31 déc 09:00 UTC) → plus que des corrections.

## 6. Checklist avant soumission (gate final — rien ne peut être fixée après)

- [ ] `npm test` vert (logique pure)
- [ ] `npm run build` vert (tsc strict)
- [ ] `npm run smoke` vert (le jeu démarre, canvas 720×1280, zéro erreur JS)
- [ ] Playtest réel : flow menu → jeu → game over → retry, tactile OK
- [ ] Testé en portrait mobile (DevTools device / vrai téléphone) : letterbox propre, HUD lisible
- [ ] Thème du jeu **évident et central** (prix « Best use of theme »)
- [ ] `npm run zip` → `submission.zip` avec `index.html` à la racine
- [ ] Upload sur la jam page + cocher **« This file will be played in the browser »**
- [ ] Ouvrir la page du jeu en **navigation privée** → le jeu se lance
- [ ] Cocher les **outils IA** utilisés dans la checklist de soumission (Meshy/Nimble Fox/Quadcode si pertinents)
- [ ] Description du jeu en **anglais**, avec credits : police m6x11plus (Daniel Linssen), palette Steam Lords (Slynyrd), et un lien/thanks **soundza.com** (credit apprécié, optionnel)
- [ ] Soumettre **avant** le 31/12 15:00 UTC (marge : viser 12h avant)