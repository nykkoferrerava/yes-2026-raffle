// Copies the site into dist/, switches the online database on, and makes it installable. Usage: node server/build.mjs
import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto'; import { fileURLToPath } from 'node:url';
import qrcode from 'qrcode-generator';
const top = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const HEAD = `<meta name="yes-database" content="on">
<meta name="theme-color" content="#ffffff">
<link rel="manifest" href="app.webmanifest">
<link rel="icon" href="icon-192.png">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<script src="register.js" defer></script>
`;
const copyable = f => !/dev\.html$|\.DS_Store$/.test(f);

export async function build({ url = process.env.URL || '', out = path.join(top, 'dist') } = {}) {
  fs.cpSync(path.join(top, 'site'), out, { recursive: true, filter: copyable }); fs.cpSync(path.join(top, 'server/public'), out, { recursive: true, filter: copyable });
  const page = fs.readFileSync(path.join(top, 'site/index.html'), 'utf8'), at = '<meta name="description"';
  if (!page.includes(at)) throw new Error('index.html has changed: the database mark has nowhere to go');
  fs.writeFileSync(path.join(out, 'index.html'), page.replace(at, HEAD + at).replace(/<meta name="claude:search"[^>]*>\n/, ''));
  const qr = path.join(out, 'qr.svg'); fs.rmSync(qr, { force: true }); // a code to scan, only when the address is known
  if (url) { const q = qrcode(0, 'M'); q.addData(url); q.make(); fs.writeFileSync(qr, q.createSvgTag({ cellSize: 8, margin: 32 })); }
  saved(out);
  return out;
}

// Fills the list of files to keep for no internet. The version comes from what is in them, so any change renames the copy.
function saved(out) {
  const files = fs.readdirSync(out, { recursive: true }).map(f => f.split(path.sep).join('/')).filter(f => f !== 'sw.js' && copyable(f) && fs.statSync(path.join(out, f)).isFile()).sort();
  const template = fs.readFileSync(path.join(top, 'server/public/sw.js'), 'utf8'), hash = createHash('sha256').update(template);
  for (const f of files) hash.update(f).update(fs.readFileSync(path.join(out, f)));
  fs.writeFileSync(path.join(out, 'sw.js'), template.replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(['./', ...files.map(encodeURI)])));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) { fs.rmSync(path.join(top, 'dist'), { recursive: true, force: true }); console.log(await build()); }
