// The control desk: Run the raffle, full screen, the keys, Winners, Prizes and #screen.
// node tests/browser/control.mjs [desk|round|full|reload|pages]   (no word runs all five, one after another)
// "Fast" is a change made only inside the test page: its timers run 25 times quicker. The site is not changed.
import { madeUp } from '../names.mjs';
import { spawnSync } from 'child_process'; import { fileURLToPath } from 'url';
import { open, ok, done, out } from './lib.mjs';

const part = process.argv[2];
if (!part) { for (const p of ['desk', 'round', 'full', 'reload', 'pages']) if (spawnSync(process.execPath, [fileURLToPath(import.meta.url), p], { stdio: 'inherit' }).status) process.exitCode = 1; process.exit(); }

const t = await open({ w: 1440, h: 900 });
const shot = (p, n) => p.screenshot({ path: `${out}control-${n}.png` });
// If the stage is half written by its builder, stand in a plain one so the desk can still be checked.
let stub = false;
{ const p = await t.page(); await p.goto(t.url + 'css/run.css'); stub = !await p.evaluate(() => import('/js/screen.js').then(() => true, () => false)); await p.close(); t.errs.length = 0; }
if (stub) {
  console.log('  note: screen.js did not load, using a stand-in stage');
  await t.c.route('**/js/screen.js', r => r.fulfill({ contentType: 'text/javascript', body: `import{get,subscribe}from'./store.js';export function createScreen(host){host.classList.add('screen');const s=document.createElement('div');s.className='stage';s.style.cssText='position:absolute;inset:0;color:#fff;font:600 40px sans-serif;display:grid;place-content:center;text-align:center';host.append(s);const u=()=>{const S=get(),L=S.live,w=['called','given','missed'].includes(L.phase)&&S.people.find(p=>p.id===L.pick);host.dataset.phase=L.phase;s.textContent=w?w.name:L.phase};const off=subscribe(u);u();return{size(){},destroy(){off();host.replaceChildren()}}}` }));
}
const page = async (w, h) => { const p = await t.page(); if (w) await p.setViewportSize({ width: w, height: h }); return p; };
// an Admin, names, and this tab signed in
async function begin(p, { perPurok = 4, hash = 'run', fake = [] } = {}) {
  await p.goto(t.url);
  await p.evaluate(async list => {
    const st = await import('/js/store.js'), R = await import('/js/rules.js');
    const next = st.fresh(); next.team = [{ user: 'boss', name: 'Boss', role: 'Admin', pin: 'x' }];
    next.people = list;
    st.replaceAll(next); st.setMe('boss');
  }, madeUp(perPurok));
  await p.goto(t.url + '#' + hash); await p.reload();
}
const fast = p => p.evaluate(() => { const st = window.setTimeout.bind(window), now = performance.now.bind(performance); window.setTimeout = (f, ms, ...a) => st(f, (ms || 0) / 25, ...a); performance.now = () => now() * 25; });
const state = p => p.evaluate(() => JSON.parse(localStorage.getItem('yes2026:v2')));
const phase = async p => (await state(p)).live.phase;
const until = (p, ph, ms = 9000) => p.waitForFunction(ph => JSON.parse(localStorage.getItem('yes2026:v2')).live.phase === ph, ph, { timeout: ms, polling: 40 }).then(() => true, () => false);
// The site ignores Present until the name can be read, and Not here until the timer has started. A person waits for both.
const readable = p => p.waitForFunction(() => { const L = JSON.parse(localStorage.getItem('yes2026:v2')).live; return L.phase === 'called' && Date.now() - L.since > 740; }, null, { timeout: 9000, polling: 40 });
const timing = p => p.waitForFunction(() => JSON.parse(localStorage.getItem('yes2026:v2')).live.until > 0, null, { timeout: 9000, polling: 40 });
const big = p => p.locator('.run .big .main');
const text = (p, s) => p.locator(s).innerText();
const box = (p, s) => p.locator(s).boundingBox();
const press = async (p, key) => { await p.waitForTimeout(380); await p.keyboard.press(key); };
const click = async (p, s) => { await p.waitForTimeout(380); await p.click(s); };
const noSideways = async (p, what) => {
  const cut = await p.evaluate(() => { const W = document.documentElement.clientWidth; return [...document.querySelectorAll('.page *, .top *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && !e.closest('.sr,.frame') && (r.right > W + 1 || r.left < -1 || (e.matches('.btn') && e.scrollWidth > e.clientWidth + 1)); }).slice(0, 3).map(e => e.tagName + '.' + e.className + ' ' + e.textContent.slice(0, 30)); });
  ok(!cut.length, `${what}: nothing cut off or wider than the window (${cut.join(' / ')})`);
};

if (part === 'desk') {
  const p = await page(); await begin(p, { perPurok: 4 }); // 4 each is one short of the 5 places (2 Minor, 2 Major, 1 Grand)
  await p.waitForSelector('.run .frame');
  ok(/^No Purok has enough names yet to win every Minor, Major and Grand Prize\. Each needs 5\.$/.test((await text(p, '.run aside .note')).trim()), 'a plain note names the Puroks with too few names before the raffle starts');
  ok(await p.locator('.round').count() === 3 && await p.locator('.round.open .places li').count() === 13, 'three rounds, the current one shows 13 Puroks');
  ok(await p.locator('.round button, .places button').count() === 0, 'the record has no buttons');
  ok((await text(p, '.round[data-cat=major]')).includes('Finish the Minor Prize first.'), 'a locked round says what has to finish first');
  ok(await p.locator('.extras button:disabled').count() === 2 && (await text(p, '.extras')).includes('Opens when the Grand Prize is finished.'), 'Wild Card and General draw are shut, with the reason');
  const f = await box(p, '.run .frame'), a = await box(p, '.run aside'), b0 = await box(p, '.run .big .main');
  ok(f.width > a.width * 2 && b0.y + b0.height <= 900, `stage is the largest thing and the big button is on screen (${Math.round(f.width)} wide, button ends ${Math.round(b0.y + b0.height)})`);
  await shot(p, '1440-standby');
  const same = async when => { const b = await box(p, '.run .big .main'); ok(['x', 'y', 'width', 'height'].every(k => Math.abs(b[k] - b0[k]) < 1), `the big button has the same size and place when ${when} (${JSON.stringify(b)})`); };
  await click(p, '.run .big .main'); ok(await until(p, 'ready') && await big(p).innerText() === 'Start', 'the big button goes to the Minor Prize, then says Start'); await same('ready');
  ok(await p.evaluate(() => document.activeElement === document.body), 'a mouse click lets the focus go');
  ok(await p.getByRole('button', { name: 'Show the event name' }).isVisible(), 'Show the event name is offered');
  const snap = () => p.evaluate(() => ({ aside: document.querySelector('.run aside').innerHTML.replace(/ disabled=""/g, '').replace(/<p id="why-[^<]*<\/p>/g, ''), page: document.body.innerHTML, words: document.body.innerText }));
  const before = await snap();
  await press(p, 'Space'); ok(await until(p, 'run', 2000), 'Space starts'); await p.waitForTimeout(300); await same('spinning');
  const one = await snap();
  ok(one.aside === before.aside, 'the record beside the stage does not change during the spin');
  // give the same spin a different secret winner: if the page is exactly the same, nothing on it depends on who won
  await p.evaluate(async () => { const st = await import('/js/store.js'); st.change(S => { const i = S.people.findIndex(x => x.id === S.live.pick); S.live.pick = S.people[(i + 17) % S.people.length].id; }); });
  await p.waitForTimeout(300); const two = await snap();
  ok(one.page === two.page && one.words === two.words, 'the page is identical whoever is going to win');
  const pick = (await state(p)).live.pick; ok(!one.page.includes(pick), 'the winner\'s id is nowhere in the page'); await shot(p, '1440-spinning');
  ok(await until(p, 'called'), 'the name is called after the spin');
  const S = await state(p), w = S.people.find(x => x.id === S.draws[0].person);
  ok((await text(p, '.run .why')).includes(w.name) && await p.locator(`.places li[data-key=${w.purok}] i.c`).count() === 1, 'the place is marked once the name is called');
  ok(await p.locator('.run .big .side').isVisible(), 'Not here appears while a name is called'); await same('a name is called'); await shot(p, '1440-called');
  await timing(p); await press(p, 'n'); ok(await until(p, 'missed'), 'N means not here');
  ok(await p.getByRole('button', { name: 'Change to given' }).isVisible(), 'after a miss there is Change to given'); await same('missed');
  await p.getByRole('button', { name: 'Change to given' }).click(); ok(await until(p, 'given') && (await state(p)).draws[0].status === 'given', 'Change to given works');
  ok(await p.locator(`.places li[data-key=${w.purok}] i.f`).count() === 1, 'the place shows as filled');
  await click(p, 'text=Put this draw back'); await p.waitForSelector('dialog[open]');
  for (const k of ['PageDown', 'ArrowRight', 'n']) await press(p, k);
  ok(await phase(p) === 'given' && await p.locator('dialog[open]').count() === 1, 'keys do not run the raffle while a question is open');
  await p.click('dialog[open] button[value=yes]'); await p.waitForTimeout(200);
  ok((await state(p)).draws.length === 0, 'Put this draw back, after the question, removes it');
  // nobody left in a Purok
  await p.evaluate(async () => { const st = await import('/js/store.js'); st.change(S => { S.people = S.people.filter(x => x.purok !== 'P9' || x.id === S.people.find(y => y.purok === 'P9').id); const q = S.people.find(x => x.purok === 'P9'); S.draws = [{ id: 'd1', person: q.id, cat: 'minor', key: 'P9', at: Date.now(), by: '', status: 'given' }]; S.live = { phase: 'standby' }; }); });
  ok((await text(p, '.round[data-cat=minor]')).includes("P9 has nobody left. 1 Minor Prize can't be given."), 'a Purok with nobody left is said in words');
  for (const [w2, h2] of [[1024, 768], [390, 800], [1440, 900]]) {
    await p.setViewportSize({ width: w2, height: h2 }); await p.waitForTimeout(400); await noSideways(p, `Run at ${w2}`);
    if (w2 !== 1440) { await p.screenshot({ path: `${out}control-${w2}-run.png`, fullPage: true }); }
  }
  ok((await box(p, '.run .big .main')).height >= 70, 'the big button is large');
}

if (part === 'round') {
  const p = await page(); await begin(p, { perPurok: 4 }); await p.waitForSelector('.run .frame'); await fast(p);
  let early = 0, n = 0;
  await big(p).click();
  while (n < 26) {
    await p.waitForTimeout(25); await big(p).click(); // Start
    if (!await until(p, 'called', 4000)) break; await readable(p);
    await p.waitForTimeout(25); await big(p).click(); // Present
    if (!await until(p, 'given', 2000)) break; n++;
    if (n < 26) { if (await p.locator('.round[data-cat=major].open').count()) early++; await p.waitForTimeout(25); await big(p).click(); }
  }
  const S = await state(p), by = {}; for (const d of S.draws) by[d.key] = (by[d.key] || 0) + 1;
  ok(n === 26 && S.draws.length === 26, `26 Minor winners through the big button (${n})`);
  ok(Object.keys(by).length === 13 && Object.values(by).every(v => v === 2), 'every Purok won exactly 2 ' + JSON.stringify(by));
  ok(!early && await big(p).innerText() === 'Finish the Minor Prize', 'Major is not offered until the 26th is given');
  ok(await p.locator('.places li.full').count() === 13, 'all 13 Puroks show full'); await shot(p, '1440-minor-done');
  await p.waitForTimeout(30); await big(p).click();
  ok(await big(p).innerText() === 'Go to the Major Prize' && await p.locator('.round[data-cat=major].open').count() === 1, 'then Major is offered and opens');
  ok((await text(p, '.round[data-cat=minor]')).replace(/\s+/g, ' ').includes('Finished 26 of 26'), 'the finished round is one line');
  ok((await box(p, '.round[data-cat=minor]')).height < 60, 'and it takes one line of height');
  await shot(p, '1440-major-next');
}

if (part === 'full') {
  const p = await page(); await begin(p); await p.waitForSelector('.run .frame');
  const small = await box(p, '.run .frame');
  const on = () => p.evaluate(() => ({ on: !!document.querySelector('.frame.on'), bar: !!document.querySelector('.bar'), real: !!document.fullscreenElement, fill: !!document.querySelector('.frame.fill') }));
  const up = () => p.evaluate(() => getComputedStyle(document.querySelector('.bar')).opacity > .9);
  ok(!(await on()).bar, 'no strip before presenting');
  await p.click('text=Present full screen'); await p.waitForTimeout(600);
  let s = await on(); ok(s.on && s.bar && s.real, 'real full screen: ' + JSON.stringify(s));
  ok((await text(p, '.bar')).includes('Space starts. Enter means present. N means not here. Esc leaves.') && await up(), 'the strip shows with the keys line');
  await shot(p, 'full-hint');
  const covered = () => p.evaluate(() => { const top = document.querySelector('.bar').getBoundingClientRect().top; return [...document.querySelectorAll('.frame .words *')].filter(e => !e.matches('.w-name') && e.textContent && e.getBoundingClientRect().bottom > top + 1).map(e => e.className); });
  ok(!(await covered()).length, 'the strip covers no caption ' + await covered());
  ok(await p.locator('.bar .side').isHidden(), 'no Not here on the strip before a name is called');
  await p.waitForTimeout(4200); ok(!await up() && !(await text(p, '.bar')).includes('Space starts'), 'after 4 seconds the line goes and the strip hides');
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('.frame')).cursor === 'none'), 'and the cursor hides');
  await p.mouse.move(300, 300); await p.mouse.move(320, 310); await p.waitForTimeout(400); ok(await up(), 'moving the mouse brings it back');
  await p.waitForTimeout(2700); ok(!await up(), 'and it hides again after 2.5 seconds');
  await p.keyboard.press('Tab'); await p.waitForTimeout(400); ok(await up(), 'the keyboard brings it back'); await p.evaluate(() => document.activeElement.blur());
  await press(p, 'PageDown'); ok(await until(p, 'ready', 2000), 'PageDown steps');
  await press(p, 'ArrowRight'); ok(await until(p, 'run', 2000), 'right arrow starts');
  ok(await p.locator('.bar .main').isDisabled() && await text(p, '.bar .main') === 'Spinning' && await p.locator('.bar .side').isHidden(), 'the strip says Spinning and takes no press');
  await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  s = await on(); ok(!s.on && !s.bar && !s.real && await phase(p) === 'run', 'Esc leaves, and the spin goes on: ' + JSON.stringify(s));
  const back = await box(p, '.run .frame'); ok(Math.abs(back.width - small.width) < 1 && Math.abs(back.height - small.height) < 1, `the preview is the right size again (${back.width}x${back.height})`);
  ok(await until(p, 'called') && p.url().endsWith('#run'), 'same page, and the name is called');
  await readable(p); await press(p, 'Enter'); ok(await until(p, 'given', 2000), 'Enter means present');
  await press(p, 'Space'); await p.waitForTimeout(30); await p.keyboard.press('Space'); await p.waitForTimeout(300); ok(await phase(p) === 'ready', 'a second press within 350 ms is ignored');
  await p.waitForTimeout(400); await p.keyboard.down('Space'); await p.waitForTimeout(450); await p.keyboard.down('Space'); await p.keyboard.up('Space'); ok(await phase(p) === 'run', 'a held key does one step');
  // the browser refuses
  await p.evaluate(() => { Element.prototype.requestFullscreen = () => Promise.reject(new TypeError('refused')); });
  await p.click('text=Present full screen'); await p.waitForTimeout(500);
  s = await on(); const f = await box(p, '.frame'); ok(s.on && s.bar && s.fill && !s.real && f.width === 1440 && f.height === 900, 'refused: the frame fills the window ' + JSON.stringify([s, f]));
  ok(await until(p, 'called'), 'the draw carried on');
  await p.mouse.move(500, 500); await p.mouse.move(520, 500); await p.waitForTimeout(400); await shot(p, 'filled-called');
  ok(await p.locator('.bar .side').isVisible() && await text(p, '.bar .main') === 'Present', 'the strip has Present and Not here');
  { const hit = await p.evaluate(() => { const top = document.querySelector('.bar').getBoundingClientRect().top; return ['.w-from', '.w-secs', '.w-come'].filter(s => document.querySelector('.frame ' + s).getBoundingClientRect().bottom > top + 1); }); ok(!hit.length, 'the strip is clear of the Purok and the timer ' + hit); }
  await click(p, '.bar .side'); ok(await until(p, 'missed', 2000), 'Not here on the strip');
  await press(p, 'Space'); ok(await until(p, 'ready', 2000), 'Space after a click on the strip still goes to the raffle');
  for (const [w2, h2] of [[390, 800], [1024, 768]]) {
    await p.setViewportSize({ width: w2, height: h2 }); await p.mouse.move(100, 100); await p.mouse.move(120, 110); await p.waitForTimeout(400);
    const cut = await p.evaluate(() => [...document.querySelectorAll('.bar .btn')].filter(e => e.offsetParent).some(e => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || e.scrollWidth > e.clientWidth + 1; }));
    ok(!cut, `strip fits at ${w2}`); await shot(p, `filled-${w2}`);
  }
  await p.setViewportSize({ width: 1440, height: 900 });
  // the hall can see the strip: in every phase nothing on the stage or the strip names a prize
  const named = [], seen = [];
  for (const [phase, cat, extra] of [['standby'], ['ready', 'minor'], ['run', 'minor'], ['called', 'minor'], ['given', 'minor'], ['missed', 'major'], ['ready', 'grand'], ['ready', 'wild'], ['called', 'general'], ['given', 'major', 'done'], ['standby', '', 'done']]) {
    await p.evaluate(async ([phase, cat, extra]) => {
      const st = await import('/js/store.js'), R = await import('/js/rules.js');
      st.change(S => {
        S.draws = [];
        if (extra) for (const c of R.ROUNDS) for (const k of Object.keys(R.prize(S, c).count)) for (let i = 0; i < R.total(S, c, k); i++) { const w = R.pool(S, c).find(x => R.keyOf(S, c, x) === k); if (w) S.draws.push({ id: c + k + i, person: w.id, cat: c, key: k, at: Date.now(), status: 'given' }); }
        const w = S.people.at(-1);
        if (['called', 'given', 'missed'].includes(phase)) S.draws.push({ id: 'now', person: w.id, cat, key: R.keyOf(S, cat, w), at: Date.now(), status: phase });
        S.live = { phase, cat: cat || undefined, pick: w.id, draw: 'now', at: Date.now(), land: 5000, until: phase === 'called' ? Date.now() + 20000 : 0, secs: 20, driver: 'test' };
      });
    }, [phase, cat, extra]);
    await p.mouse.move(400, 400); await p.mouse.move(420, 400 + Math.random() * 30); await p.waitForTimeout(260);
    const txt = await p.evaluate(() => document.querySelector('.frame').textContent);
    seen.push(await text(p, '.bar .main'));
    const m = txt.match(/minor|major|grand|wild card|general draw|prize/i); if (m) named.push(`${phase} ${cat || ''}: ${m[0]}`);
  }
  ok(!named.length, 'no prize is named on the stage or strip in any phase ' + named.join('; '));
  ok(seen.includes('Show the names') && seen.includes('Show the event name'), 'the strip uses the hall words: ' + [...new Set(seen)].join(', '));
  await p.mouse.move(200, 200); await p.waitForTimeout(100); await click(p, '.bar .leave'); await p.waitForTimeout(400);
  const b2 = await box(p, '.run .frame'); ok(!(await on()).bar && Math.abs(b2.width - small.width) < 1 && Math.abs(b2.height - small.height) < 1, `Leave full screen puts the page back (${b2.width}x${b2.height})`);
}

if (part === 'reload') {
  const p = await page(); await begin(p); await p.waitForSelector('.run .frame');
  await click(p, '.run .big .main'); await click(p, '.run .big .main'); ok(await until(p, 'run', 2000), 'spinning');
  await p.waitForTimeout(1500); await p.reload(); await p.waitForSelector('.run .frame');
  ok(await big(p).innerText() === 'Spinning' && await p.locator('.places i.f, .places i.c').count() === 0, 'reloaded mid spin: still spinning, nothing shown');
  ok(await until(p, 'called'), 'and the name is still called');
  await p.waitForFunction(() => JSON.parse(localStorage.getItem('yes2026:v2')).live.until > 0, null, { timeout: 6000 });
  const end = (await state(p)).live.until; await p.reload(); await p.waitForSelector('.run .frame'); await p.waitForTimeout(1500);
  const L = (await state(p)).live; ok(L.phase === 'called' && L.until === end && await big(p).innerText() === 'Present', 'reloaded during the timer: same timer, Present still there');

  // a second window showing the stage, not signed in
  const q = await page(1280, 720); await q.goto(t.url + '#screen'); await q.waitForSelector('.screenpage .frame');
  ok(await q.locator('.bar').count() === 0 && await q.locator('button:visible').count() === 0, 'signed out on #screen: only the stage');
  ok(await q.evaluate(() => getComputedStyle(document.querySelector('.door-in')).opacity === '0'), 'Team sign-in is hidden');
  await q.keyboard.press('n'); await q.waitForTimeout(400); ok(await phase(p) === 'called', 'and its keys do nothing');
  await q.mouse.move(200, 200); await q.mouse.move(220, 210); await q.waitForTimeout(400);
  ok(await q.evaluate(() => getComputedStyle(document.querySelector('.door-in')).opacity === '1'), 'Team sign-in appears when the mouse moves'); await shot(q, 'screen-guest');
  await q.evaluate(async () => (await import('/js/store.js')).setMe('boss'));
  await q.waitForSelector('.bar'); ok(await q.locator('.bar .side').isVisible() && await q.locator('.frame.on').count() === 1, 'a signed-in Admin gets the strip');
  await q.waitForTimeout(600);
  ok(await q.evaluate(() => { const top = document.querySelector('.bar').getBoundingClientRect().top; return ['.w-from', '.w-secs'].every(s => document.querySelector('.frame ' + s).getBoundingClientRect().bottom <= top + 1); }), 'on #screen the strip is clear of the Purok and the timer');
  await shot(q, 'screen-admin');
  await press(q, 'n'); ok(await until(p, 'missed', 2000), 'the second window can say Not here');
  await p.waitForTimeout(300); ok(await big(p).innerText() === 'Next name' && await q.locator('.bar .main').innerText() === 'Next name', 'both windows agree');
}

if (part === 'pages') {
  const p = await page(); await begin(p, { hash: 'winners' });
  await p.evaluate(async () => { const st = await import('/js/store.js'); st.change(S => { const by = k => S.people.filter(x => x.purok === k); by('P1')[0].name = '=Maria Clara Concepcion de los Santos-Macaraeg Villanueva'; S.draws = [['P1', 0, 'given'], ['P2', 0, 'missed'], ['P3', 0, 'given']].map(([k, i, status], n) => ({ id: 'd' + n, person: by(k)[i].id, cat: 'minor', key: k, at: Date.now() - 1000 * (3 - n), by: '', status })); }); });
  const rows = p.locator('.winners tbody tr');
  ok(await rows.count() === 3 && (await rows.first().innerText()).includes('P3'), 'newest first');
  ok((await text(p, '.winners .score')).replace(/\s+/g, ' ').includes('Minor Prize 2 of 26 1 missed'), 'a count per round');
  await click(p, '.winners .seg >> text=Missed'); ok(await rows.count() === 1, 'filter Missed');
  await p.click('text=Back in the hall'); ok((await state(p)).draws[1].back === true && (await text(p, '.winners tbody')).includes('now back'), 'Back in the hall');
  await p.click('text=Not back'); ok((await state(p)).draws[1].back === false, 'Not back');
  await p.click('.winners .seg >> text=All'); await p.fill('#find', 'p3'); ok(await rows.count() === 1, 'search by Purok'); await p.fill('#find', 'clara'); ok(await rows.count() === 1, 'search by name'); await p.fill('#find', '');
  await p.click('text=Copy this list'); const clip = await p.evaluate(() => navigator.clipboard.readText());
  ok(clip.split('\n').length === 4 && clip.split('\n')[1].split('\t')[1].startsWith("'="), 'copies as columns, oldest first, and a sum-like name is made safe');
  await shot(p, '1440-winners');
  for (const w of [1024, 390]) { await p.setViewportSize({ width: w, height: 800 }); await p.waitForTimeout(300); await noSideways(p, `Winners at ${w}`); await p.screenshot({ path: `${out}control-${w}-winners.png`, fullPage: true }); }
  await rows.nth(1).getByRole('button', { name: 'Change to given' }).click(); ok((await state(p)).draws[1].status === 'given', 'Change to given');
  await rows.first().getByRole('button', { name: 'Put back' }).click(); await p.click('dialog[open] button[value=yes]'); await p.waitForTimeout(200); ok((await state(p)).draws.length === 2, 'Put back, with a question');

  await p.setViewportSize({ width: 1440, height: 900 }); await p.goto(t.url + '#prizes'); await p.waitForSelector('#n-minor-P1');
  ok((await p.locator('.prizes .total b').allInnerTexts()).join() === '26,26,13,1', 'totals 26, 26, 13, 1');
  ok((await p.locator('.prizes [data-cat=grand] input').evaluateAll(l => l.map(i => `${i.id}=${i.value}`))).join() === Array.from({ length: 13 }, (_, i) => `n-grand-P${i + 1}=1`).join(), 'the Grand Prize has one number for each Purok, 1 each');
  ok((await text(p, '.prizes .head')).includes("aren't shown on the raffle screen"), 'says they are not on the raffle screen');
  const set = async (id, v) => { await p.fill(id, v); await p.locator(id).press('Tab'); return p.inputValue(id); };
  ok(await set('#n-minor-P1', '3') === '3' && (await state(p)).prizes[0].count.P1 === 3 && (await p.locator('.prizes .total b').first().innerText()) === '27', 'a number saves by itself');
  ok(await set('#n-minor-P1', '0') === '1' && (await state(p)).prizes[0].count.P1 === 1, "can't go below the number already drawn");
  ok(await set('#n-minor-P1', '') === '1', 'an emptied box goes back');
  await set('#n-minor-P1', '2'); await shot(p, '1440-prizes');
  await p.evaluate(async () => { const st = await import('/js/store.js'), g = await import('/js/game.js'); g.ready('minor'); g.start(); });
  await p.waitForTimeout(200); ok(await p.locator('.prizes input:disabled').count() === 40, 'no number can change during a spin');
  await p.setViewportSize({ width: 390, height: 800 }); await p.waitForTimeout(300); await noSideways(p, 'Prizes at 390'); await p.screenshot({ path: `${out}control-390-prizes.png`, fullPage: true });
  await p.setViewportSize({ width: 1024, height: 800 }); await noSideways(p, 'Prizes at 1024');
}

done('control ' + part, t); await t.close();
