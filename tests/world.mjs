// Runs the real game.js in Node. Each window() is a copy of the core files in its own folder, so it has its own
// memory and tab id, the way a second browser window does. sound.js is replaced with one that only notes what it was asked.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { pathToFileURL, fileURLToPath } from 'node:url';
const js = path.join(path.dirname(fileURLToPath(import.meta.url)), '../site/js');
export const KEY = 'yes2026:v2';
export const saved = new Map(), session = new Map();
export const env = { noStorage: false, deaf: false, full: false }; // noStorage: keep everything in memory (fast). deaf: windows don't hear each other
globalThis.localStorage = { getItem: k => { if (env.noStorage) throw new Error('blocked'); return saved.get(k) ?? null; }, setItem: (k, v) => { if (env.full) throw new Error('full'); saved.set(k, String(v)); }, removeItem: k => saved.delete(k) };
globalThis.sessionStorage = { getItem: k => session.get(k) ?? null, setItem: (k, v) => session.set(k, String(v)), removeItem: k => session.delete(k) };
globalThis.addEventListener = () => {};
const channels = new Set();
globalThis.BroadcastChannel = class {
  constructor(name) { this.name = name; this.fs = []; channels.add(this); }
  addEventListener(_, f) { this.fs.push(f); }
  postMessage(data) { if (!env.deaf) for (const c of [...channels]) if (c !== this && c.name === this.name) c.fs.forEach(f => f({ data: structuredClone(data) })); }
};
export const heard = [];
const stub = `const h = (...a) => globalThis.__heard.push(a);
export const wake = () => {}, hush = () => h('hush'), spin = ms => h('spin', ms), chime = () => h('chime'), count = n => h('count', n), applause = () => h('applause');
export const say = t => { h('say', t); return Promise.resolve(); };`;
globalThis.__heard = heard;
const dirs = []; process.on('exit', () => dirs.forEach(d => fs.rmSync(d, { recursive: true, force: true })));
export async function window_() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'yes-')); dirs.push(d);
  for (const f of ['rules', 'spin', 'base', 'local', 'store', 'game', 'sample']) fs.copyFileSync(path.join(js, f + '.js'), path.join(d, f + '.js'));
  fs.writeFileSync(path.join(d, 'sound.js'), stub); fs.writeFileSync(path.join(d, 'package.json'), '{"type":"module"}');
  const before = new Set(channels), load = f => import(pathToFileURL(path.join(d, f + '.js')).href);
  const [R, store, game] = [await load('rules'), await load('store'), await load('game')], mine = [...channels].filter(c => !before.has(c));
  return { R, store, game, S: () => store.get(), close: () => mine.forEach(c => channels.delete(c)) };
}
export const flush = () => new Promise(r => setImmediate(r)); // lets awaited steps inside the game carry on
let k = 0;
export const names = sizes => Object.entries(sizes).flatMap(([purok, n]) => Array.from({ length: n }, () => ({ id: 'n' + ++k, name: `Name ${k}`, purok, group: ['BUK', 'KAD', 'BIN', 'PNK'][k % 4] })));
