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

await page.screenshot({ path: 'smoke.png' });
await browser.close();
server.close();

console.log('erreurs runtime:', errors.length ? '\n  ' + errors.join('\n  ') : 'aucune');
console.log('erreurs apres tap:', errorsAfterTap ? 'OUI (' + errorsAfterTap + ')' : 'non');
const ok = canvas.w === 720 && canvas.h === 1280 && errors.length === 0;
console.log(ok ? 'RESULTAT: OK' : 'RESULTAT: ECHEC');
process.exit(ok ? 0 : 1);