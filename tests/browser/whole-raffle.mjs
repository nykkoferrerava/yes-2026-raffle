// node whole-raffle.mjs        a whole raffle through the real buttons, with the page's clock speeded up
// node whole-raffle.mjs hard   slow connection, a reload during a draw, fixing a drawn name, damaged data
import { open, ok, done, out, S, KEY, phase, waitPhase, waitTimer, makeAdmin, signIn, typeName } from './lib.mjs';
const PRIZE = /\b(minor|major|grand|prizes?|wild card|winners?)\b|\b\d+ of \d+\b/i, t0 = Date.now();
let at = 'start';
const addPractice = async p => { for (const h of ['names', 'setup', 'run']) { await p.evaluate(h => { location.hash = h; }, h); await p.waitForSelector(`main.p-${h} h1`); const b = p.getByRole('button', { name: /practice/i }).filter({ hasNotText: /remove/i }).first(); if (await b.isVisible()) { await b.click(); const y = p.locator('dialog[open] .main'); if (await y.count()) await y.click(); return; } } throw new Error('no button to add practice names on Names, Setup or Run'); };

async function raffle() {
  const x = await open({ w: 1024, h: 768, reduced: true }), p = await x.page(); p.setDefaultTimeout(4000);
  try {
    await p.clock.install();
    await p.addInitScript(() => { window.wall = new Set(); const f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (s, ...r) { if (window.wall.size < 9000) window.wall.add(String(s)); return f.call(this, s, ...r); }; });
    const go = async ms => { await p.clock.fastForward(ms); await p.clock.runFor(40); };
    at = 'first Admin'; await p.goto(x.url); await p.clock.runFor(300); await makeAdmin(p);
    at = 'typing 26 names'; await p.waitForSelector('#nm'); const G = ['BUK', 'KAD', 'BIN', 'PNK'];
    for (let i = 0; i < 26; i++) await typeName(p, `Typed Person ${String.fromCharCode(65 + i)}`, i % 13 + 1, G[i % 4]);
    at = 'practice names'; await addPractice(p); await p.clock.runFor(200);
    const total = (await S(p)).people.length; ok(total >= 150 && total <= 175, 'about 160 names, got ' + total);
    at = 'Run page'; await p.evaluate(() => { location.hash = 'run'; }); await p.clock.runFor(500); await p.waitForSelector('.big .main');
    // Presenting, the hall sees the strip over the stage, so the raffle is run from it. The Run page's own button is read for its words.
    const big = p.locator('.big .main'), strip = p.locator('.bar .main'), tap = async l => { await go(450); if (await p.locator('.bar').count()) { await p.mouse.move(300 + Math.random() * 100, 300); await p.mouse.move(500 + Math.random() * 100, 340); } await l.click(); };
    const present = async () => { await tap(p.getByRole('button', { name: 'Present full screen' })); await go(200); if (!await p.locator('.frame.on .bar').count()) throw new Error('presenting shows no .frame.on .bar'); };
    const leave = async () => { await p.mouse.move(500, 400); await p.mouse.move(520, 420); await tap(p.getByRole('button', { name: 'Leave full screen' })); await go(200); };
    const label = { minor: 'Minor Prize', major: 'Major Prize', grand: 'Grand Prize' };
    const need = { minor: 26, major: 26, grand: 13 };
    const taken = (s, c) => s.draws.filter(d => d.cat === c && d.status !== 'missed').length;
    const now = s => ['minor', 'major', 'grand'].find(c => taken(s, c) < need[c]);
    let wrong = 0; const says = async (want, when) => { const t = (await big.textContent()).trim(); if (!want.test(t) && wrong++ < 5) ok(false, `Run page button ${when}: wanted ${want}, shows "${t}"`);
      const h = /Go to the/.test(want.source) ? /^Show the names$/ : /Finish the/.test(want.source) ? /^Show the event name$/ : want, b = (await strip.textContent()).trim(); if (!h.test(b) && wrong++ < 5) ok(false, `strip button ${when}: wanted ${h}, shows "${b}"`); };
    let n = 0, timedOut = 0, notHere = 0, changed = 0, putBack = 0, leaked = 0, named = 0;
    const screen = async when => { const t = await p.evaluate(() => { const f = document.querySelector('.frame'); return f.innerText + ' ' + [...f.querySelectorAll('*')].map(e => [e.getAttribute('aria-label'), e.title].join(' ')).join(' '); }); const m = t.match(PRIZE); if (m && named++ < 3) ok(false, `raffle screen ${when} says "${m[0]}": ${t.replace(/\s+/g, ' ').slice(0, 100)}`); };
    await present();
    while (n < 120) {
      let s = await S(p); const c = now(s); if (!c) break; n++;
      if (s.live.phase === 'standby') { at = `draw ${n}: get ready`; await says(new RegExp(`^Go to the ${label[c]}$`), 'on the event name'); await screen('on the event name'); await tap(strip); }
      at = `draw ${n} (${c}): Start`; if (await phase(p) !== 'ready') throw new Error('expected ready, phase is ' + await phase(p)); await says(/^Start$/, 'when ready'); await screen('when ready'); await tap(strip);
      s = await S(p); if (s.live.phase !== 'run') throw new Error('expected run, phase is ' + s.live.phase); const w = s.people.find(a => a.id === s.live.pick);
      if (n < 4 || n % 9 === 0) { await says(/^Spinning$/, 'while spinning'); ok(await big.isDisabled(), 'the button is off while spinning'); if (n === 1) ok(!await p.locator('.bar').getByRole('button', { name: 'Not here' }).isVisible(), 'no Not here on the strip while spinning'); }
      await screen('while spinning'); if (await p.evaluate(([a, b]) => { const h = document.documentElement.outerHTML; return h.includes(a) || h.includes(b); }, [w.name, w.id]) && leaked++ < 3) ok(false, `draw ${n}: ${w.name} is in the page before the wall stops`);
      at = `draw ${n}: landing`; await go(5100); for (let i = 0; i < 6 && !(await S(p)).live.until; i++) await go(700);
      s = await S(p); if (!s.live.until) throw new Error(`no timer after the spin, phase ${s.live.phase}`);
      await says(/^Present$/, 'when called'); await screen('when called');
      if (n % 11 === 3) { at = `draw ${n}: timer runs out`; timedOut++; for (let i = 0; i < 5 && await phase(p) === 'called'; i++) await go(s.live.secs * 1000 + 500); ok(await phase(p) === 'missed', 'the timer ends as missed'); await go(700); } // a press just after the timer runs out is ignored, so wait as a person would
      else if (n % 7 === 2) { at = `draw ${n}: Not here`; notHere++; await tap(p.locator('.bar').getByRole('button', { name: 'Not here' })); ok(await phase(p) === 'missed', 'Not here ends as missed'); }
      else { at = `draw ${n}: Present`; await tap(strip); ok(await phase(p) === 'given', 'Present gives the prize'); }
      s = await S(p); await screen('after ' + s.live.phase);
      if (s.live.phase === 'missed' && changed < 3 && taken(s, c) < need[c] - 1) { at = `draw ${n}: Change to given`; await leave(); const b = p.getByRole('button', { name: 'Change to given' }).first(); if (await b.isVisible()) { await tap(b); ok((await S(p)).draws.at(-1).status === 'given', 'Change to given changes it'); changed++; } else ok(false, 'no "Change to given" button on Run after a miss'), changed = 9; await present(); }
      else if (s.live.phase === 'given' && putBack < 3 && n % 13 === 5 && taken(s, c) < need[c]) { at = `draw ${n}: Put back`; await leave(); const b = p.getByRole('button', { name: /^Put (this draw )?back/ }).first(); if (await b.isVisible()) { const before = s.draws.length; await tap(b); const y = p.locator('dialog[open] .main'); if (await y.count()) await y.click(); await go(100); ok((await S(p)).draws.length === before - 1, 'Put back removes the draw'); putBack++; } else ok(false, 'no "Put back" button on Run after a prize is given'), putBack = 9; await present(); }
      s = await S(p); if (['given', 'missed'].includes(s.live.phase)) { at = `draw ${n}: next`; const over = taken(s, s.live.cat) >= need[s.live.cat]; await says(over ? new RegExp(`^Finish the ${label[s.live.cat]}$`) : /^Next name$/, `after draw ${n} (${s.live.cat} ${taken(s, s.live.cat)} of ${need[s.live.cat]})`); await tap(strip); if (over) ok(await phase(p) === 'standby', 'finishing a round goes back to the event name'); }
    }
    at = 'checking the results';
    const s = await S(p), live = s.draws.filter(d => d.status === 'given'), count = (c, k) => live.filter(d => d.cat === c && d.key === k).length;
    ok(!now(s), `all rounds finished, stopped in ${now(s)} after ${n} draws`);
    ok(live.length === 65, '65 prizes given, got ' + live.length); ok(new Set(live.map(d => d.person)).size === live.length, 'no person won twice'); ok(new Set(s.draws.map(d => d.person)).size === s.draws.length, 'no person was called twice');
    const first = c => s.draws.findIndex(d => d.cat === c), before = i => s.draws.slice(0, i).filter(d => d.status === 'given');
    ok(before(first('major')).filter(d => d.cat === 'minor').length === 26, '26 Minor before the first Major'); ok(before(first('grand')).filter(d => d.cat === 'major').length === 26, '26 Major before the first Grand');
    for (let i = 1; i <= 13; i++) ok(count('minor', 'P' + i) === 2 && count('major', 'P' + i) === 2, `P${i} has ${count('minor', 'P' + i)} Minor and ${count('major', 'P' + i)} Major, wants 2 and 2`);
    ok(['BUK', 'KAD', 'BIN', 'PNK'].map(g => count('grand', g)).join() === '4,3,3,3', 'Groups 4, 3, 3, 3: ' + ['BUK', 'KAD', 'BIN', 'PNK'].map(g => count('grand', g)));
    ok(s.draws.every(d => { const a = s.people.find(a => a.id === d.person); return d.cat === 'grand' ? a.group === d.key : a.purok === d.key; }), 'every winner fits the Purok or Group');
    at = 'after the last round'; if (await phase(p) !== 'standby') await tap(strip); await go(300); await screen('when everything is drawn'); await leave(); await p.screenshot({ path: out + 'journey-raffle-finished.png' });
    const gen = p.getByRole('button', { name: /general draw/i }).first(); ok(await gen.isVisible() && !await gen.isDisabled(), 'General draw is open after the last round'); ok(await p.getByRole('button', { name: /wild card/i }).count(), 'Wild Card is offered after the last round');
    if (await gen.isVisible()) { await tap(gen); ok(await phase(p) === 'ready', 'General draw gets ready'); await screen('for the general draw'); }
    const wall = await p.evaluate(() => [...window.wall]), bad = wall.filter(t => PRIZE.test(t)); ok(!bad.length, 'the wall wrote: ' + bad.slice(0, 4));
    console.log(`  ${s.draws.length} draws on record, ${timedOut} timed out, ${notHere} not here, ${changed} changed to given, ${putBack} put back`); ok(changed && putBack, 'some were changed to given and some put back');
  } catch (e) { ok(false, `stopped at "${at}": ${e.message.split('\n').slice(0, 3).join(' | ')}`); await p.screenshot({ path: out + 'journey-raffle-stopped.png' }).catch(() => {}); }
  await x.close(); done(`whole raffle, ${((Date.now() - t0) / 1000).toFixed(0)} s`, x);
}

async function hard() {
  const x = await open({ w: 1280, h: 800 }), p = await x.page(); p.setDefaultTimeout(6000);
  try {
    at = 'slow connection'; await p.route('**/vendor/three.js', async r => { await new Promise(r => setTimeout(r, 2500)); r.continue().catch(() => {}); });
    await p.goto(x.url + '#screen'); await p.waitForTimeout(1100); ok(await p.evaluate(() => /YES 2026|Loading/.test(document.body.innerText)), 'slow connection: #screen is a blank white page while vendor/three.js loads (no event name, no Loading text)'); await p.screenshot({ path: out + 'journey-slow.png' }); await p.waitForSelector('canvas', { timeout: 8000 }); await p.unroute('**/vendor/three.js');
    at = 'set up'; await p.goto(x.url + '#start'); const admin = await makeAdmin(p); await addPractice(p); await p.evaluate(() => { location.hash = 'run'; }); await p.waitForSelector('.big .main');
    const big = p.locator('.big .main'), tap = async () => { await p.waitForTimeout(420); await big.click(); };
    at = 'reload while spinning'; await tap(); await tap(); await waitPhase(p, 'run', 3000); const pick = (await S(p)).live.pick; await p.waitForTimeout(800); await p.reload(); await p.waitForSelector('.big .main');
    ok(await phase(p) === 'run', 'still spinning after a reload, phase ' + await phase(p)); ok(!await p.evaluate(a => document.documentElement.outerHTML.includes(a), (await S(p)).people.find(a => a.id === pick).name), 'reload does not show the winner early');
    await waitTimer(p, 14000); ok((await S(p)).live.pick === pick, 'same winner after the reload'); ok((await S(p)).draws.length === 1, 'recorded once');
    at = 'reload during the timer'; const until = (await S(p)).live.until; await p.reload(); await p.waitForSelector('.big .main'); await p.waitForTimeout(1200); const L = (await S(p)).live; ok(L.phase === 'called' && L.until === until && L.pick === pick, 'same name and same time after a reload during the timer'); await tap(); ok(await phase(p) === 'given', 'Present works after a reload');
    at = 'fix a drawn name'; const who = (await S(p)).people.find(a => a.id === pick); await p.evaluate(() => { location.hash = 'names'; }); await p.waitForSelector('#nm'); await p.fill('[type=search]', who.name); await p.locator('tbody tr', { hasText: who.name }).first().getByRole('button', { name: /^Fix/ }).click(); await p.waitForSelector('dialog[open] #fx-n');
    ok(await p.locator('#fx-p').isDisabled() && await p.locator('#fx-g').isDisabled(), 'a drawn person can only have the spelling fixed'); await p.fill('#fx-n', 'Corrected Spelling'); await p.locator('dialog[open] .main').click(); ok((await S(p)).people.find(a => a.id === pick).name === 'Corrected Spelling', 'the spelling fix is saved'); await p.fill('[type=search]', '');
    const rm = p.locator('tbody tr', { hasText: 'Corrected Spelling' }).getByRole('button', { name: /^Remove/ }); await p.fill('[type=search]', 'Corrected'); if (await rm.count()) { await rm.first().click(); await p.waitForTimeout(200); const y = p.locator('dialog[open] .main'); if (await y.count()) await y.click(); } ok((await S(p)).people.some(a => a.id === pick), 'a drawn person cannot be removed');
    at = 'damaged data, second copy good'; await p.evaluate(k => localStorage.setItem(k, '{broken'), KEY); await p.reload(); await p.waitForTimeout(600); ok(await p.evaluate(async () => (await import('/js/store.js')).get().people.some(a => a.name === 'Corrected Spelling')), 'restored from the second copy'); ok(!await p.$('#st-n'), 'no first-Admin page when the copy is good');
    at = 'damaged data, both copies'; await p.evaluate(k => { localStorage.setItem(k, '{broken'); localStorage.setItem(k + ':copy', 'x'); }, KEY); await p.reload(); await p.waitForTimeout(600); const t = await p.evaluate(() => document.body.innerText); ok(/damaged/i.test(t), 'says the saved data is damaged: ' + t.replace(/\s+/g, ' ').slice(0, 140)); ok(await p.evaluate(k => localStorage.getItem(k + ':damaged'), KEY) === '{broken', 'the damaged text is kept'); await p.screenshot({ path: out + 'journey-damaged.png' });
    ok(await p.$('#st-n'), 'can make a new first Admin after damage'); if (await p.$('#st-n')) { await makeAdmin(p, admin); ok((await S(p)).people.length === 0, 'starts again with an empty list'); }
  } catch (e) { ok(false, `stopped at "${at}": ${e.message.split('\n').slice(0, 3).join(' | ')}`); await p.screenshot({ path: out + 'journey-hard-stopped.png' }).catch(() => {}); }
  await x.close(); done(`reload, fixes, damage, ${((Date.now() - t0) / 1000).toFixed(0)} s`, x);
}
await (process.argv[2] === 'hard' ? hard() : raffle()); process.exit();
