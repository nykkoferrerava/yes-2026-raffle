// A whole event, the way the team would run it: one Admin laptop, a second one, Encoders on their own Android phones,
// the real server rules with the database in memory and slowed by a random wait. Truth is read from the database.
// node tests/browser/event.mjs before|doors|raffle|real  (raffle also covers the spins, seen from a phone, and "after";
// real is a short raffle with no speeding up: the order of the winners list, and full screen left and entered again)
// Not part of all.sh: each part takes a minute or more.
import { addNames } from '../names.mjs';
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
import { start, OWNER } from '../../server/local.mjs';
const req = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url);
const { chromium, devices } = req('playwright');
const here = path.dirname(fileURLToPath(import.meta.url)), out = path.join(here, 'out/event/'); fs.mkdirSync(out, { recursive: true });
const part = process.argv[2] || 'before';
const T0 = Date.now(), log = (...x) => console.log(`[${((Date.now() - T0) / 1000).toFixed(0)}s]`, ...x);

let n = 0, bad = 0;
const ok = (v, t) => { n++; if (!v) { bad++; console.log('  FAIL', t); } return !!v; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, ms = 20000, step = 80) => { const end = Date.now() + ms; for (;;) { if (await f()) return true; if (Date.now() > end) return false; await sleep(step); } };

const site = await start({ wait: 150 });
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
setTimeout(async () => { console.log('STOPPED: took longer than 9 minutes'); await b.close(); process.exit(1); }, 9 * 60000).unref();
const errs = [], PIN = '482913', devicesOpen = [];

/* ---- the database, read directly ---- */
const recs = () => Object.entries(site.db.look().recs).filter(([, x]) => x.v).map(([k, x]) => [k, x.v]);
const dbPeople = () => recs().filter(([k]) => k.startsWith('people/')).map(([, v]) => v);
const dbDraws = () => recs().filter(([k]) => k.startsWith('draws/')).map(([, v]) => v);
const dbLog = () => recs().filter(([k]) => k.startsWith('log/')).map(([, v]) => v);
const dbLive = () => site.db.look().recs.live?.v;

/* ---- devices ---- */
const phoneAs = width => ({ ...devices['Galaxy S8'], viewport: { width, height: Math.round(width * 1.9) }, screen: { width, height: Math.round(width * 2.05) } });
async function device(label, { width, storageState, clock } = {}) {
  const options = width ? phoneAs(width) : { viewport: { width: 1366, height: 768 } };
  const c = await b.newContext({ ...options, serviceWorkers: 'block', storageState });
  await c.grantPermissions(['clipboard-read', 'clipboard-write']);
  await c.addInitScript(() => Object.defineProperty(window, 'speechSynthesis', { value: undefined }));
  // Counts the sounds this device starts (the browser is muted), so a test can tell which device they play on.
  await c.addInitScript(() => { window.__sounds = 0; for (const K of [window.AudioScheduledSourceNode, window.AudioBufferSourceNode]) { const o = K?.prototype.start; if (o) K.prototype.start = function (...a) { window.__sounds++; return o.apply(this, a); }; } });
  const d = { label, width, c, told: [], clock };
  c.on('response', async r => {
    if (!r.url().includes('/api/')) return;
    if (r.status() >= 500) errs.push(`${label} HTTP ${r.status()}`);
    try { d.told.push(await r.text()); } catch {}
  });
  d.page = async (hash = '') => {
    const p = await c.newPage(); p.setDefaultTimeout(9000);
    p.on('pageerror', e => errs.push(`${label} PAGE ${e.message}`));
    p.on('console', m => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errs.push(`${label} CONSOLE ${m.text().slice(0, 200)}`));
    if (clock) await p.clock.install();
    if (clock) await p.addInitScript(() => { window.__keys = []; addEventListener('keydown', e => window.__keys.push([e.key, Math.round(performance.now()), document.querySelector('.screen')?.dataset.phase, document.activeElement?.tagName, !!document.querySelector('dialog[open]')]), true); });
    await p.goto(site.url + hash); d.p = p; return p;
  };
  devicesOpen.push(d); return d;
}
const state = p => p.evaluate(async () => (await import('/js/store.js')).get());
const netOf = p => p.evaluate(async () => (await import('/js/store.js')).net());
const kick = p => p.evaluate(() => dispatchEvent(new Event('online')));
const text = (p, sel) => p.locator(sel).first().innerText({ timeout: 1500 }).catch(() => '');

/* ---- what people do ---- */
async function signIn(d, user, pin = PIN) { const p = d.p; await p.fill('#u', user); await p.fill('#p', pin); await p.press('#p', 'Enter'); await p.waitForSelector('#nm, .run', { timeout: 20000 }); d.user = user; }
async function addPerson(p, { name, user, role }) {
  await p.fill('#tm-n', name); await p.fill('#tm-u', user); await p.fill('#tm-p', PIN); await p.selectOption('#tm-r', role); await p.getByRole('button', { name: 'Add person' }).click();
  await p.locator('.people td', { hasText: new RegExp(`^${user}$`) }).waitFor({ timeout: 20000 });
}
const ENCODERS = [['ana', 360], ['ben', 375], ['cara', 390], ['dan', 412], ['eve', 430], ['fay', 480]];
const FULL = { ana: 'Ana Encoder', ben: 'Ben Encoder', cara: 'Cara Encoder', dan: 'Dan Encoder', eve: 'Eve Encoder', fay: 'Fay Encoder', gina: 'Gina Encoder' };
async function setUp({ extra = [], clock = false } = {}) {
  const lap = await device('laptop', { clock }), p = await lap.page('#owner-' + OWNER);
  await p.fill('#st-n', 'Boss Admin'); await p.fill('#st-u', 'boss'); await p.fill('#st-p', PIN); await p.click('text=Create the Admin sign-in'); await p.waitForSelector('#nm', { timeout: 20000 });
  ok(!p.url().includes(OWNER), 'the owner code leaves the address');
  await p.getByRole('link', { name: 'Team' }).click(); await p.waitForSelector('#tm-n');
  await addPerson(p, { name: 'Second Admin', user: 'second', role: 'Admin' });
  for (const u of [...ENCODERS.map(e => e[0]), ...extra]) await addPerson(p, { name: FULL[u], user: u, role: 'Encoder' });
  const phones = {};
  for (const [u, w] of ENCODERS) { const d = await device(u, { width: w }); await d.page(); await signIn(d, u); phones[u] = d; }
  return { lap, phones };
}

// One paper form typed on a phone. Gives back what the person was told if it was not taken.
async function addName(d, x) {
  const p = d.p;
  await p.locator('#nm').tap(); await p.keyboard.type(x.name); await p.keyboard.press('Enter');
  let warn = await p.locator('#nm-err').innerText();
  if (!warn) {
    await p.locator('.pick.p button', { hasText: new RegExp(`^${x.purok}$`) }).tap(); await p.locator('.pick.g button', { hasText: x.group }).tap(); await p.locator('.entry button[type=submit]').tap();
    warn = await p.locator('#nm-err').innerText();
  }
  if (warn) { await p.locator('#nm').fill(''); return { warn }; }
  return { warn: '' };
}
const G = ['BUK', 'KAD', 'BIN', 'PNK'];
const FIRSTS = 'Juan Maria Jose Ana Pedro Rosa Carlo Liza Mark Joy Paolo Grace Ramon Faith Diego Bea Noel Kim Rico Jane'.split(' ');
const LASTS = 'Santos Reyes Cruz Bautista Garcia Mendoza Torres Flores Ramos Aquino Castro Rivera Navarro Salazar Villanueva Mercado Lim Ocampo'.split(' ');
let made = 0;
const newName = () => { const i = made++; return `${FIRSTS[i % FIRSTS.length]} ${LASTS[(i + Math.floor(i / FIRSTS.length)) % LASTS.length]}`; };
const form = (purok, k) => ({ name: newName(), purok, group: G[k % 4] });

/* ================================================================ BEFORE */
if (part === 'before') {
  const { lap, phones } = await setUp();
  const second = await device('second laptop'); await second.page(); await signIn(second, 'second');
  const team = site.db.look().recs;
  const members = recs().filter(([k]) => k.startsWith('team/')).map(([, v]) => `${v.user}:${v.role}`).sort();
  ok(members.filter(m => m.endsWith('Admin')).length === 2 && members.filter(m => m.endsWith('Encoder')).length === 6, `team in the database: ${members.join(' ')}`);
  ok(!JSON.stringify(team).includes(PIN), 'no PIN is stored as typed');
  for (const [u, w] of ENCODERS) {
    const p = phones[u].p;
    ok(await p.locator('#nm').isVisible() && await p.locator('.top nav a').count() <= 1, `${u} (${w} wide): Names only, no Admin pages in the menu`);
    for (const h of ['run', 'winners', 'team', 'setup', 'prizes', 'screen']) { await p.evaluate(h => { location.hash = h; }, h); await sleep(60); ok(await p.evaluate(() => location.hash) === '#names', `${u}: typing #${h} stays on Names`); }
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${u} (${w} wide): nothing off the side`);
  }
  ok(await second.p.locator('.top nav a', { hasText: 'Setup' }).count() === 1, 'the second Admin has the Admin pages');
  log('signed in: 2 Admins, 6 Encoders');
}

/* ================================================================ DOORS OPEN */
if (part === 'doors') {
  const { lap, phones } = await setUp({ extra: ['gina'] });
  const L = lap.p; await L.getByRole('link', { name: 'Names' }).click(); await L.waitForSelector('#nm');
  log('signed in');

  // about 90 forms: 5 for every Purok, then 25 more, mostly in a few of them
  const forms = []; let k = 0;
  for (let i = 1; i <= 13; i++) for (let j = 0; j < 5; j++) forms.push(form('P' + i, k++));
  for (const i of [1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 7, 7, 7, 7, 4, 4, 4, 9, 9, 11, 11, 13, 13, 13]) forms.push(form('P' + i, k++));
  forms.sort(() => Math.random() - .5);
  const share = [16, 17, 15, 17, 14, 11], piles = share.map((c, i) => forms.slice(share.slice(0, i).reduce((a, x) => a + x, 0), share.slice(0, i + 1).reduce((a, x) => a + x, 0)));
  const want = new Map(), by = (x, user) => want.set(x.name, { ...x, by: FULL[user] });
  const told = {}; // every message a phone showed about a name it did not take
  const hear = (u, t) => { (told[u] ||= []).push(t); };
  const type = async (u, x) => { const r = await addName(phones[u], x); if (r.warn) hear(u, `${x.name}: ${r.warn}`); else by(x, phones[u].user); return r; };

  // the same name on two phones at the same second, three times
  const twins = [0, 1, 2].map(i => ({ name: newName(), a: { purok: 'P' + (i + 2), group: 'BUK' }, b: { purok: 'P' + (i + 8), group: 'PNK' } }));
  const ready = async (d, name, f) => { const p = d.p; await p.locator('#nm').tap(); await p.keyboard.type(name); await p.keyboard.press('Enter'); await p.locator('.pick.p button', { hasText: new RegExp(`^${f.purok}$`) }).tap(); await p.locator('.pick.g button', { hasText: f.group }).tap(); };
  for (const t of twins) {
    await Promise.all([ready(phones.ana, t.name, t.a), ready(phones.fay, t.name, t.b)]);
    await Promise.all([phones.ana, phones.fay].map(d => d.p.locator('.entry button[type=submit]').tap()));
  }
  log('twins pressed');

  const run = {
    ana: async () => { for (const x of piles[0]) await type('ana', x); },
    fay: async () => { for (const x of piles[5]) await type('fay', x); },
    // loses internet for a while and keeps typing; one of the names is typed by another phone meanwhile
    ben: async () => {
      const d = phones.ben; for (const x of piles[1].slice(0, 4)) await type('ben', x);
      ok(await until(async () => !(await netOf(d.p)).waiting), 'ben: first names sent');
      await d.c.setOffline(true); for (const x of piles[1].slice(4, 12)) await type('ben', x);
      const clash = { name: newName(), purok: 'P5', group: 'KAD' }; const r = await addName(d, clash); ok(!r.warn, 'ben, cut off, can add a name nobody has yet');
      ben.clash = clash;
      ok(await d.p.locator('.list td.waiting').count() >= 9, `ben: cut off names say Not sent yet (${await d.p.locator('.list td.waiting').count()})`);
      await sleep(3500);
      ok(/No internet\. 9 names waiting on this phone\./.test(await text(d.p, '.netbar')), `ben's bar says: ${await text(d.p, '.netbar')}`);
      await d.p.screenshot({ path: out + 'ben-cut-off.png' });
      await type('ben', piles[1][12]);
      await ben.otherTyped; await d.c.setOffline(false); await kick(d.p);
      for (const x of piles[1].slice(13)) await type('ben', x);
    },
    // closed completely with names not sent, then opened again
    cara: async () => {
      let d = phones.cara; for (const x of piles[2].slice(0, 3)) await type('cara', x);
      ok(await until(async () => !(await netOf(d.p)).waiting), 'cara: first names sent');
      await d.c.setOffline(true); for (const x of piles[2].slice(3, 8)) await type('cara', x);
      const kept = await d.c.storageState(); await d.c.close();
      ok(!piles[2].slice(3, 8).some(x => dbPeople().some(p => p.name === x.name)), 'cara: nothing had arrived when the phone was closed');
      await sleep(2000);
      d = await device('cara (opened again)', { width: 390, storageState: kept }); await d.page(); d.user = 'cara'; phones.cara = d;
      await d.p.waitForSelector('#nm', { timeout: 20000 });
      ok(await until(() => piles[2].slice(3, 8).every(x => dbPeople().some(p => p.name === x.name))), 'cara: opened again, the 5 unsent names are sent');
      for (const x of piles[2].slice(8)) await type('cara', x);
    },
    // signs out with names not sent, and another person signs in on the same phone
    dan: async () => {
      const d = phones.dan; for (const x of piles[3].slice(0, 6)) await type('dan', x);
      ok(await until(async () => !(await netOf(d.p)).waiting), 'dan: first names sent');
      await d.c.setOffline(true); for (const x of piles[3].slice(6, 8)) await type('dan', x);
      await d.p.getByRole('button', { name: 'Sign out' }).tap();
      const q = await text(d.p, 'dialog[open]'); ok(/2 names have not been sent\. They stay on this phone and are sent when you sign in again on it\./.test(q), 'dan: asked before signing out: ' + q.replace(/\n/g, ' '));
      await d.p.locator('dialog[open] button[value=yes]').tap(); await d.p.waitForSelector('#u');
      await d.c.setOffline(false); await signIn(d, 'gina');
      for (const x of piles[3].slice(8)) await type('dan', x);
      ok(await until(async () => !(await netOf(d.p)).waiting), 'gina: sent');
      ok(!piles[3].slice(6, 8).some(x => dbPeople().some(p => p.name === x.name)), 'dan\'s two unsent names wait while gina uses the phone');
      const gs = await text(d.p, '.page'); ok(!piles[3].slice(6, 8).some(x => gs.includes(x.name)), 'gina does not see them as on the list');
      dan.said = await text(d.p, '.netbar');
    },
    // gets a new PIN from the Admin while typing
    eve: async () => {
      const d = phones.eve, p = d.p; for (const x of piles[4].slice(0, 5)) await type('eve', x);
      ok(await until(async () => !(await netOf(p)).waiting), 'eve: first names sent');
      await p.locator('#nm').tap(); await p.keyboard.type('Half Typ');
      await eve.newPin();
      // the next form goes in at once, before this phone has heard
      const quick = piles[4][5]; let quickTaken = false;
      await p.locator('#nm').fill('').catch(() => {});
      try { const r = await addName(d, quick); quickTaken = !r.warn; } catch {}
      ok(await until(async () => await p.locator('#u').count() === 1, 25000), 'eve: the phone goes to Sign in after the new PIN');
      await p.screenshot({ path: out + 'eve-after-new-pin.png' });
      log('eve saw on the sign-in page:', JSON.stringify((await text(p, 'main.door')).replace(/\n/g, ' ')), '| quick name added before hearing:', quickTaken);
      await p.fill('#u', 'eve'); await p.fill('#p', PIN); await p.press('#p', 'Enter');
      ok(await until(async () => /do not match/.test(await text(p, 'p.err'))), 'eve: the old PIN is refused');
      await signIn(d, 'eve', '737373');
      if (quickTaken) by(quick, 'eve'); else await type('eve', quick);
      for (const x of piles[4].slice(6)) await type('eve', x);
    },
  };
  const ben = {}; let typedByOther; ben.otherTyped = new Promise(r => { typedByOther = r; });
  const dan = {};
  const eve = { newPin: async () => {
    await L.getByRole('link', { name: 'Team' }).click(); await L.getByRole('button', { name: 'New PIN for Eve Encoder' }).click();
    await L.fill('#np', '737373'); await L.locator('dialog[open] .btn.main').click(); await L.locator('dialog[open]').waitFor({ state: 'detached', timeout: 20000 });
    eve.done();
  } };
  eve.changed = new Promise(r => { eve.done = r; });

  // the Admin fixes and removes names on the laptop while the phones type
  const fixed = [], removed = [];
  const admin = async () => {
    await eve.changed; await L.getByRole('link', { name: 'Names' }).click(); await L.waitForSelector('.list');
    const pickRow = async () => { await until(async () => dbPeople().length > 12, 30000); const all = dbPeople().filter(p => want.has(p.name) && !fixed.includes(p.name) && !removed.includes(p.name)); return all[Math.floor(Math.random() * all.length)]; };
    const show = async name => { await L.fill('input[type=search]', name); await L.getByRole('button', { name: 'Fix ' + name, exact: true }).waitFor({ timeout: 20000 }); };
    for (let i = 0; i < 4; i++) {
      const x = await pickRow(); await show(x.name); await L.getByRole('button', { name: 'Fix ' + x.name, exact: true }).click();
      const neu = x.name + ' Jr', purok = 'P' + (1 + ((+x.purok.slice(1)) % 13)), was = want.get(x.name);
      await L.fill('#fx-n', neu); await L.selectOption('#fx-p', purok); await L.locator('dialog[open] .btn.main').click();
      want.delete(x.name); want.set(neu, { ...was, name: neu, purok }); fixed.push(neu);
    }
    for (let i = 0; i < 2; i++) {
      const x = await pickRow(); await show(x.name); await L.getByRole('button', { name: 'Remove ' + x.name, exact: true }).click(); await L.locator('dialog[open] button[value=yes]').click();
      want.delete(x.name); removed.push(x.name);
    }
    await L.fill('input[type=search]', '');
  };
  // ben's clashing name is typed by ana while ben is cut off
  const clashJob = (async () => {
    await until(() => !!ben.clash, 60000);
    return ben.clash;
  })();
  const anaRun = run.ana; run.ana = async () => {
    let did = false;
    for (const x of piles[0]) {
      await type('ana', x);
      if (!did && ben.clash) { did = true; await addName(phones.ana, { ...ben.clash, purok: 'P6', group: 'BIN' }); want.set(ben.clash.name, { name: ben.clash.name, purok: 'P6', group: 'BIN', by: FULL.ana }); await until(() => dbPeople().some(p => p.name === ben.clash.name)); typedByOther(); }
    }
    if (!did) { const c = await clashJob; await addName(phones.ana, { ...c, purok: 'P6', group: 'BIN' }); want.set(c.name, { name: c.name, purok: 'P6', group: 'BIN', by: FULL.ana }); await until(() => dbPeople().some(p => p.name === c.name)); typedByOther(); }
  };
  await Promise.all([...Object.values(run).map(f => f()), admin()]);
  log('all typing done');

  // dan comes back to the same phone, so the two waiting names go
  const d = phones.dan;
  ok(!d.p.url().includes('signin'), 'the shared phone is still signed in as gina');
  await d.p.getByRole('button', { name: 'Sign out' }).tap(); await d.p.waitForSelector('#u'); await signIn(d, 'dan');
  ok(await until(() => piles[3].slice(6, 8).every(x => dbPeople().some(p => p.name === x.name))), 'dan signs in again on that phone: the two waiting names are sent');

  ok(await until(async () => { for (const u in phones) if ((await netOf(phones[u].p))?.waiting) return false; return true; }, 30000), 'every phone has sent everything');
  // the clash and the twins
  for (const t of twins) {
    const got = dbPeople().filter(p => p.name === t.name);
    ok(got.length === 1, `twin ${t.name} saved once (${got.length})`);
    if (!got.length) continue;
    const anaWon = got[0].by === FULL.ana, win = anaWon ? t.a : t.b, loser = anaWon ? 'fay' : 'ana';
    want.set(t.name, { name: t.name, ...win, by: FULL[anaWon ? 'ana' : 'fay'] });
    const shown = await text(phones[loser].p, '.refused') + (told[loser] || []).join(' ');
    ok(shown.includes(t.name) && /Already on the list/.test(shown), `twin ${t.name}: ${loser} is told it was not saved`);
  }
  if (ben.clash) {
    const shown = await text(phones.ben.p, '.refused');
    ok(shown.includes(ben.clash.name) && /Already on the list/.test(shown) && shown.includes('Ana Encoder'), 'ben is shown that the name typed while cut off was taken, and by whom: ' + shown.replace(/\n/g, ' ').slice(0, 200));
  }
  const got = dbPeople(), names = got.map(p => p.name);
  ok(new Set(names.map(x => x.toLowerCase())).size === names.length, 'no name twice');
  const missing = [...want.keys()].filter(x => !names.includes(x)), surplus = names.filter(x => !want.has(x));
  ok(!missing.length, 'missing from the database: ' + missing.join(', ')); ok(!surplus.length, 'in the database but should not be: ' + surplus.join(', '));
  const wrong = got.filter(p => { const w = want.get(p.name); return w && (w.purok !== p.purok || w.group !== p.group || w.by !== p.by); });
  ok(!wrong.length, 'wrong Purok, Group or added by: ' + wrong.map(p => `${p.name} is ${p.purok} ${p.group} ${p.by}, wanted ${Object.values(want.get(p.name)).join(' ')}`).join('; '));
  const perPurok = Array.from({ length: 13 }, (_, i) => got.filter(p => p.purok === 'P' + (i + 1)).length);
  log(`database: ${got.length} names; per Purok ${perPurok.join(' ')}; fixed ${fixed.length}, removed ${removed.length}`);
  ok(Math.min(...perPurok) >= 3, 'every Purok still has names');
  // counts everywhere
  const count = async p => +(await text(p, '.count b')).replace(/,/g, '');
  await L.getByRole('link', { name: 'Names' }).click(); await L.waitForSelector('.count b');
  const t1 = Date.now();
  ok(await until(async () => { for (const u in phones) if (await count(phones[u].p) !== got.length) return false; return await count(L) === got.length; }, 20000), 'counts: ' + (await Promise.all([L, ...Object.values(phones).map(d => d.p)].map(count))).join(' ') + ` against ${got.length}`);
  log(`counts on laptop and 6 phones all ${got.length} within ${Date.now() - t1} ms`);
  const lapTally = await L.locator('.tally li b').allInnerTexts();
  ok(lapTally.map(Number).join() === perPurok.join(), 'the laptop\'s Purok tally matches: ' + lapTally.join(' '));
  log('messages shown to typists at the form:', JSON.stringify(told).slice(0, 600));
  log('gina\'s bottom bar while dan\'s names waited:', JSON.stringify(dan.said));
}

/* ================================================================ THE RAFFLE, AND AFTER */
if (part === 'raffle') {
  const { lap, phones } = await setUp({ clock: true });
  const L = lap.p, watch = phones.ana, W = watch.p;
  const sec = await device('second laptop'); await sec.page(); await signIn(sec, 'second'); const R2 = sec.p;
  log('signed in');
  const forms = []; let k = 0; for (let i = 1; i <= 13; i++) for (let j = 0; j < 7; j++) forms.push(form('P' + i, k++));
  await Promise.all(Object.values(phones).map(async (d, i) => { for (const x of forms.filter((_, j) => j % 6 === i)) await addName(d, x); }));
  ok(await until(() => dbPeople().length === forms.length, 30000), `${dbPeople().length} of ${forms.length} names in`);
  ok(await until(async () => (await state(W)).people.length === forms.length, 30000), 'the phone that is watched has every name before the first spin'); // a name that arrives late is not a hint
  log(`${forms.length} names typed`);

  const tabTo = async (p, re, sel) => {
    for (let i = 0; i < 400; i++) {
      if (await p.evaluate(([s, f, sel]) => { const a = document.activeElement; return !!a && a !== document.body && new RegExp(s, f).test(a.getAttribute('aria-label') || a.textContent) && (!sel || a.matches(sel)); }, [re.source, re.flags, sel || ''])) return true;
      await p.keyboard.press('Tab');
    }
    throw new Error('not reachable with the keyboard: ' + re);
  };
  const go = async (p, re, sel) => { await tabTo(p, re, sel); await p.keyboard.press('Enter'); };

  // the list is closed while one phone is cut off with a name waiting
  await go(L, /^Names$/, 'a'); await L.waitForSelector('.count b');
  await phones.fay.c.setOffline(true); await addName(phones.fay, { name: 'Late Comer', purok: 'P3', group: 'BIN' });
  await go(L, /^Close the list$/); await go(L, /^Close the list$/, 'dialog button');
  ok(await until(() => site.db.look().recs.event?.v.closed), 'the list is closed in the database');
  await phones.fay.c.setOffline(false); await kick(phones.fay.p);
  ok(await until(async () => /Late Comer/.test(await text(phones.fay.p, '.refused'))), 'the phone that was cut off shows the waiting name as not saved');
  const lateText = (await text(phones.fay.p, '.refused')).replace(/\n/g, ' '); ok(/The list is closed\./.test(lateText), 'and says why: ' + lateText);
  ok(!dbPeople().some(p => p.name === 'Late Comer'), 'it is not in the database'); await phones.fay.p.screenshot({ path: out + 'list-closed-refused.png' });
  log('late name:', lateText);

  // the claim time the Admin picks, on Setup
  await go(L, /^Setup$/, 'a'); await L.waitForSelector('.seg'); await go(L, /^30 seconds$/);
  await go(L, /^Run the raffle$/, 'a'); await L.waitForSelector('.run .big .main');
  await R2.evaluate(() => { location.hash = 'run'; }); await R2.waitForSelector('.run .big .main');
  await L.evaluate(() => { const o = Element.prototype.requestFullscreen; window.fsSaid = []; Element.prototype.requestFullscreen = function (...a) { window.fsSaid.push('asked, user press ' + navigator.userActivation.isActive); return o.apply(this, a).then(() => { window.fsSaid.push('on'); }, e => { window.fsSaid.push('refused: ' + e.message); throw e; }); }; });
  let entered = 0;
  const present = async () => {
    await L.bringToFront(); // the laptop's window is the one in front, as on the night
    await go(L, /^Present full screen$/); entered++;
    if (await until(() => L.evaluate(() => !!document.fullscreenElement), 2500)) n++, log(`full screen on (time ${entered})`);
    else {
      // Headless Chrome sometimes refuses with several windows open. The site must then fill the window, and a second try must work.
      ok(await L.evaluate(() => document.querySelector('.frame').classList.contains('fill') && !!document.querySelector('.bar')), 'refused: the stage fills the window with its strip');
      const said = await L.evaluate(() => window.fsSaid.at(-1));
      await L.evaluate(() => document.activeElement?.blur()); await L.keyboard.press('Escape'); await sleep(1500);
      await go(L, /^Present full screen$/);
      const again = await until(() => L.evaluate(() => !!document.fullscreenElement), 2500);
      log(`full screen time ${entered}: Chrome said "${said}"; the stage filled the window; second try ${again ? 'went full screen' : 'refused again'}`);
    }
    await L.evaluate(() => document.activeElement?.blur());
  };
  await present();

  const ff = ms => L.clock.fastForward(ms);
  const S = () => state(L);
  const phaseIs = (want, ms) => until(async () => (await S()).live.phase === want, ms);
  const PRIZE = /prize|minor|major|grand|wild ?card|general|winner \d| of (26|13)\b/i;
  let prizeSeen = [], spins = 0, leaks = [], checkedSpins = 0, wrongName = 0, keyAt = 0;
  const onStage = async where => { const t = await L.evaluate(() => (document.fullscreenElement || document.querySelector('.frame')).innerText); if (PRIZE.test(t)) prizeSeen.push(`${where}: ${t.replace(/\n/g, ' ')}`); };
  const KEYS = [' ', 'ArrowRight', 'PageDown'], step = async () => { await L.keyboard.press(KEYS[keyAt++ % 3]); };

  // what the Encoder's phone was sent and keeps, while the wall spins
  async function spinCheck(live) {
    if (site.net.down) return;
    if (!await until(() => dbLive()?.draw === live.draw, 15000)) return ok(false, 'the spin reached the database');
    const from = watch.told.length;
    await kick(W); if (!await until(() => watch.told.length > from, 8000)) return ok(false, 'the phone asked during the spin');
    await sleep(150);
    const sent = watch.told.slice(from).map(t => JSON.parse(t)), kept = await W.evaluate(() => ({ local: Object.entries(localStorage), session: Object.entries(sessionStorage), cookie: document.cookie, dom: document.body.innerHTML }));
    const bad = [];
    for (const r of sent) for (const [key, v] of Object.entries(r.recs || {})) if (JSON.stringify([key, v]).includes(live.pick) || key === 'live' || JSON.stringify(v).includes(live.draw) || key.includes(live.draw)) bad.push('reply ' + key);
    for (const [key, v] of [...kept.local, ...kept.session]) {
      if (v.includes(live.draw)) bad.push('stored draw id in ' + key);
      if (!v.includes(live.pick)) continue;
      const o = JSON.parse(v);
      for (const [rk, rv] of Object.entries(o.recs || { other: o })) if (JSON.stringify([rk, rv]).includes(live.pick) && rk !== 'people/' + live.pick && !(rk.startsWith('draws/') && live.cat === 'wild')) bad.push(`stored ${key} ${rk}`);
      const me = o.recs?.['people/' + live.pick], other = Object.entries(o.recs || {}).find(([rk]) => rk.startsWith('people/') && rk !== 'people/' + live.pick)?.[1];
      if (me && other && Object.keys(me).length !== Object.keys(other).length) bad.push('the picked person\'s record has other fields');
    }
    if (!kept.local.some(([, v]) => v.includes(live.pick))) bad.push('(blind: the phone does not hold the names)');
    if (kept.cookie.includes(live.pick) || kept.dom.includes(live.pick)) bad.push('cookie or page');
    if (bad.length) leaks.push(`${live.cat} spin ${spins}: ${bad.join(', ')}`);
    checkedSpins++;
  }

  // one draw with the keys. outcome: present, nothere, timeout, or a function that does the claim itself
  async function draw(outcome = 'present') {
    let s = await S();
    if (['given', 'missed'].includes(s.live.phase)) { await ff(700); await step(); await ff(400); s = await S(); }
    if (s.live.phase === 'standby') { await ff(700); await step(); if (!ok(await phaseIs('ready', 4000), 'the next round opens')) log('the last presses and the page:', JSON.stringify(await L.evaluate(async () => { const st = await import('/js/store.js'), R = await import('/js/rules.js'), S = st.get(); return { keys: window.__keys?.slice(-6), now: Math.round(performance.now()), live: S.live, desk: S.desk, here: st.here(), next: R.current(S), net: st.net(), focus: document.activeElement?.outerHTML.slice(0, 90) }; }))); await ff(400); }
    s = await S(); if (s.live.phase !== 'ready') throw new Error('not ready to start: ' + s.live.phase);
    const cat = s.live.cat, given = c => s.draws.filter(d => d.cat === c && d.status === 'given').length;
    if (cat !== 'minor') ok(given('minor') === 26, `${cat} only after Minor is finished (${given('minor')} given)`);
    if (cat === 'grand') ok(given('major') === 26, `Grand only after Major is finished (${given('major')} given)`);
    await onStage('ready'); await ff(400); await step(); ok(await phaseIs('run', 4000), 'spinning'); spins++;
    const live = (await S()).live; ok(!await L.locator('.screen .w-name').count(), 'no name on the wall while it spins'); await onStage('spinning');
    await spinCheck(live);
    await ff(5100); ok(await until(async () => (await S()).live.phase === 'called'), 'the wall stops');
    for (let i = 0; i < 30 && !(await S()).live.until; i++) { await ff(400); await sleep(60); }
    s = await S(); ok(s.live.until > 0, 'the claim timer starts');
    const d = s.draws.find(d => d.id === live.draw), w = s.people.find(p => p.id === d?.person);
    const wall = await text(L, '.screen .w-name'), from = await text(L, '.screen .w-from');
    if (!ok(wall === w?.name && live.pick === d?.person && from.includes(w?.group) && from.includes(w?.purok.slice(1)), `the wall says ${wall} (${from}), the record says ${w?.name} ${w?.purok} ${w?.group}`)) wrongName++;
    await onStage('called'); await ff(700);
    const rec = { id: live.draw, name: w.name, person: w.id, cat }; order.push(rec);
    if (typeof outcome === 'function') await outcome(rec);
    else if (outcome === 'present') { await L.keyboard.press('Enter'); ok(await phaseIs('given', 4000), 'Enter gives the prize'); }
    else if (outcome === 'nothere') { await L.keyboard.press('n'); ok(await phaseIs('missed', 4000), 'N means not here'); }
    else { for (let i = 0; i < 35 && (await S()).live.phase === 'called'; i++) { await ff(1000); await sleep(40); } ok(await phaseIs('missed', 4000), 'the timer running out means missed'); }
    await sleep(30); await onStage('result');
    return rec;
  }
  const order = [];
  const synced = () => until(async () => !(await netOf(L)).waiting, 40000);
  const dbStatus = id => dbDraws().find(d => d.id === id)?.status;
  const left = async cat => { const s = await S(); const pr = s.prizes.find(p => p.id === cat); return Object.values(pr.count).reduce((a, x) => a + x, 0) - s.draws.filter(d => d.cat === cat && d.status !== 'missed').length; };
  const stripButton = async re => { await ff(400); await go(L, re, '.bar button'); };

  /* Minor, with a miss, a timeout, a put back, and a change to given */
  let i = 0, putBackName = '', cameLate = '';
  while (await left('minor') > 0) {
    i++;
    if (i === 3) await draw('nothere');
    else if (i === 6) await draw('timeout');
    else if (i === 9) {
      const r = await draw('present'); ok(await synced() && dbStatus(r.id) === 'given', 'given is saved');
      await ff(700); await stripButton(/^Put back$/); await go(L, /^Put back$/, 'dialog button'); ok(await phaseIs('standby', 4000), 'put back: the stage goes to the event name');
      ok(await synced() && await until(() => !dbStatus(r.id)), 'put back: the draw is gone from the database'); putBackName = r.name; await L.evaluate(() => document.activeElement?.blur());
    } else if (i === 12) {
      const r = await draw('nothere'); await ff(700); await stripButton(/^Change to given$/); ok(await phaseIs('given', 4000), 'Change to given on the strip');
      ok(await synced() && await until(() => dbStatus(r.id) === 'given'), 'changed to given in the database'); cameLate = r.name; await L.evaluate(() => document.activeElement?.blur());
    } else await draw('present');
    if (i > 40) break;
  }
  log(`Minor done after ${i} draws, ${spins} spins`);
  await L.screenshot({ path: out + 'minor-done.png' });

  /* once draws exist, only the raffle laptop may move or remove a name */
  {
    const p = dbPeople().find(x => !dbDraws().some(d => d.person === x.id) && x.u === 'cara');
    const other = p.purok === 'P1' ? 'P2' : 'P1', same = () => { const x = dbPeople().find(x => x.id === p.id); return x?.purok === p.purok && x?.group === p.group; };
    const R3 = await sec.c.newPage(); R3.setDefaultTimeout(9000); R3.on('pageerror', e => errs.push('second laptop PAGE ' + e.message)); await R3.goto(site.url + '#names'); await R3.waitForSelector('.list');
    await R3.fill('input[type=search]', p.name); await R3.getByRole('button', { name: 'Remove ' + p.name, exact: true }).click();
    ok(await until(async () => (await text(R3, '.toast')) === 'The raffle is running on another device. Do this there.', 4000) && !await R3.locator('dialog[open]').count(), 'second Admin removing a name is told to do it on the raffle device');
    await R3.getByRole('button', { name: 'Fix ' + p.name, exact: true }).click(); await R3.selectOption('#fx-p', other); await R3.locator('dialog[open] .btn.main').click();
    ok((await text(R3, 'dialog[open] .err')) === 'The raffle is running on another device. Do this there.' && same(), 'and changing its Purok too');
    await R3.locator('dialog[open] button', { hasText: 'Cancel' }).click();
    await R3.getByRole('button', { name: 'Open the list again' }).click(); ok(await until(() => site.db.look().recs.event.v.closed === false), 'list opened for a moment');
    const c = phones.cara.p; ok(await until(async () => !(await state(c)).event.closed, 20000), 'cara hears');
    await c.locator('input[type=search]').fill(p.name); await c.getByRole('button', { name: 'Fix ' + p.name, exact: true }).tap(); await c.selectOption('#fx-p', other); await c.locator('dialog[open] .btn.main').tap();
    ok(await until(async () => (await text(c, '.refused')).includes('Ask an Admin to change this name.'), 15000), 'an Encoder moving a name after draws is told: ' + (await text(c, '.refused')).replace(/\n/g, ' '));
    ok(same() && await until(async () => (await state(c)).people.find(x => x.id === p.id)?.purok === p.purok), 'and the name stays where it was, on the database and the phone');
    log('encoder move after draws shows:', (await text(c, '.refused')).replace(/\n/g, ' '));
    await c.getByRole('button', { name: 'Dismiss ' + p.name }).tap(); await c.locator('input[type=search]').fill('');
    await R3.getByRole('button', { name: 'Close the list' }).click(); await R3.locator('dialog[open] button[value=yes]').click(); ok(await until(() => site.db.look().recs.event.v.closed === true), 'closed again'); await R3.close();
  }

  /* two who missed come back into the hall */
  await ff(700); await L.keyboard.press('Escape'); ok(await until(() => L.evaluate(() => !document.fullscreenElement), 4000), 'Esc leaves full screen');
  await go(L, /^Winners$/, 'a'); await L.waitForSelector('.winners tbody tr');
  await ff(700); await go(L, /^Back in the hall$/); ok(await until(() => dbDraws().filter(d => d.back).length === 1), 'back in the hall is saved');
  await go(L, /^Run the raffle$/, 'a'); await L.waitForSelector('.run .big .main'); await present();

  const isHere = p => p.evaluate(async () => (await import('/js/store.js')).here());
  const sounds = p => p.evaluate(() => window.__sounds);
  const staged = p => p.evaluate(() => !!document.querySelector('.frame .bar'));
  // out of full screen on a laptop that is not presenting, so it doesn't pick the presenting up again later
  const unstage = async p => { await p.evaluate(() => document.activeElement?.blur()); await p.keyboard.press('Escape'); ok(await until(async () => !await staged(p), 4000), 'Esc leaves full screen'); };
  const asked = async p => (await text(p, 'dialog[open]')).replace(/\n/g, ' ');

  /* Major: the internet goes, and the second laptop takes the presenting over, then presses from the side */
  let j = 0, offlineDraws = 0;
  while (await left('major') > 0) {
    j++;
    if (j === 4) { await synced(); site.net.down = true; log('internet off'); }
    if (j === 12) {
      const before = dbDraws().length; ok(before < (await S()).draws.length, `cut off: the laptop is ahead of the database (${(await S()).draws.length} against ${before})`);
      site.net.down = false; for (const d of [lap, sec, ...Object.values(phones)]) await kick(d.p);
      ok(await synced(), 'sent when the internet is back'); ok(await until(async () => dbDraws().length === (await S()).draws.length), 'the database has every draw made while cut off');
      log(`internet back: ${offlineDraws} draws were made without it, database now ${dbDraws().length}`);
    }
    if (site.net.down) offlineDraws++;
    if (j === 7) await draw('nothere');
    else if (j === 15) {
      // the second laptop takes the presenting over in the middle of a claim, then the first takes it back, and the first gives the prize
      await draw(async r => {
        ok(await until(async () => (await state(R2)).live.draw === r.id && (await state(R2)).live.until, 15000), 'the second laptop shows the claim');
        ok(await R2.locator('.run .big .main').innerText() === 'Present' && await R2.locator('.run .big .main').isEnabled(), 'and has the same button as the first');
        ok(await until(async () => /^Boss Admin is presenting on another device\./.test(await text(R2, '.run .keys.sound'))), 'and says who is presenting');
        const [x, y] = [await text(L, '.screen .w-secs'), await text(R2, '.screen .w-secs')]; ok(Math.abs(x - y) <= 2, `timers agree: ${x} and ${y}`);
        await sleep(900); await R2.getByRole('button', { name: 'Present full screen' }).click();
        ok(/Present from this device\?.*Boss Admin is presenting on another device/.test(await asked(R2)), 'it asks before taking the presenting: ' + await asked(R2));
        await R2.locator('dialog[open] button', { hasText: 'Present from here' }).click();
        ok(await until(() => isHere(R2)), 'second laptop presents');
        ok(await until(async () => !await isHere(L), 15000), 'first laptop hears');
        ok((await state(R2)).live.phase === 'called' && await text(R2, '.screen .w-name') === r.name && dbStatus(r.id) === 'called', 'the claim carries on there with the same name');
        await L.mouse.move(100, 100); await L.mouse.move(300, 300); await L.screenshot({ path: out + 'taken-over.png' });
        await ff(700); await unstage(L); ok(await isHere(R2), 'leaving full screen on the first laptop does not end the second one presenting');
        await L.bringToFront(); await ff(700); await go(L, /^Present full screen$/);
        ok(/Present from this device\?.*Second Admin is presenting on another device/.test(await asked(L)), 'the first laptop is asked too: ' + await asked(L));
        await go(L, /^Present from here$/, 'dialog button');
        ok(await until(() => isHere(L)), 'first laptop takes it back');
        ok(await until(async () => !await isHere(R2), 15000), 'second laptop hears'); await unstage(R2);
        await L.evaluate(() => document.activeElement?.blur()); await ff(700);
        ok((await S()).live.phase === 'called' && await text(L, '.screen .w-name') === r.name, `same claim, same name: ${(await S()).live.phase} ${await text(L, '.screen .w-name')}`);
        await ff(700); await L.keyboard.press('Enter'); ok(await phaseIs('given', 4000), 'first laptop gives it');
        ok(await synced() && dbDraws().filter(d => d.id === r.id).length === 1 && dbStatus(r.id) === 'given', 'one draw, saved as given');
      });
    } else if (j === 18) {
      // Present pressed on the second laptop in the middle of a claim: it goes to the first one, which presents and does it
      await draw(async r => {
        ok(await until(async () => (await state(R2)).live.draw === r.id && (await state(R2)).live.until, 15000), 'second laptop shows the claim again');
        const big = R2.locator('.run .big .main'), desk = () => site.db.look().recs.desk.v, was = { ...desk() }, count = (await S()).draws.length;
        ok(was.show && await isHere(L) && !await isHere(R2), 'the first laptop is presenting');
        await sleep(700);
        await R2.evaluate(() => { const b = document.querySelector('.run .big .main'); window.__big = []; new MutationObserver(() => window.__big.push(b.textContent + (b.disabled ? ' (off)' : ''))).observe(b, { childList: true, attributes: true }); });
        const heard = await sounds(L), quiet = await sounds(R2);
        await big.click(); ok(await until(async () => (await state(R2)).live.phase === 'given'), 'pressed on the second laptop, the prize is given');
        ok(await phaseIs('given', 15000), 'the first laptop shows it as given');
        ok(await until(async () => await big.innerText() === 'Next name' && await big.isEnabled()), 'the second laptop has its button back');
        ok((await R2.evaluate(() => window.__big)).includes('Sending… (off)'), 'and it said Sending… until it was answered: ' + (await R2.evaluate(() => window.__big)).join(', '));
        ok(!await R2.locator('dialog[open]').count() && !await R2.locator('.toast').count(), 'with nothing else to say');
        ok(await isHere(L) && !await isHere(R2) && desk().device === was.device && desk().show === was.show, 'the first laptop still has the desk and is still presenting');
        ok(await sounds(L) > heard && await sounds(R2) === quiet, `the sound stays on the first laptop (${await sounds(L) - heard} sounds there, ${await sounds(R2) - quiet} on the second)`);
        ok(await synced() && (await S()).draws.length === count && (await state(R2)).draws.length === count, 'no extra draw, and both laptops agree');
        ok(dbDraws().filter(d => d.id === r.id).length === 1 && dbStatus(r.id) === 'given', 'one draw, saved as given');
        ok(dbLog().filter(l => l.what.startsWith('Gave a ') && l.what.endsWith(' to ' + r.name)).length === 1 && (await S()).live.phase === 'given', 'and it was done once');
      });
    } else await draw('present');
    if (j > 40) break;
  }
  log(`Major done after ${j} draws, ${spins} spins`);
  let g = 0; while (await left('grand') > 0) { g++; await draw(g === 4 ? 'nothere' : 'present'); if (g > 25) break; }
  log(`Grand done after ${g} draws`);

  /* Wild Card and General draw, from the Run page */
  const extra = async re => {
    await ff(700); await L.keyboard.press('Escape'); await until(() => L.evaluate(() => !document.fullscreenElement), 4000);
    await ff(700); await go(L, re, '.extras button'); ok(await phaseIs('ready', 4000), 'ready: ' + re); await L.evaluate(() => document.activeElement?.blur());
    await present();
  };
  await extra(/^Wild Card$/); const wild = await draw('present');
  await extra(/^General draw$/); const gen = await draw('present');
  log('Wild Card and General drawn');
  ok(await synced(), 'everything sent');
  const earlier = order.find(r => r.cat === 'minor' && dbStatus(r.id) === 'given');
  ok(await until(async () => (await W.evaluate(() => Object.values(localStorage).join())).includes(earlier.id), 15000), 'control: a finished draw does reach the phone, so the check above can see a draw id when there is one');

  /* ---- the books ---- */
  const people = new Map(dbPeople().map(p => [p.id, p])), ds = dbDraws(), givenOf = c => ds.filter(d => d.cat === c && d.status === 'given');
  const per = (c, f, keys) => keys.map(x => givenOf(c).filter(d => people.get(d.person)[f] === x).length);
  const P = Array.from({ length: 13 }, (_, i) => 'P' + (i + 1));
  const mi = per('minor', 'purok', P), ma = per('major', 'purok', P), gr = per('grand', 'purok', P);
  log('Minor per Purok', mi.join(''), '| Major per Purok', ma.join(''), '| Grand per Purok', gr.join(''), '| draws', ds.length, 'missed', ds.filter(d => d.status === 'missed').length, 'spins', spins);
  ok(mi.every(x => x === 2), 'every Purok has exactly 2 Minor'); ok(ma.every(x => x === 2), 'every Purok has exactly 2 Major'); ok(gr.every(x => x === 1), 'every Purok has exactly 1 Grand'); ok(givenOf('grand').length === 13, `13 Grand in all (${givenOf('grand').length})`);
  const gd = [...ds].filter(d => d.cat === 'grand').sort((a, b) => a.at - b.at), lost = gd.filter(d => d.status === 'missed');
  ok(gd.every(d => d.key === people.get(d.person).purok), 'every Grand draw is for the Purok of the name drawn');
  ok(lost.length && lost.every(m => gd.some(d => d.status === 'given' && d.key === m.key && d.at > m.at)), 'a missed Grand is drawn again from the same Purok: ' + lost.map(d => d.key));
  const winners = ds.filter(d => d.status === 'given').map(d => d.person);
  ok(new Set(winners).size === winners.length, `nobody wins twice (${winners.length} prizes, ${new Set(winners).size} people)`);
  ok(givenOf('wild').length === 1 && givenOf('general').length === 1, 'one Wild Card and one General draw');
  const laptop = (await S()).draws;
  const line = d => `${d.id} ${d.person} ${d.cat} ${d.key} ${d.status} ${!!d.back}`;
  ok(laptop.map(line).sort().join('\n') === ds.map(line).sort().join('\n'), `database and laptop agree (${ds.length} and ${laptop.length} draws)`);
  ok(!prizeSeen.length, 'a prize is named on the raffle screen: ' + prizeSeen.slice(0, 3).join(' | '));
  ok(!leaks.length, 'the phone held the picked person in a way of its own: ' + leaks.slice(0, 5).join(' | '));
  log(`raffle screen read at every step; phone checked during ${checkedSpins} of ${spins} spins (the rest had no internet); wrong names on the wall: ${wrongName}`);
  const hist = dbLog().map(l => `${l.who}: ${l.what}`);
  const need = { 'Drew': /Boss Admin: Drew .+ for the (Minor|Major|Grand) Prize/, 'Gave': /Boss Admin: Gave a Minor Prize to/, 'not here': /was not here for the/, 'timeout': /did not come forward for the/, 'put back': new RegExp('Boss Admin: Put a draw back: ' + putBackName), 'changed to given': new RegExp('Boss Admin: Changed to given: ' + cameLate), 'back in hall': /is back in the hall/, 'closed': /Boss Admin: Closed the list/, 'second admin': /Second Admin: (Gave a|Moved the raffle)/, 'moved': /Moved the raffle to this device/ };
  for (const [what, re] of Object.entries(need)) ok(hist.some(h => re.test(h)), 'History has: ' + what);
  const drew = hist.filter(h => / Drew /.test(h)).length; ok(drew === spins, `History has a Drew line for every spin (${drew} of ${spins})`);
  const gave = hist.filter(h => / Gave a /.test(h)).length; log('History lines:', hist.length, 'Drew', drew, 'Gave', gave);
  ok(gave === winners.length + 1 - 1, `History has a Gave line for every prize given by Present (${gave}; ${winners.length} prizes, 1 changed to given, 1 put back)`);

  /* ---- after ---- */
  await ff(700); await L.keyboard.press('Escape'); await until(() => L.evaluate(() => !document.fullscreenElement), 4000);
  await go(L, /^Winners$/, 'a'); await L.waitForSelector('.winners tbody tr'); await ff(700); await go(L, /^Copy this list$/); await sleep(300);
  const rows = (await L.evaluate(() => navigator.clipboard.readText())).split('\n').map(r => r.split('\t'));
  const labels = { minor: 'Minor Prize', major: 'Major Prize', grand: 'Grand Prize', wild: 'Wild Card', general: 'General draw' };
  const copied = rows.slice(1).map(r => [r[1], r[2], r[3], r[4], r[6]].join('|')).sort();
  const truth = ds.map(d => { const p = people.get(d.person); return [p.name, p.purok, p.group, labels[d.cat], d.status === 'given' ? 'Given' : 'Missed'].join('|'); }).sort();
  ok(rows[0].join('|') === 'No.|Name|Purok|Group|Prize|Time|Result' && copied.join('\n') === truth.join('\n'), `copied list matches the database (${copied.length} rows, ${truth.length} draws)`);
  // The order of the rows is checked in the "real" part: the speeding up here moves the laptop's clock, which moves the saved times.
  log(`copied ${copied.length} rows; first: ${rows[1]?.join(' / ')}`);
  await L.screenshot({ path: out + 'winners.png' });

  await go(L, /^Setup$/, 'a'); await L.waitForSelector('.log');
  const shownLog = await text(L, '.log'); ok(/Put a draw back/.test(shownLog) && /Changed to given/.test(shownLog), 'the History on Setup shows the fixes');
  const namesBefore = dbPeople().map(p => p.id + p.name).sort().join();
  await ff(700); await go(L, /^Clear the draws, keep the names$/); await L.keyboard.type('CLEAR'); await go(L, /^Clear the draws$/, 'dialog button');
  ok(await until(() => dbDraws().length === 0), 'Clear the draws: no draws left');
  ok(dbPeople().map(p => p.id + p.name).sort().join() === namesBefore, `and all ${dbPeople().length} names kept`);
  ok(await until(async () => (await state(W)).draws.length === 0, 20000), 'the phones hear');

  // start again with nothing while a phone is cut off with a name waiting
  await ff(700); await go(L, /^Names$/, 'a'); await L.waitForSelector('.count b'); await go(L, /^Open the list again$/);
  ok(await until(() => site.db.look().recs.event.v.closed === false), 'list opened again');
  const off = phones.ben; ok(await until(async () => !(await state(off.p)).event.closed, 20000), 'ben hears the list is open');
  await off.c.setOffline(true); await addName(off, { name: 'Waiting Person', purok: 'P2', group: 'KAD' });
  await ff(700); await go(L, /^Setup$/, 'a'); await L.waitForSelector('.log'); await ff(700); await go(L, /^Start again with nothing$/); await L.keyboard.type('DELETE'); await go(L, /^Remove everything$/, 'dialog button');
  ok(await until(() => dbPeople().length === 0 && dbDraws().length === 0, 20000), 'start again: no names, no draws');
  const members = recs().filter(([k]) => k.startsWith('team/')).map(([, v]) => v.user); ok(members.join() === 'boss', 'only the Admin who asked remains: ' + members);
  ok(site.db.kept.length === 1, 'a spare copy was kept'); ok(await L.locator('#u').count() === 0, 'that Admin stays signed in');
  await off.c.setOffline(false); await kick(off.p);
  ok(await until(async () => await off.p.locator('#u').count() === 1, 20000), 'the phone that was cut off goes to Sign in');
  await sleep(500); const said = (await text(off.p, 'body')).replace(/\n/g, ' ');
  const held = await off.p.evaluate(() => Object.entries(localStorage).filter(([k, v]) => v.includes('Waiting Person')).map(([k]) => k));
  log('phone after start again shows:', JSON.stringify(said), '| the waiting name is still stored under', held.join(' '));
  ok(!dbPeople().some(p => p.name === 'Waiting Person'), 'the waiting name does not come back');
  // the Admin makes the same username again: is the person told then?
  await ff(700); await go(L, /^Team$/, 'a'); await L.waitForSelector('#tm-n'); await addPerson(L, { name: 'Ben Encoder', user: 'ben', role: 'Encoder' });
  await signIn(off, 'ben');
  ok(await until(async () => /Waiting Person/.test(await text(off.p, '.refused')), 15000), 'same username made again, signed in on that phone: the name is shown as not saved');
  log('shown then:', (await text(off.p, '.refused')).replace(/\n/g, ' '));
  ok(await until(async () => await R2.locator('#u').count() === 1, 20000), 'the second Admin is signed out');
}

/* ================================================================ NO SPEEDING UP */
if (part === 'real') {
  const lap = await device('laptop'), L = await lap.page('#owner-' + OWNER);
  await L.fill('#st-n', 'Boss Admin'); await L.fill('#st-u', 'boss'); await L.fill('#st-p', PIN); await L.click('text=Create the Admin sign-in'); await L.waitForSelector('#nm', { timeout: 20000 });
  await addNames(L); await L.getByRole('link', { name: 'Setup' }).click(); await L.getByRole('button', { name: '10 seconds' }).click();
  await L.getByRole('link', { name: 'Run the raffle' }).click(); await L.waitForSelector('.run .present');
  const S = () => state(L), phase = w => until(async () => (await S()).live.phase === w, 15000), full = () => L.evaluate(() => !!document.fullscreenElement);
  const enter = async wait => { await sleep(wait); await L.locator('.run .present').focus(); await L.keyboard.press('Enter'); const on = await until(full, 2500); return on; };
  ok(await enter(300), 'full screen');
  const drawn = [];
  for (let i = 1; i <= 9; i++) {
    if (i === 4) { await until(async () => !(await netOf(L)).waiting); site.net.down = true; }
    if (i === 7) { site.net.down = false; await kick(L); }
    await sleep(700); await L.keyboard.press('PageDown'); if (i === 1) { ok(await phase('ready'), 'ready'); } else if (!await until(async () => ['ready', 'standby'].includes((await S()).live.phase), 3000)) throw new Error('no next name');
    if (i > 1) { ok(await phase('ready'), 'ready'); } await sleep(700); await L.keyboard.press('PageDown'); ok(await phase('run'), 'spin');
    ok(await until(async () => (await S()).live.until, 15000), 'timer'); const s = await S(); drawn.push(s.live.draw);
    await sleep(800);
    if (i === 2) ok(await phase('missed'), 'the 10 seconds run out by themselves');
    else if (i === 5) { await L.keyboard.press('n'); ok(await phase('missed'), 'not here'); }
    else { await L.keyboard.press('Enter'); ok(await phase('given'), 'given'); }
  }
  ok(await until(async () => !(await netOf(L)).waiting, 20000), 'sent');
  const ds = dbDraws(); const order = l => l.map(d => drawn.indexOf(d.id) + 1).join(' ');
  log('order by database time:', order([...ds].sort((a, b) => a.at - b.at)), '| order on the laptop:', order((await S()).draws));
  ok(order([...ds].sort((a, b) => a.at - b.at)) === '1 2 3 4 5 6 7 8 9', 'database times are in the order drawn');
  ok(order((await S()).draws) === '1 2 3 4 5 6 7 8 9', 'the laptop lists them in the order drawn');
  await L.keyboard.press('Escape'); await until(async () => !await full(), 4000);
  await L.getByRole('link', { name: 'Winners' }).click(); await L.getByRole('button', { name: 'Copy this list' }).click(); await sleep(300);
  const rows = (await L.evaluate(() => navigator.clipboard.readText())).split('\n').slice(1).map(r => r.split('\t')[1]);
  const who = new Map(dbPeople().map(p => [p.id, p.name]));
  ok(rows.join() === drawn.map(id => who.get(ds.find(d => d.id === id).person)).join(), 'the copied list is in the order drawn: ' + rows.join(', '));
  await L.getByRole('link', { name: 'Run the raffle' }).click(); await L.waitForSelector('.run .present'); ok(await enter(1000), 'full screen after Winners');
  for (const wait of [1500, 0]) {
    await L.keyboard.press('Escape'); ok(await until(async () => !await full(), 4000), 'Esc leaves');
    const on = await enter(wait); log(`full screen again ${wait} ms after Esc: ${on}; stage fills the window: ${await L.evaluate(() => document.querySelector('.frame').classList.contains('fill'))}`);
    if (wait) ok(on, 'full screen a second time');
  }
}

await b.close(); site.close();
const uniq = [...new Set(errs)];
console.log(`event ${part}: ${n - bad}/${n} pass;`, uniq.length ? 'ERRORS ' + uniq.join(' | ') : `no page or console errors on ${devicesOpen.length} devices`, `(${((Date.now() - T0) / 1000).toFixed(0)}s)`);
if (bad || uniq.length) process.exitCode = 1;
process.exit();
