// Changing the numbers on the Prizes page, with real presses: on a laptop and on a phone, then a small raffle with odd numbers played to
// the end, with numbers changed on the way. The Grand Prize goes by Purok like Minor and Major. Run: node tests/browser/prizes.mjs
import { addNames } from '../names.mjs';
import { chromium } from 'playwright'; import fs from 'fs'; import os from 'os'; import path from 'path'; import { start, OWNER } from '../../server/local.mjs'; import { build } from '../../server/build.mjs';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yes-prizes-')); process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const dir = await build({ url: 'http://localhost', out: tmp }), PIN = '482913', errs = [], sites = [];
const b = await chromium.launch({ channel: 'chrome', args: ['--mute-audio', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
let n = 0, bad = 0; const ok = (x, t) => { n++; if (!x) { bad++; console.log('  FAIL', t); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PUROKS = Array.from({ length: 13 }, (_, i) => 'P' + (i + 1)), ROUNDS = ['minor', 'major', 'grand'];
const LABEL = { minor: 'Minor Prize', major: 'Major Prize', grand: 'Grand Prize' };

const st = (p, code) => p.evaluate(async code => new Function('st', 'game', 'R', 'return ' + code)(await import('/js/store.js'), await import('/js/game.js'), await import('/js/rules.js')), code);
const until = async (p, code, ms = 15000) => { const end = Date.now() + ms; while (!await st(p, code)) { if (Date.now() > end) throw new Error('never happened: ' + code); await sleep(50); } };
// the same, for what a page shows: waits, then says what it showed instead
const shows = async (p, sel, want, say, ms = 12000) => { const end = Date.now() + ms; let got = ''; for (;;) { got = (await p.locator(sel).first().textContent({ timeout: 1000 }).catch(() => '')).trim(); if (got === want || Date.now() > end) break; await sleep(80); } ok(got === want, `${say}: wanted "${want}", shows "${got}"`); };

async function open(site, hash, phone) {
  const c = await b.newContext(phone ? { viewport: { width: 390, height: 763 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' } : { viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' });
  await c.addInitScript(() => {
    Object.defineProperty(window, 'speechSynthesis', { value: undefined });
    // only the spin's own wait is shortened (5 s, or 6.5 s when another Admin is watching), unless a check wants a real one
    const real = window.setTimeout.bind(window); window.setTimeout = (f, ms, ...a) => real(f, !window.__slow && (ms === 5000 || ms === 6500) ? 250 : ms, ...a);
  });
  const p = await c.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => errs.push(e.message)); p.phone = phone;
  await p.goto(site.url + hash); return p;
}
const press = (p, loc) => (p.phone ? loc.tap() : loc.click());
const signIn = async (p, user) => { await p.fill('#u', user); await p.fill('#p', PIN); await press(p, p.locator('.btn.main')); await p.waitForSelector('#u', { state: 'detached' }); };
const goto = async (p, page, sel) => { await p.evaluate(h => { location.hash = h; }, page); await p.waitForSelector(sel); };
// A number typed into its box, the way a person does it.
// (the old number is marked with selectText: on the emulated phone, select-all pressed right after a tap sometimes did nothing)
const fillIn = async (p, id, v) => { const f = p.locator('#n-' + id); await press(p, f); await f.selectText(); await p.keyboard.type(String(v)); };
const type = async (p, id, v) => { await fillIn(p, id, v); await p.keyboard.press('Enter'); };
const inAll = async (p, cat) => +await p.locator(`.prizes [data-cat=${cat}] .total b`).textContent();
const canLine = (p, cat) => p.locator(`.prizes [data-cat=${cat}] .left`).textContent();
const saved = site => Object.fromEntries((site.db.look().recs.prizes?.v || []).filter(x => x.count).map(x => [x.id, x.count]));

// A raffle of its own: a server, the phone that made the first Admin and put 10 names in each Purok, and a second Admin.
async function raffle() {
  const site = await start({ dir, wait: 60 }); sites.push(site);
  const phone = await open(site, '#owner-' + OWNER, true);
  await phone.fill('#st-n', 'Boss'); await phone.fill('#st-u', 'boss'); await phone.fill('#st-p', PIN); await phone.press('#st-p', 'Enter'); await phone.waitForSelector('#nm');
  ok(await st(phone, `st.addMember(${JSON.stringify({ name: 'Second', user: 'two', role: 'Admin', pin: PIN })})`) === '', 'a second Admin is added');
  await addNames(phone); await until(phone, '!st.net().waiting && st.get().people.length === 130');
  const lap = await open(site, '#signin', false); await signIn(lap, 'two');
  return { site, phone, lap };
}

/* ================ the numbers themselves, on a laptop and on a phone, with the raffle screen open ================ */
async function numbers() {
  const { site, phone, lap } = await raffle();
  const sc = await open(site, '#signin', false); await signIn(sc, 'boss'); const screen = await sc.context().newPage(); screen.setDefaultTimeout(12000); screen.on('pageerror', e => errs.push(e.message)); await screen.goto(site.url + '#screen'); await sc.close(); await screen.waitForSelector('.screenpage .screen');
  await goto(lap, 'prizes', '#n-grand-P13'); await goto(phone, 'prizes', '#n-grand-P13');
  for (const [p, who] of [[lap, 'laptop'], [phone, 'phone']]) {
    ok(await p.locator('.prizes [data-cat=grand] input').count() === 13 && (await p.locator('.prizes [data-cat=grand] input').evaluateAll(l => l.map(i => i.id + ' ' + i.value + ' ' + i.max))).join() === PUROKS.map(k => `n-grand-${k} 1 50`).join(), `${who}: the Grand Prize has one box for each Purok, 1 in each, at most 50`);
    ok((await Promise.all(ROUNDS.map(c => inAll(p, c)))).join() === '26,26,13', `${who}: 26, 26 and 13 in all`);
    for (const c of ROUNDS) ok(await canLine(p, c) === '0 given, 130 names can win', `${who}, ${c}: ${await canLine(p, c)}`);
  }
  // laptop presses, the phone watches
  for (const [cat, k, v, sum] of [['minor', 'P1', 3, 27], ['major', 'P2', 4, 28], ['grand', 'P3', 3, 15]]) { await type(lap, `${cat}-${k}`, v); ok(await inAll(lap, cat) === sum, `laptop: ${cat} in all is ${await inAll(lap, cat)} at once, wanted ${sum}`); }
  await until(phone, "R.total(st.get(), 'grand', 'P3') === 3");
  ok(await phone.inputValue('#n-minor-P1') === '3' && await phone.inputValue('#n-major-P2') === '4' && await phone.inputValue('#n-grand-P3') === '3' && (await Promise.all(ROUNDS.map(c => inAll(phone, c)))).join() === '27,28,15', 'the phone shows the laptop\'s numbers without a reload');
  // phone taps: a Purok at 0 takes its names out
  for (const [cat, k, sum] of [['minor', 'P4', 25], ['major', 'P5', 26], ['grand', 'P6', 14]]) {
    await type(phone, `${cat}-${k}`, 0); ok(await inAll(phone, cat) === sum, `phone: ${cat} in all is ${await inAll(phone, cat)} at once, wanted ${sum}`);
    ok(await canLine(phone, cat) === '0 given, 120 names can win', `phone: ${cat} with ${k} at 0: ${await canLine(phone, cat)}`);
    ok(await st(phone, `R.pool(st.get(), '${cat}').length === 120 && !R.pool(st.get(), '${cat}').some(p => p.purok === '${k}')`), `${k} is out of the ${cat} draw`);
  }
  await until(lap, "R.total(st.get(), 'grand', 'P6') === 0");
  ok(await lap.inputValue('#n-grand-P6') === '0' && (await Promise.all(ROUNDS.map(c => inAll(lap, c)))).join() === '25,26,14', 'the laptop shows the phone\'s numbers without a reload');
  for (const c of ROUNDS) ok(await canLine(lap, c) === '0 given, 120 names can win', `laptop, ${c}: ${await canLine(lap, c)}`);
  // the edges
  // 50 is also more than P7 has names, so the message says both
  await type(lap, 'grand-P7', 60); ok(await lap.inputValue('#n-grand-P7') === '50' && (await lap.locator('.toast').textContent()) === 'The most is 50. P7 has 10 names and needs 54 to win every Minor, Major and Grand Prize.', '60 becomes 50, and it says P7 has too few names: ' + await lap.locator('.toast').textContent());
  await type(lap, 'grand-P7', -1); ok(await lap.inputValue('#n-grand-P7') === '0', 'under 0 becomes 0'); await type(lap, 'grand-P7', 1);
  await type(lap, 'minor-P8', 8); ok((await lap.locator('.toast').textContent()) === 'P8 has 10 names and needs 11 to win every Minor, Major and Grand Prize.', 'raised past its names, it says so: ' + await lap.locator('.toast').textContent()); await type(lap, 'minor-P8', 2);
  // two Admins, two different numbers, the same moment
  await until(phone, "R.total(st.get(), 'minor', 'P8') === 2 && !st.net().waiting");
  const both = [[lap, 'major-P8', 5], [phone, 'major-P9', 4]];
  for (const [p, id, v] of both) await fillIn(p, id, v);
  await Promise.all(both.map(([p]) => p.keyboard.press('Enter')));
  for (const [p, who] of [[lap, 'laptop'], [phone, 'phone']]) { await until(p, "R.total(st.get(), 'major', 'P8') === 5 && R.total(st.get(), 'major', 'P9') === 4 && !st.net().waiting").catch(() => {}); ok(await p.inputValue('#n-major-P8') === '5' && await p.inputValue('#n-major-P9') === '4' && await inAll(p, 'major') === 31, `${who}: both numbers kept: P8 ${await p.inputValue('#n-major-P8')}, P9 ${await p.inputValue('#n-major-P9')}`); }
  ok(saved(site).major.P8 === 5 && saved(site).major.P9 === 4, 'the database has both');
  // the Run page and the raffle screen
  await goto(lap, 'run', '.run .big .main'); await sleep(700); await lap.locator('.run .big .main').click(); await until(lap, "st.get().live.phase === 'ready'");
  const counts = async (want, when) => { await shows(lap, '.run .why', `${want} names can win the Minor Prize.`, `Run page ${when}`); await shows(screen, '.screen .w-count', `${want} names in this draw`, `raffle screen ${when}`); };
  await counts(120, 'with P4 at 0');
  const marks = () => lap.locator('.round.open .places li .marks').evaluateAll(l => l.map(e => e.getAttribute('aria-label')));
  const places = c => PUROKS.map(k => (c[k] ? `${k}: 0 of ${c[k]} filled` : `${k}: no places`)).join();
  ok((await marks()).join() === places(saved(site).minor), 'the round list shows each Purok\'s places: ' + (await marks()).join());
  await type(phone, 'minor-P7', 0); await counts(110, 'after the phone set P7 to 0');
  await until(lap, "R.total(st.get(), 'minor', 'P7') === 0");
  ok((await marks()).join() === places({ ...saved(site).minor, P7: 0 }) && (await lap.locator('.round.open header .num').textContent()) === '0 of 23', 'the round list follows: ' + (await marks()).join());
  await type(phone, 'minor-P4', 2); await counts(120, 'after P4 is back');
  // a reload keeps them
  await goto(lap, 'prizes', '#n-grand-P13'); const want = saved(site);
  for (const [p, who] of [[lap, 'laptop'], [phone, 'phone']]) {
    await p.reload(); await p.waitForSelector('#n-grand-P13'); await until(p, "R.total(st.get(), 'minor', 'P4') === 2 && R.total(st.get(), 'minor', 'P7') === 0");
    const got = Object.fromEntries(await p.locator('.prizes input').evaluateAll(l => l.map(i => [i.id, +i.value])));
    ok(ROUNDS.every(c => PUROKS.every(k => got[`n-${c}-${k}`] === want[c][k])), `${who}: every number is there after a reload`);
  }
}

/* ================ a small raffle with odd numbers, played to the end ================ */
async function play() {
  const { site, phone, lap: desk } = await raffle();
  const odd = { minor: { P1: 3, P3: 1 }, major: { P1: 1, P4: 2 }, grand: { P1: 2, P6: 1, P7: 1 } };
  await goto(phone, 'prizes', '#n-grand-P13');
  await st(phone, `st.change(S => { for (const p of S.prizes) if (p.by === 'purok') for (const k in p.count) p.count[k] = 0; }, 'All to 0')`); await until(phone, '!st.net().waiting');
  for (const c of ROUNDS) for (const [k, v] of Object.entries(odd[c])) await type(phone, `${c}-${k}`, v);
  ok((await Promise.all(ROUNDS.map(c => inAll(phone, c)))).join() === '4,3,4', 'in all: 4, 3, 4');
  await goto(desk, 'run', '.run .big .main'); await until(desk, "R.total(st.get(), 'grand', 'P7') === 1 && R.total(st.get(), 'minor', 'P2') === 0");
  const big = desk.locator('.run .big .main'), live = () => st(desk, 'st.get().live');
  const hit = async (loc = big, wait = 650) => { await sleep(wait); await loc.click(); }; // a press sooner after the stage moved is ignored
  const advance = async () => { for (let i = 0; i < 4; i++) { const was = (await live()).phase; if (was === 'ready') return; await hit(); await until(desk, `st.get().live.phase !== '${was}'`); } };
  const seen = [];
  const draw = async (cat, { miss = false, during } = {}) => {
    await advance(); const L = await live(); ok(L.cat === cat, `draw ${seen.length + 1} should be ${cat}, is ${L.cat}`);
    if (during) await desk.evaluate(() => { window.__slow = true; });
    await hit(); if (during) { await during(); await desk.evaluate(() => { window.__slow = false; }); }
    await until(desk, "st.get().live.phase === 'called' && st.get().live.until");
    if (miss) await hit(desk.locator('.run .big .side'), 750); else await hit(big, 800);
    await until(desk, `st.get().live.phase === '${miss ? 'missed' : 'given'}'`);
    const d = await st(desk, 'st.get().draws.at(-1)'); seen.push(d); return d;
  };
  // the round list: how many places each Purok has in the round that is open, and how many are filled
  const listed = async (cat, when) => {
    const [count, draws] = await st(desk, `[R.prize(st.get(), '${cat}').count, st.get().draws.filter(d => d.cat === '${cat}' && d.status !== 'missed')]`);
    const want = PUROKS.map(k => (count[k] ? `${k}: ${draws.filter(d => d.key === k).length} of ${count[k]} filled` : `${k}: no places`)).join();
    const got = (await desk.locator(`.round.open[data-cat=${cat}] .places li .marks`).evaluateAll(l => l.map(e => e.getAttribute('aria-label')))).join();
    ok(got === want, `${when}: the ${cat} list shows ${got}`);
  };
  const notOpen = async (cats, when) => ok((await desk.locator('.round.open').evaluateAll(l => l.map(e => e.dataset.cat))).every(c => !cats.includes(c)), when);

  await advance(); await listed('minor', 'at the start'); await notOpen(['major', 'grand'], 'only Minor is open');
  ok((await desk.locator('.run .why').textContent()) === '20 names can win the Minor Prize.', 'only P1 and P3 are in: ' + await desk.locator('.run .why').textContent());
  // a number can't change while the wall spins
  await draw('minor', { during: async () => {
    await until(phone, "st.get().live.phase === 'run'", 6000);
    ok(await phone.locator('.prizes input:disabled').count() === 40 && await phone.locator('.prizes > .note').isVisible(), `during a spin every box is off and it says why: ${await phone.locator('.prizes input:disabled').count()} of 40`);
    await phone.locator('#n-minor-P2').tap({ force: true }); await phone.keyboard.type('9'); await phone.keyboard.press('Enter');
    ok(await phone.inputValue('#n-minor-P2') === '0' && saved(site).minor.P2 === 0, 'nothing changes during the spin');
  } });
  for (let i = 0; i < 3; i++) await draw('minor');
  await listed('minor', 'Minor done'); ok(await big.textContent() === 'Finish the Minor Prize', 'the Minor Prize is finished after 4: ' + await big.textContent());
  // lower than the winners already drawn: refused
  await until(phone, "st.get().draws.length === 4 && st.get().live.phase === 'given'"); ok(await phone.locator('.prizes input:disabled').count() === 0, 'the boxes are on again after the spin');
  await type(phone, 'minor-P1', 1);
  ok(await phone.inputValue('#n-minor-P1') === '3' && (await phone.locator('.toast').textContent()) === '3 winners already drawn, so it can\'t go lower.' && saved(site).minor.P1 === 3, 'P1 can\'t go under its 3 winners: ' + await phone.locator('.toast').textContent());
  await draw('major'); await listed('major', 'Major open');
  // a number raised after its round ended: that round opens again before the next one goes on
  await type(phone, 'minor-P3', 2); await until(desk, "R.total(st.get(), 'minor', 'P3') === 2");
  ok(await big.textContent() === 'Finish the Major Prize', 'the big button leaves the Major Prize: ' + await big.textContent());
  await hit(); await until(desk, "st.get().live.phase === 'standby'");
  ok(await big.textContent() === 'Go to the Minor Prize', 'Minor comes first again: ' + await big.textContent()); await listed('minor', 'Minor opened again'); await notOpen(['major', 'grand'], 'Major waits');
  ok((await desk.locator('.round[data-cat=major] .state').textContent()) === 'Finish the Minor Prize first.', 'and says what it waits for');
  const extra = await draw('minor'); ok(extra.key === 'P3', 'the added place is P3\'s: ' + extra.key);
  await draw('major'); await draw('major');
  await advance(); await listed('grand', 'Grand open');
  const can = await st(desk, "st.get().people.filter(p => ['P1', 'P6', 'P7'].includes(p.purok) && !st.get().draws.some(d => d.person === p.id)).length");
  ok((await desk.locator('.run .why').textContent()) === `${can} names can win the Grand Prize.`, `P5 is at 0 and out: ${await desk.locator('.run .why').textContent()} (wanted ${can})`);
  const lost = await draw('grand', { miss: true });
  for (let i = 0; i < 4; i++) await draw('grand');
  await hit(); await until(desk, "st.get().live.phase === 'standby'");
  ok(await big.textContent() === 'Every prize has been drawn' && await big.isDisabled(), 'all done: ' + await big.textContent());
  const done = await desk.locator('.round.done').evaluateAll(l => l.map(e => `${e.dataset.cat} ${e.querySelector('.state')?.textContent} ${e.querySelector('.num').textContent}`));
  ok(done.join() === 'minor Finished 5 of 5,major Finished 3 of 3,grand Finished 4 of 4', 'the three rounds say Finished: ' + done);
  // the books, from the database
  await until(desk, '!st.net().waiting');
  const recs = Object.entries(site.db.look().recs).filter(([, x]) => x.v), people = new Map(recs.filter(([k]) => k.startsWith('people/')).map(([, x]) => [x.v.id, x.v])), ds = recs.filter(([k]) => k.startsWith('draws/')).map(([, x]) => x.v);
  const final = { minor: { ...odd.minor, P3: 2 }, major: odd.major, grand: odd.grand };
  for (const c of ROUNDS) { const got = PUROKS.map(k => ds.filter(d => d.cat === c && d.status === 'given' && people.get(d.person).purok === k).length); ok(got.join() === PUROKS.map(k => final[c][k] || 0).join(), `${LABEL[c]}: each Purok got exactly its number: ${got.join(' ')}`); }
  ok(ds.length === 13 && ds.every(d => d.key === people.get(d.person).purok) && new Set(ds.map(d => d.person)).size === 13, `13 draws, each for the Purok of its name, nobody twice (${ds.length})`);
  ok(seen.slice(seen.findIndex(d => d.id === lost.id) + 1).some(d => d.cat === 'grand' && d.key === lost.key && d.status === 'given'), 'the missed Grand was drawn again from ' + lost.key);
}

// side by side: each has its own server and browser contexts
const run = async (name, f) => { await f().catch(e => ok(false, `${name}: ${e.message.split('\n')[0]}`)); if (process.env.SHOW) console.log(`  ${name} done at ${process.uptime().toFixed(0)} s`); };
await Promise.all([run('numbers', numbers), run('play', play)]);
console.log(`prizes: ${n - bad}/${n} pass`, errs.length ? errs.slice(0, 3) : 'no page errors'); await b.close(); sites.forEach(s => s.close()); process.exit(bad || errs.length ? 1 : 0);
