// Captures d'écran pour la page itch : menu, jeu, slam, draft, game over.
// Usage : npm run build && npm run shots  (écrit des PNG 720x1280 dans shots/)
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
import puppeteer from 'puppeteer-core';

const DIST = join(process.cwd(), 'dist');
const OUT = join(process.cwd(), 'shots');
const PORT = 8904;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.ttf': 'font/ttf', '.png': 'image/png', '.mp3': 'audio/mpeg' };

const server = http.createServer(async (req, res) => {
  const rel = req.url.replace(/^\/game\/?/, '') || 'index.html';
  try {
    const buf = await readFile(join(DIST, rel));
    res.writeHead(200, { 'Content-Type': MIME[extname(rel)] || 'application/octet-stream' });
    res.end(buf);
  } catch {
    res.writeHead(404); res.end('nf');
  }
});
await new Promise((r) => server.listen(PORT, r));
await mkdir(OUT, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: '/home/morgan/.nix-profile/bin/chromium',
  headless: 'new',
  args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage();
await page.setViewport({ width: 720, height: 1280, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (name) => {
  const canvas = await page.$('canvas');
  await canvas.screenshot({ path: join(OUT, name) });
  console.log('  ->', name);
};
const clears = async (n) => {
  for (let i = 0; i < n; i++) {
    await page.evaluate(() => window.__scene && window.__scene.tapRandomGroup());
    await wait(450);
    // un level-up peut ouvrir la draft en pleine série : on prend une carte sans effet plateau (combo)
    await page.evaluate(() => { const s = window.__scene; if (s && s.draftOpen) s.pickUpgrade('combo'); });
    await wait(250);
  }
};

await page.goto(`http://localhost:${PORT}/game/`, { waitUntil: 'networkidle0' });
await page.waitForSelector('canvas', { timeout: 5000 });
await wait(1200); // boot + police + premier render

await shot('01-menu.png');

await page.tap('canvas'); // menu -> jeu
await wait(1000);
await shot('02-jeu-debut.png');

await clears(3); // score/XP/combo visibles, plateau encore dense
await shot('03-jeu-play.png');

await page.evaluate(() => window.__scene && window.__scene.forceWave()); // vague forcée
await wait(900); // slam terminé : la ligne rouge est apparue, la pile est au-dessus
await shot('04-slam.png');
await wait(300);

await page.evaluate(() => { const s = window.__scene; s.pendingLevels = 1; s.openDraft(); });
await wait(500);
await shot('05-draft.png');

// Game over : nouvelle partie, quelques clears, puis meurt
await page.reload({ waitUntil: 'networkidle0' });
await page.waitForSelector('canvas', { timeout: 5000 });
await wait(800);
await page.tap('canvas');
await wait(1000);
await clears(3);
await page.evaluate(() => window.__scene && window.__scene.die());
await wait(2500); // fondu + scène gameover
await shot('06-gameover.png');

await browser.close();
server.close();
console.log('captures dans shots/');
