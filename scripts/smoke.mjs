// Smoke test runtime : charge le build servi comme sur itch (subpath), vérifie
// que le jeu démarre sans erreur et que le canvas est bien 720x1280.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import puppeteer from 'puppeteer-core';

const DIST = join(process.cwd(), 'dist');
const PORT = 8903;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.ttf': 'font/ttf', '.png': 'image/png' };

const server = http.createServer(async (req, res) => {
  // Sert sous /game/ pour simuler l'iframe itch.io (subpath).
  const rel = req.url.replace(/^\/game\/?/, '') || 'index.html';
  try {
    const buf = await readFile(join(DIST, rel));
    res.writeHead(200, { 'Content-Type': MIME[extname(rel)] || 'application/octet-stream' });
    res.end(buf);
  } catch {
    if (!rel.includes('favicon')) console.log('  [404]', req.url);
    res.writeHead(404); res.end('nf');
  }
});
await new Promise((r) => server.listen(PORT, r));

const browser = await puppeteer.launch({
  executablePath: '/home/morgan/.nix-profile/bin/chromium',
  headless: 'new',
  args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader'],
});
const page = await browser.newPage();
await page.setViewport({ width: 400, height: 800, isMobile: true, hasTouch: true });

const errors = [];
const isFavicon = (u) => u.includes('favicon');
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));
page.on('response', (r) => {
  if (r.status() >= 400 && !isFavicon(r.url())) errors.push('HTTP ' + r.status() + ': ' + r.url());
});

await page.goto(`http://localhost:${PORT}/game/`, { waitUntil: 'networkidle0' });
await page.waitForSelector('canvas', { timeout: 5000 });
await new Promise((r) => setTimeout(r, 800)); // laisse le boot + 1er render

const canvas = await page.$eval('canvas', (c) => ({ w: c.width, h: c.height, cssW: c.clientWidth, cssH: c.clientHeight }));
console.log('canvas attributs:', canvas.w + 'x' + canvas.h, '| css:', canvas.cssW + 'x' + canvas.cssH);
console.log('resolution interne 720x1280 ?', canvas.w === 720 && canvas.h === 1280 ? 'OUI' : 'NON');

// Test interaction : tap → transition menu vers jeu, vérifie qu'aucune erreur n'apparaît.
await page.tap('canvas');
await new Promise((r) => setTimeout(r, 600));
const errorsAfterTap = errors.length;

// Regression desync (bug « tuile bleue = pierre ») : apres chaque clear/slam stabilise,
// chaque image doit correspondre a la grille (compte + texture + position).
await new Promise((r) => setTimeout(r, 400));
const syncIssues = [];
let clears = 0;
for (let i = 0; i < 6; i++) {
  const did = await page.evaluate(() => Boolean(window.__scene && window.__scene.tapRandomGroup()));
  if (did) clears++;
  await new Promise((r) => setTimeout(r, 450)); // stabilise : fondu 140 ms + chute 200 ms + marge
  const issues = await page.evaluate(() => (window.__scene ? window.__scene.checkSync() : ['scene absente']));
  if (issues.length) syncIssues.push('clear ' + i + ': ' + issues.join(', '));
}
// Si un level-up a ouvert un draft en cours de boucle : simuler le choix du joueur pour le fermer.
// Sinon le timer de vague reste gelé (draftOpen) et la vague ci-dessous ne slaamerait jamais — régression creuse.
await page.evaluate(() => {
  const s = window.__scene;
  if (s && s.draftOpen) { s.pendingLevels = 1; s.pickUpgrade('combo'); }
});
await new Promise((r) => setTimeout(r, 300)); // déverrouillage de pickUpgrade (100 ms)
// (L'ancienne vague forcée ici tuait le run — départ 7 rangées + RUSH : stack ~7 + 2 lignes = overflow.
//  La sync après slam est couverte par le test « vague fatale » terminal, en fin de script.)

// Le RUSH (pile basse) peut enchaîner les slams : attendre un plateau stable avant le test hover.
for (let i = 0; i < 15; i++) {
  const busy = await page.evaluate(() => {
    const s = window.__scene;
    if (s && s.draftOpen) { s.pendingLevels = 1; s.pickUpgrade('combo'); }
    return Boolean(s && (s.slamming || s.rushPending || s.locked));
  });
  if (!busy) break;
  await new Promise((r) => setTimeout(r, 200));
}

// Regression hover (desktop) : le tir à blanc de resolveTap doit surligner ≥ 3 tuiles sur une cellule valide.
const hoverN = await page.evaluate(() => {
  const s = window.__scene;
  let best = 0;
  for (const t of s.tiles) {
    s.onHover({ worldX: t.x, worldY: t.y });
    if (s.hoverN > best) best = s.hoverN;
    if (best >= 3) break;
  }
  return best;
});
if (hoverN < 3) syncIssues.push('hover preview: aucune surbrillance (' + hoverN + ')');

// Le survol ne doit JAMAIS toucher à la grille (tir à blanc sur clone) — sinon désync ici.
const postHoverSync = await page.evaluate(() => (window.__scene ? window.__scene.checkSync() : ['scene absente']));
if (postHoverSync.length) syncIssues.push('apres hover: ' + postHoverSync.join(', '));

// Regression : upgrades tous maxés -> un level-up ne doit pas laisser l'overlay "LEVEL UP !" à l'écran
await page.evaluate(() => {
  const s = window.__scene;
  for (const k of Object.keys(s.owned)) s.owned[k] = 99;
  s.pendingLevels = 1;
  s.openDraft();
});
await new Promise((r) => setTimeout(r, 200));
const stuckOverlay = await page.evaluate(() => {
  const s = window.__scene;
  return s.draftOpen || s.children.list.some((o) => o.text === 'LEVEL UP !');
});
if (stuckOverlay) syncIssues.push('overlay level-up bloque (upgrades maxes)');

// Regression tactile press-drag-release : appui → preview (aucun clear), drag → la preview suit,
// relâchement → clear. Plateau rempli d'abord (pile 8) : le RUSH ne peut pas tirer pendant le test.
await page.evaluate(() => {
  const s = window.__scene;
  s.waveTime = 60000; // pas de vague naturelle pendant la séquence
  for (let y = 0; y < s.grid.length; y++) {
    for (let x = 0; x < s.grid[y].length; x++) {
      if (!s.grid[y][x]) {
        const cell = { color: Math.floor(y / 2) % 5, kind: 'tile', gold: false };
        s.grid[y][x] = cell;
        s.spawnTile(x, y, cell);
      }
    }
  }
});
await new Promise((r) => setTimeout(r, 100));
const rect = await page.$eval('canvas', (el) => {
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
});
// Géométrie figée v1 : cellPos(x,y) interne = (110+100x, 370+100y) sur 720×1280 → CSS via le rect du canvas.
const toCss = (ix, iy) => ({ x: rect.x + (ix * rect.w) / 720, y: rect.y + (iy * rect.h) / 1280 });
const center = (gx, gy) => toCss(110 + gx * 100, 370 + gy * 100);
const touch = await page.evaluate(() => {
  const s = window.__scene;
  const c = s.firstGroupCell();
  return c ? { c, tiles: s.tiles.length, score: s.score } : null;
});
if (!touch) {
  syncIssues.push('tactile: aucun groupe >=3 trouve (test invalide)');
} else {
  const p0 = center(touch.c.x, touch.c.y);
  await page.touchscreen.touchStart(p0.x, p0.y);
  await new Promise((r) => setTimeout(r, 120));
  const pressed = await page.evaluate(() => {
    const s = window.__scene;
    return { hoverN: s.hoverN, tiles: s.tiles.length, score: s.score, pressing: s.touchPressId !== null };
  });
  if (!pressed.pressing || pressed.hoverN < 3) syncIssues.push('tactile: appui sans preview (' + pressed.hoverN + ')');
  if (pressed.tiles !== touch.tiles || pressed.score !== touch.score) syncIssues.push("tactile: l'appui a clear avant le relachement");
  // Drag vers une autre cellule → la preview suit (hoverKey = cellule visée).
  const dragKey = touch.c.y * 6 + ((touch.c.x + 2) % 6);
  const p1 = center((touch.c.x + 2) % 6, touch.c.y);
  await page.touchscreen.touchMove(p1.x, p1.y);
  await new Promise((r) => setTimeout(r, 120));
  const dragged = await page.evaluate(() => window.__scene.hoverKey);
  if (dragged !== dragKey) syncIssues.push('tactile: la preview ne suit pas le drag (' + dragged + ' != ' + dragKey + ')');
  // Retour sur le groupe + relâchement → clear.
  await page.touchscreen.touchMove(p0.x, p0.y);
  await new Promise((r) => setTimeout(r, 60));
  await page.touchscreen.touchEnd();
  await new Promise((r) => setTimeout(r, 450));
  const released = await page.evaluate(() => {
    const s = window.__scene;
    return { tiles: s.tiles.length, score: s.score, pressing: s.touchPressId !== null };
  });
  if (released.pressing) syncIssues.push('tactile: press non liberee apres relachement');
  if (released.tiles >= touch.tiles && released.score <= touch.score) syncIssues.push("tactile: le relachement n'a pas clear");
  const touchSync = await page.evaluate(() => (window.__scene ? window.__scene.checkSync() : ['scene absente']));
  if (touchSync.length) syncIssues.push('tactile: ' + touchSync.join(', '));
  // Un level-up peut s'ouvrir pendant le clear : fermer le draft avant le test terminal.
  for (let i = 0; i < 3; i++) {
    const open = await page.evaluate(() => {
      const s = window.__scene;
      if (s.draftOpen) { s.pendingLevels = 1; s.pickUpgrade('combo'); }
      return s.draftOpen;
    });
    if (!open) break;
    await new Promise((r) => setTimeout(r, 300));
  }
}

// Regression « vague fatale » (crash dropVisual sur tuiles hors plateau) + sync slam :
// plateau rempli → forceWave → overflow → die(). Un tap pendant le slam ne doit pas crasher,
// et image≡grille doit tenir après le slam. Test TERMINAL : le run meurt, scène → game over.
const errBeforeDeath = errors.length;
const slammed = await page.evaluate(async () => {
  const s = window.__scene;
  for (let y = 0; y < s.grid.length; y++) {
    for (let x = 0; x < s.grid[y].length; x++) {
      if (!s.grid[y][x]) {
        const cell = { color: Math.floor(y / 2) % 5, kind: 'tile', gold: false };
        s.grid[y][x] = cell;
        s.spawnTile(x, y, cell);
      }
    }
  }
  s.forceWave();
  await new Promise((r) => setTimeout(r, 80)); // le slam part à la frame suivante
  return s.slamming;
});
if (!slammed) syncIssues.push('mort: slam pas démarré (test invalide)');
await page.evaluate(() => { window.__scene.tapRandomGroup(); }); // tap dans la fenêtre de mort
await new Promise((r) => setTimeout(r, 500)); // die() ~326 ms ; fadeTo gameOver ~776 ms : la scène vit encore pour checkSync
const deathSync = await page.evaluate(() => (window.__scene ? window.__scene.checkSync() : ['scene absente']));
if (deathSync.length) syncIssues.push('vague fatale: ' + deathSync.join(', '));
const died = await page.evaluate(() => Boolean(window.__scene && window.__scene.dead));
if (!died) syncIssues.push("mort: le run n'est pas mort (test invalide)");
if (errors.length > errBeforeDeath) syncIssues.push('mort: crash pendant la fenêtre de mort');
await new Promise((r) => setTimeout(r, 400)); // laisse la transition gameOver se faire

await page.screenshot({ path: 'smoke.png' });
await browser.close();
server.close();

console.log('erreurs runtime:', errors.length ? '\n  ' + errors.join('\n  ') : 'aucune');
console.log('erreurs apres tap:', errorsAfterTap ? 'OUI (' + errorsAfterTap + ')' : 'non');
console.log('clears simules:', clears + '/6');
console.log('desync (image = grille):', syncIssues.length ? 'PROBLEMES: ' + syncIssues.join(' | ') : 'OK');
const ok = canvas.w === 720 && canvas.h === 1280 && errors.length === 0 && syncIssues.length === 0;
console.log(ok ? 'RESULTAT: OK' : 'RESULTAT: ECHEC');
process.exit(ok ? 0 : 1);