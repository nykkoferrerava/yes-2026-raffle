// Draws the app icons with the site's own font: slanted bars in the six stage colours and a white YES.
// Usage: node server/icons.mjs (needs Playwright and Chrome, like the browser tests; the PNGs are kept in server/public)
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const top = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');
const font = fs.readFileSync(path.join(top, 'site/fonts/sofiaxc-latin.woff2')).toString('base64');
const COLOURS = ['#1f5cff', '#ff8a14', '#e0207c', '#14b4ee', '#7a35ea', '#ffc928'];

// The bars run over the whole square. width is how wide YES is: narrower on the maskable one, whose edges get cut off.
const draw = async ([size, width, colours]) => {
  await document.fonts.load('900 100px X');
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'), lean = size * 0.3, w = size / colours.length;
  colours.forEach((col, i) => { // equal across the middle; the first and last also fill the corners
    const a = i ? i * w : -size, z = i === colours.length - 1 ? 2 * size : (i + 1) * w + 1;
    g.fillStyle = col; g.beginPath(); g.moveTo(a + lean / 2, 0); g.lineTo(z + lean / 2, 0); g.lineTo(z - lean / 2, size); g.lineTo(a - lean / 2, size); g.fill();
  });
  g.font = '900 100px X'; const m = g.measureText('YES'), px = 100 * size * width / m.width;
  g.font = `900 ${px}px X`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  const h = g.measureText('YES').actualBoundingBoxAscent, y = (size + h) / 2;
  g.lineJoin = 'round'; g.lineWidth = px * 0.07; g.strokeStyle = 'rgba(4,6,11,.85)'; g.strokeText('YES', size / 2, y); // a dark edge, so the white reads on yellow
  g.fillStyle = '#fff'; g.fillText('YES', size / 2, y);
  return c.toDataURL('image/png').split(',')[1];
};

const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio'] });
const p = await b.newPage(); await p.setContent(`<style>@font-face{font-family:X;src:url(data:font/woff2;base64,${font});font-weight:1 1000}</style>`);
for (const [name, size, width] of [['icon-192', 192, 0.82], ['icon-512', 512, 0.82], ['icon-maskable-512', 512, 0.64], ['apple-touch-icon', 180, 0.8]])
  fs.writeFileSync(path.join(top, 'server/public', name + '.png'), Buffer.from(await p.evaluate(draw, [size, width, COLOURS]), 'base64'));
await b.close();
