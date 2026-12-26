// Many Encoders at once, on a real hosted TEST copy. Invented names only. It EMPTIES the copy it is pointed at, twice.
//   SITE_URL=https://try--... OWNER_CODE=... node tests/browser/many-encoders.mjs [all|doors|raffle|wipe]
// doors: 2 Admin laptops and 12 Encoder phones (6 Safari engine, 6 Chrome) type 240 names with things going wrong, then a
// minute of request counting. raffle: the whole raffle at real speed with the phones open (about 12 minutes). all: both.
// Truth is read from the hosted database. Not part of all.sh.
import { createRequire } from 'module';
const { chromium, webkit, devices } = createRequire(process.env.PLAYWRIGHT_FROM || import.meta.url)('playwright');

const RAW = process.env.SITE_URL || '', CODE = (process.env.OWNER_CODE || '').trim();
if (!RAW || !CODE) { console.error('Set SITE_URL and OWNER_CODE.'); process.exit(2); }
const HOST = new URL(RAW).hostname.toLowerCase().replace(/\.+$/, '');
// Every version put online also gets an address of its own, and that one uses the real names too. So only the copy called "try" is allowed, never "anything but the live address".
if (!/^(try--[a-z0-9-]+\.netlify\.app|localhost|127\.0\.0\.1)$/.test(HOST)) { console.error('Refused: this check empties whatever it is pointed at, so it only runs on a copy whose address starts with try--, or on this computer.'); process.exit(2); }
const URL_ = new URL(RAW).origin + '/', API = URL_ + 'api/';
const part = process.argv[2] || 'all';

const hide = s => String(s).split(CODE).join('***');
const T0 = Date.now(), log = (...x) => console.log(hide(`[${((Date.now() - T0) / 1000).toFixed(0)}s] ` + x.join(' ')));
let n = 0, bad = 0;
const ok = (v, t) => { n++; if (!v) { bad++; log('  FAIL', t); } return !!v; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnd = (a, b) => a + Math.random() * (b - a);
const until = async (f, ms = 20000, step = 100) => { const end = Date.now() + ms; for (;;) { try { if (await f()) return true; } catch {} if (Date.now() > end) return false; await sleep(step); } };
const spread = a => { if (!a.length) return 'none'; const s = [...a].sort((x, y) => x - y); return `middle ${Math.round(s[s.length >> 1])} ms, 95th ${Math.round(s[Math.floor(s.length * .95)])} ms, slowest ${Math.round(s.at(-1))} ms (${s.length})`; };

/* ---- the server, asked directly (the checker's own requests are not counted anywhere) ---- */
const say = async (p, body, token) => { const r = await fetch(API + p, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body) }); return { status: r.status, d: await r.json() }; };
const PIN = '482913', BOSS = { name: 'Test Boss', user: 'boss', pin: PIN };
let checker = '';
async function db() {
  const r = await say('sync', { epoch: '', since: 0, device: 'devicechecker0', now: Date.now(), batches: [] }, checker);
  if (r.status !== 200) throw new Error('checker sync ' + r.status + ' ' + r.d.why);
  const all = Object.entries(r.d.recs).filter(([, v]) => v), of = k => all.filter(([x]) => x.startsWith(k + '/')).map(([, v]) => v);
  return { people: of('people'), draws: of('draws'), team: of('team') };
}
async function empty() {
  const boss = await say('owner', { code: CODE, ...BOSS });
  if (boss.status !== 200) throw new Error('owner link refused: ' + boss.d.why);
  const w = await say('wipe', { word: 'DELETE' }, boss.d.token);
  if (w.status !== 200) throw new Error('wipe refused: ' + w.d.why);
  checker = boss.d.token;
  const now = await db(); ok(now.people.length === 0 && now.draws.length === 0 && now.team.length === 1, `emptied: ${now.people.length} names, ${now.draws.length} draws, ${now.team.length} sign-in`);
}

/* ---- browsers ---- */
const chromeArgs = ['--mute-audio', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'];
const browsers = [], all = [], errs = [];
const launch = async engine => { const b = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome', headless: true, args: chromeArgs }); browsers.push(b); return b; };

// What every page runs before the site: no sound, and a stopwatch on "Added" and on the wall.
const INIT = () => {
  for (const k of ['AudioContext', 'webkitAudioContext', 'speechSynthesis']) Object.defineProperty(window, k, { value: undefined, configurable: true });
  window.__added = []; window.__wall = []; let tap = 0, last = '', told = '', phase = '';
  addEventListener('pointerdown', e => { if (e.target.closest?.('.entry button[type=submit]')) tap = performance.now(); }, true);
  addEventListener('DOMContentLoaded', () => new MutationObserver(() => {
    const s = document.querySelector('.entry .status')?.textContent || '';
    if (s !== last) { last = s; if (s.startsWith('Added ') && tap) { window.__added.push({ text: s, ms: performance.now() - tap }); tap = 0; } }
    const t = [document.querySelector('#nm-err')?.textContent, document.querySelector('.refused')?.textContent].filter(Boolean).join(' | ');
    if (t && t !== told) { told = t; window.__told?.(t); }
    const sc = document.querySelector('.screen'), p = sc?.dataset.phase || '';
    if (p && p !== phase) { window.__wall.push({ phase: p, t: performance.now(), name: sc.querySelector('.w-name')?.textContent || '', from: sc.querySelector('.w-from')?.textContent || '' }); phase = p; }
  }).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['data-phase'] }));
};

async function device(label, { engine = 'chrome', w, state, browser } = {}) {
  const d = { label, engine, w, told: [], api: [], refused: [], bad: [], offline: false, browser: browser || await launch(engine) };
  const base = !w ? { viewport: { width: 1366, height: 768 } } : engine === 'webkit'
    ? { ...devices['iPhone 13'], viewport: { width: w, height: { 320: 478, 375: 548, 390: 654, 393: 662, 430: 742, 440: 766 }[w] } }
    : { ...devices['Pixel 7'], viewport: { width: w, height: Math.round(w * 1.85) } };
  const c = d.c = await d.browser.newContext({ ...base, storageState: state });
  await c.exposeBinding('__told', (_, t) => d.told.push(t));
  await c.addInitScript(INIT);
  const meter = async (req, failed) => {
    const url = req.url(); if (!url.startsWith(API)) return;
    const route = url.slice(API.length), at = Date.now(), m = { at, route, up: 0, down: 0, ms: 0, status: 0, batches: 0 };
    d.api.push(m);
    let sent = []; try { sent = JSON.parse(req.postData() || '{}').batches || []; } catch {}
    m.batches = sent.length;
    if (failed) { m.failed = req.failure()?.errorText || 'failed'; return; }
    try {
      const res = await req.response(); m.status = res.status(); m.ms = req.timing().responseEnd;
      const s = await req.sizes().catch(() => null); if (s) { m.up = s.requestBodySize + s.requestHeadersSize; m.down = s.responseBodySize + s.responseHeadersSize; }
      const body = await res.text(); m.body = body; let j = {}; try { j = JSON.parse(body); } catch {}
      if (m.status !== 200) d.bad.push({ at, status: m.status, route, why: j.why || body.slice(0, 80) });
      for (const r of j.refused || []) for (const b of sent) if (b.id === r.id) for (const [k, v] of b.ops) if (k.startsWith('people/') && v) d.refused.push({ name: v.name, why: r.why });
    } catch {}
  };
  c.on('requestfinished', r => meter(r, false)); c.on('requestfailed', r => meter(r, true));
  d.open = async (hash = '') => {
    const p = d.p = await c.newPage(); p.setDefaultTimeout(20000);
    p.on('pageerror', e => errs.push(`${label} PAGE ${e.message}`));
    // A request that could not be made is counted from the network side. Everything else on the console is an error.
    p.on('console', m => m.type() === 'error' && !/Failed to load resource|due to access control checks|Fetch API cannot load|WebKit encountered an internal error|network connection was lost|appears to be offline/i.test(m.text()) && errs.push(`${label} CONSOLE ${hide(m.text()).slice(0, 200)}`));
    await p.goto(URL_ + hash); return p;
  };
  all.push(d); return d;
}
const state = p => p.evaluate(async () => (await import('/js/store.js')).get());
const netOf = d => d.p.evaluate(async () => { const s = await import('/js/store.js'); return s.net(); });
const isHere = p => p.evaluate(async () => (await import('/js/store.js')).here());
const offline = async (d, on) => { d.offline = on; await d.c.setOffline(on); if (!on) await d.p.evaluate(() => dispatchEvent(new Event('online'))).catch(() => {}); };

async function signIn(d, user, pin) {
  const p = d.p; await p.waitForSelector('#u');
  if (d.w) { await p.locator('#u').tap(); await p.keyboard.type(user, { delay: 60 }); await p.locator('#p').tap(); await p.keyboard.type(pin, { delay: 60 }); await p.locator('.door .btn.main').tap(); }
  else { await p.fill('#u', user); await p.fill('#p', pin); await p.press('#p', 'Enter'); }
  await p.waitForSelector('#nm, .run', { timeout: 30000 });
}

/* ---- the team ---- */
const ENC = 'Alon Bayani Dalisay Ligaya Mayumi Tala Sinag Hiraya Marikit Kalayaan Amihan Diwa Luntian'.split(' ').map((x, i) => ({ user: x.toLowerCase(), name: 'Enc ' + x, pin: String(314200 + i) }));
const PHONES = [['webkit', 320], ['webkit', 375], ['webkit', 390], ['webkit', 393], ['webkit', 430], ['webkit', 440], ['chrome', 320], ['chrome', 360], ['chrome', 384], ['chrome', 393], ['chrome', 412], ['chrome', 440]];
async function addMember(p, m) {
  await p.fill('#tm-n', m.name); await p.fill('#tm-u', m.user); await p.fill('#tm-p', m.pin); await p.selectOption('#tm-r', m.role || 'Encoder'); await p.getByRole('button', { name: 'Add person' }).click();
  await p.locator('.people td', { hasText: new RegExp(`^${m.user}$`) }).waitFor();
}
async function setUp() {
  await empty();
  const L = await device('laptop'); await L.open('#owner-' + CODE);
  await L.p.fill('#st-n', BOSS.name); await L.p.fill('#st-u', BOSS.user); await L.p.fill('#st-p', BOSS.pin); await L.p.click('text=Create the Admin sign-in'); await L.p.waitForSelector('#nm', { timeout: 30000 });
  ok(!L.p.url().includes(CODE), 'the owner code leaves the address');
  const r = await say('in', { user: BOSS.user, pin: BOSS.pin }); checker = r.d.token; // the laptop's use of the link signed the checker out
  await L.p.getByRole('link', { name: 'Team' }).click(); await L.p.waitForSelector('#tm-n');
  await addMember(L.p, { name: 'Test Second', user: 'second', pin: PIN, role: 'Admin' });
  for (const e of ENC) await addMember(L.p, e);
  const L2 = await device('second laptop'); await L2.open(); await signIn(L2, 'second', PIN);
  const phones = [];
  for (const [i, [engine, w]] of PHONES.entries()) { const d = await device(`phone ${i} ${engine === 'webkit' ? 'Safari' : 'Chrome'} ${w}`, { engine, w }); d.i = i; d.who = ENC[i]; await d.open(); phones.push(d); }
  const t = Date.now(); await Promise.all(phones.map(d => signIn(d, d.who.user, d.who.pin)));
  log(`2 laptops and 12 phones signed in; the 12 phones at the same moment took ${Date.now() - t} ms`);
  for (const d of [L, L2]) { await d.p.evaluate(() => { location.hash = 'names'; }); await d.p.waitForSelector('#nm'); }
  return { L, L2, phones };
}

/* ---- the forms ---- */
const FIRST = 'Abito Belen Caloy Dindo Elvie Fidel Gemma Hector Imelda Jun Kaloy Lorna Marlon Nena Onyok Perla Quino Rhea Sonny Tess Ursula Vener Wilma Yoyong'.split(' ');
const LAST = 'Abellana Bacudo Catindig Dumalagan Ebarle Fuentebella Gabutan Hinlo Ilagan Jumawan Kintanar Lacsamana Magbanua Nacua Ocson Pangilinan Quiblat'.split(' ');
let serial = 0;
const newName = () => { const i = serial++; return `${FIRST[i % FIRST.length]} ${LAST[i % LAST.length]}${i >= 408 ? ' II' : ''}`; }; // 24 and 17 share no factor: 408 different names
const PER = [40, 32, 28, 24, 22, 20, 18, 14, 11, 9, 8, 8, 6]; // 240 names, uneven, at least 6 in each Purok
const GR = { BUK: 90, KAD: 65, BIN: 50, PNK: 35 };
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function makeForms() {
  const puroks = shuffle(PER.flatMap((c, i) => Array(c).fill('P' + (i + 1)))), groups = shuffle(Object.entries(GR).flatMap(([g, c]) => Array(c).fill(g)));
  return puroks.map((purok, i) => ({ name: newName(), purok, group: groups[i] }));
}

// One paper form, by touch. Gives back what the form said if it was not taken.
async function fillForm(d, x, typed = x.name) {
  const p = d.p, tap = l => l.tap({ timeout: 8000 });
  await tap(p.locator('#nm')); await p.locator('#nm').fill('', { timeout: 8000 }); await p.keyboard.type(typed, { delay: rnd(35, 75) }); await p.keyboard.press('Enter');
  const warn = await p.locator('#nm-err').innerText({ timeout: 4000 }); if (warn) return warn;
  await tap(p.locator('.pick.p button', { hasText: new RegExp(`^${x.purok}$`) })); await tap(p.locator('.pick.g button', { hasText: x.group }));
  return '';
}
const press = d => d.p.locator('.entry button[type=submit]').tap({ timeout: 8000 });
const tapped = new Map(); // name -> { at, d }
const wasOffline = new Set();
async function typeForm(d, x, typed = x.name) {
  const warn = await fillForm(d, x, typed);
  if (warn) { ok(false, `${d.label}: a new name got a warning: ${warn}`); return; }
  const before = await d.p.evaluate(() => window.__added.length);
  tapped.set(typed, { at: Date.now(), d }); if (d.offline) wasOffline.add(typed);
  await press(d);
  ok(await until(() => d.p.evaluate(b => window.__added.length > b, before), 8000, 50), `${d.label}: "Added" for ${typed}`);
  const last = await d.p.evaluate(() => window.__added.at(-1));
  if (last) { d.addedMs ||= []; d.addedMs.push(last.ms); if (d.offline) { d.offAdded ||= []; d.offAdded.push(last); } }
  await sleep(rnd(500, 1600)); // the next paper form
}
// The Encoder sees a mistake in their own typing and fixes it from the list.
async function selfFix(d, from, to) {
  const p = d.p; await p.getByRole('button', { name: 'Fix ' + from, exact: true }).tap(); await p.fill('#fx-n', to); await p.locator('dialog[open] .btn.main').tap(); await p.locator('dialog[open]').waitFor({ state: 'detached' });
}

/* ================================================================ DOORS OPEN */
const waiting = async d => (await netOf(d))?.waiting || 0;
async function doors(x) {
  const { L, L2, phones } = x, t0 = Date.now();
  await L.p.evaluate(async () => { const s = await import('/js/store.js'); window.__seen = {}; const f = S => { for (const p of S.people) window.__seen[p.name] ??= Date.now(); }; s.subscribe(f); f(s.get()); });
  const forms = makeForms(), junk = [0, 1, 2].map(i => ({ name: newName(), purok: 'P' + (i + 1), group: 'BUK', remove: true }));
  const TWINS = [[0, 7], [3, 10], [4, 11], [0, 11], [3, 7], [4, 10]], twins = forms.splice(0, 6).map((f, k) => ({ ...f, k, pair: TWINS[k], told: [] }));
  const piles = phones.map(() => []); forms.forEach((f, i) => piles[i % 12].push(f));
  junk.forEach((j, i) => piles[[0, 3, 10][i]].splice(5, 0, j));
  // Admin fixes: 5 spellings and 3 moved to another Purok. Encoders' own typing mistakes: about one form in 14.
  forms.filter((_, i) => i % 29 === 3).slice(0, 8).forEach((f, i) => { f.admin = { name: i < 5 ? f.name + ' Jr' : f.name, purok: i < 5 ? f.purok : 'P13', group: f.group }; });
  forms.filter((f, i) => i % 14 === 7 && !f.admin).forEach(f => { f.typo = true; });
  const want = new Map(); // final name -> { purok, group, by }
  const wanted = (f, who) => { if (!f.remove) want.set(f.name, { purok: f.purok, group: f.group, by: who.name }); };
  const one = async (d, f) => {
    const who = d.who;
    if (f.typo) { const wrong = f.name + 'z'; await typeForm(d, f, wrong); await sleep(rnd(400, 900)); await selfFix(d, wrong, f.name); tapped.delete(wrong); } else await typeForm(d, f);
    wanted(f, who);
  };
  // twins: both fill the form, then both press Add at once
  const meet = twins.map(() => { let go; const both = new Promise(r => { go = r; }); let n = 0; return () => { if (++n === 2) go(); return both; }; });
  const twin = async (d, t) => {
    const side = t.pair.indexOf(d.i), f = side ? { ...t, purok: 'P' + (1 + (+t.purok.slice(1)) % 13), group: t.group === 'BUK' ? 'PNK' : 'BUK' } : t;
    ok(!await fillForm(d, f), `${d.label}: twin form for ${t.name}`);
    await meet[t.k](); await press(d); t.told[side] = { d, f, who: d.who };
    await sleep(rnd(600, 1200));
  };
  const typeAll = async (d, pile) => { for (const f of pile) await one(d, f); };
  const withTwins = async d => {
    const mine = twins.filter(t => t.pair.includes(d.i)), pile = piles[d.i];
    await typeAll(d, pile.slice(0, 7)); await twin(d, mine[0]); await typeAll(d, pile.slice(7, 14)); await twin(d, mine[1]); await typeAll(d, pile.slice(14));
  };
  const cutOff = async (d, after, secs) => {
    const pile = piles[d.i]; await typeAll(d, pile.slice(0, after));
    ok(await until(async () => !await waiting(d), 25000), `${d.label}: sent before the internet goes`);
    await offline(d, true); const from = Date.now(); let i = after;
    while (i < pile.length && (Date.now() - from < secs * 1000)) await one(d, pile[i++]);
    const said = await d.p.locator('.netbar').innerText().catch(() => ''), marks = await d.p.locator('.list td.waiting').count();
    if (Date.now() - from < secs * 1000) await sleep(secs * 1000 - (Date.now() - from));
    ok(marks >= Math.min(i - after, 1), `${d.label}: cut off names say Not sent yet (${marks})`);
    ok(/No internet/.test(said), `${d.label}: the bar says No internet: ${said}`);
    await offline(d, false); const back = Date.now();
    ok(await until(async () => !await waiting(d), 40000), `${d.label}: everything sent once the internet is back`);
    log(`${d.label}: ${((back - from) / 1000).toFixed(0)} s without internet, ${i - after} names typed meanwhile, all sent ${Date.now() - back} ms after it returned`);
    await typeAll(d, pile.slice(i));
  };
  const reopened = async d => {
    const pile = piles[d.i]; await typeAll(d, pile.slice(0, 6));
    ok(await until(async () => !await waiting(d), 25000), `${d.label}: sent before closing`);
    await offline(d, true); await typeAll(d, pile.slice(6, 10));
    const kept = await d.c.storageState(); await d.c.close();
    const before = (await db()).people; ok(!pile.slice(6, 10).some(f => before.some(p => p.name === f.name)), `${d.label}: nothing had arrived when it was closed`);
    await sleep(8000);
    const e = await device(d.label + ' (opened again)', { engine: d.engine, w: d.w, state: kept, browser: d.browser }); e.i = d.i; e.who = d.who; e.addedMs = d.addedMs; phones[d.i] = e;
    await e.open(); await e.p.waitForSelector('#nm', { timeout: 30000 });
    ok(await until(async () => { const now = (await db()).people; return pile.slice(6, 10).every(f => now.some(p => p.name === (f.name))); }, 40000, 1500), `${e.label}: the 4 unsent names are sent by themselves`);
    await typeAll(e, pile.slice(10));
  };
  let newPinNow; const pinAsked = new Promise(r => { newPinNow = r; }); let pinDone; const pinSet = new Promise(r => { pinDone = r; });
  const NEWPIN = '737373';
  const newPin = async d => {
    const pile = piles[d.i]; await typeAll(d, pile.slice(0, 8)); newPinNow(); await pinSet;
    // the next form goes in at once, before this phone has heard
    let i = 8; try { await one(d, pile[i]); i++; } catch (e) { log(`${d.label}: was signed out while filling a form`); }
    ok(await until(() => d.p.locator('#u').count(), 30000), `${d.label}: goes to Sign in after the new PIN`);
    const said = (await d.p.locator('main.door').innerText()).replace(/\n/g, ' ');
    ok(/You were signed out/.test(said), `${d.label}: told why: ${said}`);
    log(`${d.label} after the new PIN shows: ${said}`);
    d.who = { ...d.who, pin: NEWPIN }; await signIn(d, d.who.user, NEWPIN);
    await typeAll(d, pile.slice(i));
  };
  const shared = async d => {
    const pile = piles[d.i], first = d.who, second = ENC[12]; await typeAll(d, pile.slice(0, 10));
    ok(await until(async () => !await waiting(d), 25000), `${d.label}: ${first.name}'s names sent`);
    await d.p.getByRole('button', { name: 'Sign out' }).tap(); await d.p.waitForSelector('#u');
    d.who = second; await signIn(d, second.user, second.pin); await typeAll(d, pile.slice(10));
    log(`${d.label}: ${first.name} signed out, ${second.name} signed in on the same phone`);
  };
  // the Admin fixes and removes on both laptops while the phones type
  const desk = async () => {
    const jobs = [...forms.filter(f => f.admin), ...junk], done = new Set(); let turn = 0;
    const asPin = (async () => {
      await pinAsked; const who = phones[5].who;
      const p = L2.p; await p.getByRole('link', { name: 'Team' }).click(); await p.getByRole('button', { name: 'New PIN for ' + who.name }).click();
      await p.fill('#np', NEWPIN); await p.locator('dialog[open] .btn.main').click(); await p.locator('dialog[open]').waitFor({ state: 'detached' });
      pinDone(); await p.getByRole('link', { name: 'Names' }).click(); await p.waitForSelector('#nm'); log('Admin (second laptop) gave ' + who.name + ' a new PIN');
    })();
    const end = Date.now() + 6 * 60000;
    while (done.size < jobs.length && Date.now() < end) {
      const here = await L.p.evaluate(() => Object.keys(window.__seen));
      const f = jobs.find(f => !done.has(f) && here.includes(f.name) && want.has(f.name) !== !!f.remove);
      if (!f) { await sleep(500); continue; }
      const d = turn++ % 3 === 2 ? L2 : L; if (d === L2) await asPin; const p = d.p;
      await p.fill('input[type=search]', f.name);
      if (f.remove) { await p.getByRole('button', { name: 'Remove ' + f.name, exact: true }).click(); await p.locator('dialog[open] button[value=yes]').click(); }
      else {
        await p.getByRole('button', { name: 'Fix ' + f.name, exact: true }).click(); await p.fill('#fx-n', f.admin.name); await p.selectOption('#fx-p', f.admin.purok); await p.locator('dialog[open] .btn.main').click();
        const was = want.get(f.name); want.delete(f.name); want.set(f.admin.name, { ...was, purok: f.admin.purok, group: f.admin.group });
      }
      await p.locator('dialog[open]').waitFor({ state: 'detached' }); await p.fill('input[type=search]', ''); done.add(f);
      await sleep(rnd(2000, 5000));
    }
    ok(done.size === jobs.length, `Admin did ${done.size} of ${jobs.length} fixes and removals`);
    await asPin;
  };
  const role = i => (i === 1 ? cutOff(phones[1], 6, 25) : i === 6 ? cutOff(phones[6], 8, 32) : i === 8 ? cutOff(phones[8], 4, 40) : i === 2 ? reopened(phones[2]) : i === 5 ? newPin(phones[5]) : i === 9 ? shared(phones[9]) : withTwins(phones[i]));
  const t1 = Date.now();
  await Promise.all([desk(), ...phones.map((_, i) => role(i).catch(e => { ok(false, `${phones[i].label} stopped: ${hide(e.message).split('\n').slice(0, 3).join(' ')}`); }))]);
  const typedAt = Date.now();
  log(`typing finished after ${((typedAt - t1) / 1000).toFixed(0)} s`);
  ok(await until(async () => { for (const d of phones) if (await waiting(d)) return false; return true; }, 45000, 500), 'every phone has sent everything');

  /* ---- the books ---- */
  const truth = await db(), got = truth.people, names = got.map(p => p.name);
  for (const t of twins) {
    const rows = got.filter(p => p.name === t.name); ok(rows.length === 1, `twin ${t.name} saved once (${rows.length})`); if (!rows[0]) continue;
    const win = t.told.find(s => s && s.who.name === rows[0].by), lose = t.told.find(s => s && s.who.name !== rows[0].by);
    if (!ok(win && lose, `twin ${t.name}: saved by ${rows[0].by}`)) continue;
    want.set(t.name, { purok: win.f.purok, group: win.f.group, by: win.who.name });
    const shown = lose.d.told.join(' ');
    ok(shown.includes(t.name) && /Already on the list/.test(shown), `twin ${t.name}: ${lose.d.label} was shown it was not saved`);
  }
  ok(new Set(names.map(s => s.toLowerCase())).size === names.length, 'no name twice');
  const missing = [...want.keys()].filter(s => !names.includes(s)), surplus = names.filter(s => !want.has(s));
  ok(!missing.length, 'missing from the database: ' + missing.join(', ')); ok(!surplus.length, 'in the database but should not be: ' + surplus.join(', '));
  const wrong = got.filter(p => { const w = want.get(p.name); return w && (w.purok !== p.purok || w.group !== p.group || w.by !== p.by); });
  ok(!wrong.length, 'wrong Purok, Group or added by: ' + wrong.slice(0, 8).map(p => `${p.name}: ${p.purok} ${p.group} ${p.by}, wanted ${Object.values(want.get(p.name)).join(' ')}`).join('; '));
  const per = PER.map((_, i) => got.filter(p => p.purok === 'P' + (i + 1)).length), grp = Object.keys(GR).map(g => got.filter(p => p.group === g).length);
  log(`database: ${got.length} names (wanted 240); per Purok ${per.join(' ')}; per Group ${grp.join(' ')}`);
  ok(got.length === 240 && Math.min(...per) >= 6, '240 names, at least 6 in every Purok');
  let refusedAll = 0;
  for (const d of all) for (const r of d.refused) { refusedAll++; const shown = d.told.join(' '); ok(shown.includes(r.name) && shown.includes(r.why.slice(0, 30)), `${d.label}: refused "${r.name}" (${r.why}) was shown`); }
  log(`server refused ${refusedAll} names; each checked against what that phone showed`);
  for (const d of [L, L2]) { await d.p.evaluate(() => { location.hash = 'names'; }); await d.p.waitForSelector('.count b'); await d.p.fill('input[type=search]', ''); }
  const screens = [L, L2, ...phones], count = async d => +(await d.p.locator('.count b').innerText()).replace(/,/g, '');
  const tc = Date.now(), agree = await until(async () => { for (const d of screens) if (await count(d) !== got.length) return false; return true; }, 30000, 500);
  const counts = await Promise.all(screens.map(count));
  ok(agree, 'counts on 14 screens: ' + counts.join(' '));
  log(`counts on 14 screens: ${[...new Set(counts)].join(' ')} (all agreed within ${Date.now() - tc} ms of the check starting)`);

  /* ---- timings ---- */
  const added = phones.flatMap(d => d.addedMs || []);
  log(`"Added" after the tap, all phones: ${spread(added)}`);
  for (const e of ['webkit', 'chrome']) log(`  ${e}: ${spread(phones.filter(d => d.engine === e).flatMap(d => d.addedMs || []))}`);
  log(`"Added" while the phone had no internet: ${spread(all.flatMap(d => d.offAdded || []).map(a => a.ms))}; said "Not sent yet": ${all.flatMap(d => d.offAdded || []).filter(a => /Not sent yet/.test(a.text)).length} of ${all.flatMap(d => d.offAdded || []).length}`);
  const seen = await L.p.evaluate(() => window.__seen), lag = [...tapped].filter(([name]) => !wasOffline.has(name) && seen[name]).map(([name, v]) => seen[name] - v.at);
  log(`tap to name on the laptop (phone online): ${spread(lag)}`);
  const api = all.flatMap(d => d.api), codes = {}; for (const m of api) { const k = m.failed ? 'no connection' : m.status; codes[k] = (codes[k] || 0) + 1; }
  log(`answers from /api/ during doors: ${JSON.stringify(codes)}`);
  log(`"busy" (503) answers: ${api.filter(m => m.status === 503).length}; "Something went wrong" (500): ${api.filter(m => m.status === 500).length}; other 5xx: ${api.filter(m => m.status > 500 && m.status !== 503).length}`);
  const odd = all.flatMap(d => d.bad.map(b => `${d.label}: ${b.status} ${b.route} ${b.why}`)); if (odd.length) log('answers that were not 200:', odd.slice(0, 20).join(' | '));
  const failedOn = all.filter(d => d.api.some(m => m.failed)).map(d => `${d.label} ${d.api.filter(m => m.failed).length}`); log('requests with no answer, by device:', failedOn.join(', ') || 'none');
  log(`round trip of a request that saved names: ${spread(api.filter(m => m.status === 200 && m.batches).map(m => m.ms))}`);
  log(`round trip of a request asking for news: ${spread(api.filter(m => m.status === 200 && !m.batches && m.route === 'sync').map(m => m.ms))}`);

  /* ---- cost: what one phone and one laptop ask for, per minute ---- */
  const rate = (d, from, to) => { const m = d.api.filter(a => a.at >= from && a.at < to), min = (to - from) / 60000; const sum = f => m.reduce((a, x) => a + x[f], 0); return `${(m.length / min).toFixed(1)} requests, ${(sum('up') / min / 1024).toFixed(1)} KB up, ${(sum('down') / min / 1024).toFixed(1)} KB down per minute; answer ${m.length ? (sum('down') / m.length).toFixed(0) : 0} B each; time ${m.length ? (sum('ms') / m.length).toFixed(0) : 0} ms each`; };
  log('COST typing, all of doors:');
  for (const i of [0, 3, 4, 7, 10, 11]) { const d = phones[i], mine = [...tapped.values()].filter(v => v.d === d).map(v => v.at); log(`  ${d.label}: ${rate(d, Math.min(...mine), Math.max(...mine))}`); }
  log(`  laptop (Admin, fixing): ${rate(L, t1, typedAt)}`);
  // one minute: some visible and left alone, some with the screen off
  const off = [phones[0], phones[7], L], idle = [phones[3], phones[10], L2];
  const screen = (d, v) => d.p.evaluate(v => { Object.defineProperty(document, 'visibilityState', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, v);
  for (const d of idle) await d.p.locator('.count').click(); // touched, so not yet on the slow pace
  for (const d of off) await screen(d, 'hidden');
  await sleep(2000); const a = Date.now(); await sleep(60000); const b = Date.now();
  log('COST idle, page showing, touched under 5 minutes ago:'); for (const d of idle) log(`  ${d.label}: ${rate(d, a, b)}`);
  log('COST screen off (page hidden):'); for (const d of off) log(`  ${d.label}: ${rate(d, a, b)}`);
  for (const d of off) await screen(d, 'visible');
  await sleep(1500);
  log(`doors took ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  return { rate };
}

/* ================================================================ THE RAFFLE, AT REAL SPEED */
async function seed() { // for "raffle" alone: the same spread of names, put in directly
  const ops = makeForms().map((f, i) => { const id = 'seed' + String(i).padStart(12, '0'); return ['people/' + id, { id, ...f, at: Date.now() }]; });
  const r = await say('sync', { epoch: '', since: 0, device: 'devicechecker0', now: Date.now(), batches: [{ id: 'seedbatch' + Date.now(), at: Date.now(), note: 'Added', ops }] }, checker);
  ok(r.status === 200 && !r.d.refused.length, 'seeded 240 names');
}
async function raffle(x) {
  const { L, L2, phones } = x, t0 = Date.now();
  let P = L.p;
  for (const d of [L, L2]) { await d.p.evaluate(() => { location.hash = 'names'; }); await d.p.waitForSelector('.count b'); }
  ok(await until(async () => (await state(P)).people.length === 240, 30000), 'the laptop has all 240 names');
  await P.getByRole('button', { name: 'Close the list' }).click(); await P.locator('dialog[open] button[value=yes]').click();
  ok(await until(async () => (await state(L2.p)).event.closed, 30000), 'the list is closed');
  ok(await until(async () => (await state(phones[0].p)).event.closed, 30000), 'a phone hears the list is closed');
  for (const d of [L, L2]) { await d.p.evaluate(() => { location.hash = 'run'; }); await d.p.waitForSelector('.run .big .main'); }
  const key = async (p, loc) => { await loc.focus(); await p.keyboard.press('Enter'); };
  const blur = p => p.evaluate(() => document.activeElement?.blur());
  const full = async () => { await key(L.p, L.p.getByRole('button', { name: 'Present full screen' })); await sleep(500); await blur(L.p); log('full screen:', await L.p.evaluate(() => (document.fullscreenElement ? 'on' : 'refused by the headless browser, stage fills the window'))); };
  await full();

  const S = () => state(P), phaseIs = (w, ms = 15000) => until(async () => (await S()).live.phase === w, ms, 80);
  const KEYS = [' ', 'ArrowRight', 'PageDown']; let k = 0;
  // Always a short wait first: a press within 600 ms of a change made any other way is ignored by the site.
  const hit = async name => { await sleep(750); await P.keyboard.press(name || KEYS[k++ % 3]); };
  const finished = new Map(), wallNames = new Map(), spins = []; let localChecks = 0; const localLeaks = [];
  const given = (s, c) => s.draws.filter(d => d.cat === c && d.status === 'given').length;
  async function draw(outcome = 'present') {
    let s = await S();
    if (['given', 'missed'].includes(s.live.phase)) { await hit(); ok(await until(async () => ['ready', 'standby'].includes((await S()).live.phase), 8000), 'on to the next name'); s = await S(); }
    if (s.live.phase === 'standby') { await hit(); ok(await phaseIs('ready', 8000), 'the round opens'); s = await S(); }
    const cat = s.live.cat;
    if (cat !== 'minor') ok(given(s, 'minor') === 26, `${cat} only after Minor is finished (${given(s, 'minor')})`);
    if (cat === 'grand') ok(given(s, 'major') === 26, `Grand only after Major is finished (${given(s, 'major')})`);
    const seenWall = await P.evaluate(() => window.__wall.length);
    await sleep(300); await hit(); ok(await phaseIs('run', 8000), 'spinning');
    const id = (await S()).live.draw;
    ok(!await P.locator('.screen .w-name').count(), 'no name on the wall while it spins');
    ok(await phaseIs('called', 12000), 'the wall stops');
    ok(await until(async () => (await S()).live.until > 0, 8000, 80), 'the claim timer starts');
    s = await S(); const d = s.draws.find(z => z.id === id), w = s.people.find(p => p.id === d?.person);
    const wall = await P.evaluate(n => window.__wall.slice(n), seenWall), run = wall.find(e => e.phase === 'run'), called = wall.find(e => e.phase === 'called');
    if (run && called) spins.push(called.t - run.t); else ok(false, 'the spin was seen on the wall');
    ok(called && w && called.name === w.name && called.from.includes(w.group) && called.from.includes(w.purok.slice(1)), `the wall says ${called?.name} (${called?.from}), the record ${w?.name} ${w?.purok} ${w?.group}`);
    wallNames.set(id, called?.name);
    // while the claim is running, no phone holds anything about this draw
    const held = await Promise.all(phones.map(ph => ph.p.evaluate(id => Object.entries(localStorage).concat(Object.entries(sessionStorage)).some(([, v]) => v.includes(id)) || document.body.innerHTML.includes(id), id)));
    localChecks += held.length; held.forEach((h, i) => h && localLeaks.push(`${phones[i].label} held draw ${id} during its claim`));
    await sleep(500);
    const rec = { id, cat, name: w?.name, person: w?.id };
    // The site ignores a press for 600 ms after the timer moved the raffle by itself (spec 4.3), so this one waits.
    if (outcome === 'timeout') { finished.set(id, s.live.until); ok(await phaseIs('missed', 35000), 'the timer running out means missed'); await sleep(900); }
    else { finished.set(id, Date.now()); await hit(outcome === 'present' ? 'Enter' : 'n'); ok(await phaseIs(outcome === 'present' ? 'given' : 'missed', 6000), outcome === 'present' ? 'Enter gives the prize' : 'N means not here'); }
    return rec;
  }
  const left = async c => { const s = await S(), pr = s.prizes.find(p => p.id === c); return Object.values(pr.count).reduce((a, z) => a + z, 0) - s.draws.filter(d => d.cat === c && d.status !== 'missed').length; };
  const strip = async re => { await sleep(800); await key(P, P.locator('button:visible', { hasText: re }).first()); };

  /* Minor: a miss with N, a timer run out, a Put back, a Change to given */
  let i = 0, putBack = null, late = null;
  while (await left('minor') > 0 && i < 40) {
    i++;
    if (i === 3) await draw('nothere');
    else if (i === 6) await draw('timeout');
    else if (i === 9) {
      putBack = await draw(); await strip(/^Put back$/); await key(P, P.locator('dialog[open] button[value=yes]')); ok(await phaseIs('standby', 8000), 'Put back: the stage goes to the event name');
      ok(await until(async () => !(await db()).draws.some(d => d.id === putBack.id), 15000, 1000), 'Put back: gone from the database'); await blur(P);
    } else if (i === 12) {
      late = await draw('nothere'); await strip(/^Change to given$/); ok(await phaseIs('given', 8000), 'Change to given');
      ok(await until(async () => (await db()).draws.find(d => d.id === late.id)?.status === 'given', 15000, 1000), 'Change to given: saved'); await blur(P);
    } else await draw();
  }
  log(`Minor done, ${i} draws`);
  /* Major: 60 seconds without internet in the middle, and one miss */
  let j = 0, cut = 0, offDraws = 0;
  while (await left('major') > 0 && j < 40) {
    j++;
    if (j === 8) { ok(await until(async () => !await waiting(L), 20000), 'all sent before the internet goes'); await offline(L, true); cut = Date.now(); log('laptop: internet off'); }
    await draw(j === 10 ? 'nothere' : 'present');
    if (L.offline) offDraws++;
    if (L.offline && (Date.now() - cut >= 60000 || await left('major') === 0)) {
      if (Date.now() - cut < 60000) await sleep(60000 - (Date.now() - cut));
      const behind = (await db()).draws.length, mine = (await S()).draws.length, off = (await netOf(L));
      ok(behind < mine, `cut off: the laptop is ahead (${mine} against ${behind})`);
      await offline(L, false); const back = Date.now();
      ok(await until(async () => (await db()).draws.length === (await S()).draws.length, 40000, 500), 'the database has every draw made while cut off');
      log(`internet back after ${((back - cut) / 1000).toFixed(0)} s: ${offDraws} draws made without it, ${off.waiting} changes waiting, all in the database ${Date.now() - back} ms later`);
    }
  }
  if (L.offline) await offline(L, false);
  log(`Major done, ${j} draws`);
  /* Grand: a miss, and the second laptop takes the presenting over once and gives it back */
  // Present full screen while the other laptop presents: it asks first
  const takeStage = async p => { await p.bringToFront(); await key(p, p.getByRole('button', { name: 'Present full screen' })); await key(p, p.locator('dialog[open] button', { hasText: 'Present from here' })); await sleep(500); await blur(p); };
  const unstage = async p => { await blur(p); await p.keyboard.press('Escape'); ok(await until(async () => !await p.locator('.frame .bar').count(), 4000), 'Esc leaves full screen'); };
  const elsewhere = p => until(async () => /is presenting on another device/.test(await p.locator('.run .keys.sound').textContent()), 20000);
  let g = 0;
  while (await left('grand') > 0 && g < 25) {
    g++;
    if (g === 6) {
      await hit(); await until(async () => (await S()).live.phase === 'ready', 8000);
      ok(await elsewhere(L2.p), 'the second laptop says the first one is presenting');
      await takeStage(L2.p);
      ok(await until(() => isHere(L2.p), 15000), 'the second laptop presents');
      ok(await until(async () => !await isHere(P), 20000), 'the first laptop hears');
      P = L2.p; const r = await draw(); P = L.p;
      ok(await until(async () => (await S()).live.draw === r.id && (await S()).live.phase === 'given', 15000), 'the first laptop shows the draw made on the second');
      await unstage(L.p); ok(await elsewhere(L.p), 'the first laptop says the second one is presenting');
      await takeStage(L.p);
      ok(await until(() => isHere(L.p), 15000), 'the first laptop has it back');
      ok(await until(async () => !await isHere(L2.p), 20000), 'the second laptop hears'); await unstage(L2.p);
      log('second laptop took over, drew one, and gave it back');
    } else await draw(g === 3 ? 'nothere' : 'present');
  }
  log(`Grand done, ${g} draws`);
  /* one comes back, Wild Card, General draw */
  const leave = async () => { await sleep(800); await P.keyboard.press('Escape'); await until(() => P.evaluate(() => !document.fullscreenElement), 4000); };
  await leave(); await key(P, P.locator('.top nav a', { hasText: 'Winners' })); await P.waitForSelector('.winners tbody tr');
  await key(P, P.getByRole('button', { name: 'Back in the hall' }).first()); ok(await until(async () => (await db()).draws.filter(d => d.back).length === 1, 15000, 1000), 'back in the hall is saved');
  await key(P, P.locator('.top nav a', { hasText: 'Run the raffle' })); await P.waitForSelector('.run .big .main');
  for (const label of ['Wild Card', 'General draw']) {
    await leave(); await key(P, P.locator('.extras button', { hasText: label })); ok(await phaseIs('ready', 8000), 'ready: ' + label); await blur(P); await full(); await draw();
  }
  log('Wild Card and General drawn');
  ok(await until(async () => !await waiting(L), 30000), 'everything sent');

  /* ---- the books ---- */
  await sleep(6000);
  const t = await db(), who = new Map(t.people.map(p => [p.id, p])), ds = t.draws, givenOf = c => ds.filter(d => d.cat === c && d.status === 'given');
  const per = (c, f, keys) => keys.map(z => givenOf(c).filter(d => who.get(d.person)[f] === z).length);
  const PU = PER.map((_, i) => 'P' + (i + 1)), mi = per('minor', 'purok', PU), ma = per('major', 'purok', PU), gr = per('grand', 'purok', PU);
  log(`Minor per Purok ${mi.join('')} | Major per Purok ${ma.join('')} | Grand per Purok ${gr.join('')} | draws ${ds.length}, missed ${ds.filter(d => d.status === 'missed').length}, spins ${spins.length}`);
  ok(mi.every(z => z === 2), 'every Purok exactly 2 Minor'); ok(ma.every(z => z === 2), 'every Purok exactly 2 Major'); ok(gr.every(z => z === 1), 'every Purok exactly 1 Grand'); ok(givenOf('grand').length === 13, `13 Grand in all (${givenOf('grand').length})`);
  const gd = ds.filter(d => d.cat === 'grand').sort((a, b) => a.at - b.at), lost = gd.filter(d => d.status === 'missed');
  ok(gd.every(d => d.key === who.get(d.person).purok), 'every Grand draw is for the Purok of the name drawn');
  ok(lost.length && lost.every(m => gd.some(d => d.status === 'given' && d.key === m.key && d.at > m.at)), 'a missed Grand is drawn again from the same Purok: ' + lost.map(d => d.key));
  const winners = ds.filter(d => d.status === 'given').map(d => d.person);
  ok(new Set(winners).size === winners.length, `nobody wins twice (${winners.length} prizes, ${new Set(winners).size} people)`);
  ok(givenOf('wild').length === 1 && givenOf('general').length === 1, 'one Wild Card and one General draw');
  const at = c => ds.filter(d => d.cat === c).map(d => d.at);
  ok(Math.max(...at('minor')) < Math.min(...at('major')) && Math.max(...at('major')) < Math.min(...at('grand')), 'database times: Minor all before Major, Major all before Grand');
  for (const d of ds) ok(wallNames.get(d.id) === who.get(d.person)?.name, `draw ${d.cat}: the wall said ${wallNames.get(d.id)}, the database says ${who.get(d.person)?.name}`);
  const line = d => `${d.id} ${d.person} ${d.cat} ${d.key} ${d.status} ${!!d.back}`, mine = (await S()).draws;
  ok(mine.map(line).sort().join('\n') === ds.map(line).sort().join('\n'), `database equals the laptop (${ds.length} and ${mine.length} draws)`);
  const people = l => l.map(p => `${p.id} ${p.name} ${p.purok} ${p.group}`).sort().join('\n');
  ok(people((await S()).people) === people(t.people), 'database and laptop agree on the names');
  log(`spin, from the wall starting to the wall stopping: ${spread(spins)}; shortest ${Math.round(Math.min(...spins))} ms`);
  ok(spins.every(z => z > 4900 && z < 5500), 'every spin is 5 seconds (4.9 to 5.5)');
  // everything the server ever sent to a phone
  const leaks = []; let answers = 0;
  for (const d of phones) for (const m of d.api) {
    if (m.at < t0 || !m.body) continue; answers++;
    const recs = JSON.parse(m.body).recs || {};
    if (Object.keys(recs).some(z => z === 'live' || z === 'desk' || z.startsWith('log/') || z.startsWith('team/'))) leaks.push(`${d.label}: was sent ${Object.keys(recs).join(' ')}`);
    for (const [id, end] of finished) if (m.at < end && m.body.includes(id)) leaks.push(`${d.label}: had draw ${id} ${end - m.at} ms before it was finished`);
    for (const v of Object.values(recs)) if (v && v.status === 'called') leaks.push(`${d.label}: was sent a draw still being called`);
  }
  ok(!leaks.length && !localLeaks.length, 'a phone held something about an unfinished draw: ' + [...leaks, ...localLeaks].slice(0, 5).join(' | '));
  ok(phones.every(d => d.api.some(m => m.at > Date.now() - 60000 && m.status === 200)), 'all 12 phones were still asking at the end');
  log(`phones checked: ${answers} server answers and ${localChecks} looks at phone storage during claims; finished draws on a phone at the end: ${(await state(phones[0].p)).draws.length}`);
  const api = all.flatMap(d => d.api).filter(m => m.at >= t0);
  const codes = {}; for (const m of api) { const z = m.failed ? 'no connection' : m.status; codes[z] = (codes[z] || 0) + 1; }
  log(`answers from /api/ during the raffle: ${JSON.stringify(codes)}; round trip: ${spread(api.filter(m => m.status === 200).map(m => m.ms))}`);
  const odd = all.flatMap(d => d.bad.filter(b => b.at >= t0).map(b => `${d.label}: ${b.status} ${b.route} ${b.why}`)); if (odd.length) log('answers that were not 200:', odd.slice(0, 20).join(' | '));
  const min = (Date.now() - t0) / 60000, rate = (d, from, to) => { const m = d.api.filter(a => a.at >= from && a.at < to), M = (to - from) / 60000, sum = f => m.reduce((a, z) => a + z[f], 0); return `${(m.length / M).toFixed(1)} requests, ${(sum('up') / M / 1024).toFixed(1)} KB up, ${(sum('down') / M / 1024).toFixed(1)} KB down per minute; time ${m.length ? (sum('ms') / m.length).toFixed(0) : 0} ms each`; };
  log(`raffle took ${min.toFixed(1)} minutes`);
  log('COST during the raffle:');
  log(`  laptop running it, whole raffle: ${rate(L, t0, Date.now())}`);
  log(`  second laptop on the Run page, watching: ${rate(L2, t0, Date.now())}`);
  const slow0 = t0 + 6 * 60000; if (Date.now() > slow0 + 60000) for (const i of [0, 7]) log(`  ${phones[i].label}, left alone over 5 minutes: ${rate(phones[i], slow0, Date.now())}`);
}

/* ================================================================ */
let finishing = false;
const finish = async () => {
  if (finishing) return; finishing = true;
  try { await Promise.race([Promise.all(browsers.map(b => b.close())), sleep(8000)]); } catch {}
  try { const r = await say('owner', { code: CODE, ...BOSS }); if (r.status !== 200) throw new Error(r.d.why); checker = r.d.token; await empty(); const last = await say('owner', { code: CODE, ...BOSS, pin: String(100000 + Math.floor(Math.random() * 900000)) }); ok(last.status === 200, 'the leftover Test Boss gets a PIN nobody knows'); log('the test copy is empty again'); } catch (e) { ok(false, 'could not empty the test copy: ' + e.message); }
  const u = [...new Set(errs)];
  console.log(hide(`many-encoders ${part}: ${n - bad}/${n} pass; ${u.length ? 'PAGE/CONSOLE ERRORS ' + u.slice(0, 20).join(' | ') : `no page or console errors on ${all.length} devices`} (${((Date.now() - T0) / 1000).toFixed(0)}s)`));
  process.exit(bad || u.length ? 1 : 0);
};
// Stopped by hand: stop at once. A half-stopped run would go on and empty the copy under the next one.
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130));
setTimeout(() => { ok(false, 'took longer than 30 minutes'); finish(); }, 30 * 60000).unref();
process.on('unhandledRejection', e => { ok(false, 'stopped: ' + hide(e?.message || e).slice(0, 400)); finish(); });
try {
  if (part !== 'wipe') {
    const x = await setUp();
    if (part === 'all' || part === 'doors') await doors(x);
    if (part === 'raffle') await seed();
    if (part === 'all' || part === 'raffle') await raffle(x);
  }
} catch (e) { ok(false, 'stopped: ' + hide(e.stack || e.message).split('\n').slice(0, 6).join(' ')); }
await finish();
