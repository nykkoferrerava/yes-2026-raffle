// What the client said they will do by hand, only with a mouse and keyboard. A picture of every step: out/journey-NN.png
import { open, ok, done, out, S, pin, phase, waitPhase, waitTimer, signIn, signOut, typeName } from './lib.mjs';
import fs from 'fs';
for (const f of fs.readdirSync(out)) if (/^journey-/.test(f)) fs.rmSync(out + f);
const t0 = Date.now(), x = await open(), p = await x.page(), k = p.keyboard; p.setDefaultTimeout(5000);
await p.addInitScript(() => { window.wall = new Set(); const f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (s, ...r) { if (window.wall.size < 5000) window.wall.add(String(s)); return f.call(this, s, ...r); }; });
let n = 0, at = 'start';
const shot = async label => { at = label; await p.screenshot({ path: `${out}journey-${String(++n).padStart(2, '0')}.png` }); console.log(`  step ${String(n).padStart(2, '0')} ${label} (${((Date.now() - t0) / 1000).toFixed(0)}s)`); };
const PRIZE = /\b(minor|major|grand|prizes?|wild card|winners?)\b|\b\d+ of \d+\b/i;
const nav = async h => { await p.click(`header a[href="#${h}"]`); await p.waitForSelector(`main.p-${h} h1`); };
const boxes = () => p.evaluate(() => { // things a person at this size would call cut off
  const r = []; if (document.documentElement.scrollWidth > innerWidth) r.push('page scrolls sideways');
  for (const e of document.querySelectorAll('button,a,input,select')) { const b = e.getBoundingClientRect(); if (b.width && getComputedStyle(e).visibility !== 'hidden' && (b.right > innerWidth + 1 || b.left < -1)) r.push('off screen: ' + (e.textContent || e.id).slice(0, 30)); }
  return r; });
const fits = async where => { const b = await boxes(); ok(!b.length, `${where}: ${b.slice(0, 3).join('; ')}`); };

try {
  const admin = { name: 'Ambey Reyes', user: 'ambey', pin: pin() }, e1 = { name: 'Joy Santos', user: 'joy', pin: pin() }, e2 = { name: 'Mark Cruz', user: 'mark', pin: pin() };
  at = 'open the empty site'; await p.goto(x.url); await p.waitForSelector('#st-n'); await shot('empty site'); ok(await p.evaluate(() => location.hash) === '#start', 'an empty site opens #start'); await fits('start');
  at = 'make the Admin sign-in'; await p.click('#st-n'); await k.type(admin.name); await k.press('Tab'); await k.type(admin.user); await k.press('Tab'); await k.type(admin.pin); await shot('first Admin form filled'); await p.click('text=Create the Admin sign-in');
  await p.waitForSelector('#nm'); await shot('landed on Names'); ok(await p.evaluate(() => location.hash) === '#names', 'first Admin lands on Names'); await fits('Names');
  at = 'open Team'; await nav('team'); await p.waitForSelector('#tm-n'); await shot('Team'); await fits('Team');
  at = 'add two Encoders';
  for (const e of [e1, e2]) { await p.fill('#tm-n', e.name); await p.fill('#tm-u', e.user); await p.fill('#tm-p', e.pin); await p.selectOption('#tm-r', 'Encoder'); await p.getByRole('button', { name: 'Add person' }).click(); await p.waitForFunction(u => document.querySelector('tbody')?.textContent.includes(u), e.name); }
  await shot('two Encoders added'); ok((await S(p)).team.length === 3, 'team has 3 people');
  at = 'sign out'; await signOut(p); await shot('signed out');
  at = 'try a wrong PIN'; await p.fill('#u', e1.user); await p.fill('#p', e1.pin === '000000' ? '000001' : '000000'); await p.press('#p', 'Enter'); await p.getByText('That username and PIN do not match.').waitFor(); await shot('wrong PIN'); ok(await p.$('#u'), 'still on sign-in after a wrong PIN');
  at = 'sign in as Encoder 1'; await signIn(p, e1); await p.waitForSelector('#nm'); await shot('Encoder 1 signed in'); ok(await p.evaluate(() => location.hash) === '#names', 'Encoder lands on Names');
  const links = await p.$$eval('header a[href^="#"]', a => a.filter(e => e.offsetWidth && !['#', '#screen'].includes(e.getAttribute('href'))).map(e => e.getAttribute('href'))); ok(links.every(l => l === '#names'), 'Encoder sees only Names in the header: ' + links);
  for (const h of ['run', 'team']) { at = 'Encoder tries #' + h; await p.evaluate(h => { location.hash = h; }, h); await p.waitForTimeout(150); ok(await p.evaluate(() => location.hash) === '#names' && await p.$('#nm') && !await p.$('#tm-n') && !await p.$('.big'), `Encoder refused at #${h}`); if (h === 'run') await shot('refused at #run'); }
  const A = [['Maria Santos', 1, 'BUK'], ['Juan Dela Cruz', 2, 'KAD'], ['Ana Reyes', 3, 'BIN'], ['Pedro Bautista', 4, 'PNK'], ['Liza Aquino', 12, 'BUK'], ['Ramon Garcia', 13, 'KAD']];
  const B = [['Josefina Mendoza', 5, 'BIN'], ['Carlo Villanueva', 6, 'PNK'], ['Niño De Leon', 7, 'BUK'], ['Grace Navarro', 8, 'KAD'], ['Arnel Pascual', 9, 'BIN'], ['Teresa Ramos', 10, 'PNK']];
  const check = async (list, from) => { const got = (await S(p)).people.slice(from); ok(got.length === list.length, `${list.length} names saved by keyboard, got ${got.length}`); list.forEach(([nm, pu, gr], i) => ok(got[i]?.name === nm && got[i]?.purok === 'P' + pu && got[i]?.group === gr, `typed ${nm}, P${pu}, ${gr}; saved ${got[i] && [got[i].name, got[i].purok, got[i].group].join(', ')}`)); };
  at = 'type 6 names'; for (const [i, a] of A.entries()) { await typeName(p, ...a); if (!i) await shot('first name added'); } await check(A, 0); await shot('six names typed'); ok(await p.evaluate(() => document.activeElement?.id === 'nm'), 'cursor goes back to Name after Add'); ok((await p.textContent('.count b')).trim() === '6', 'count shows 6');
  await signOut(p);
  at = 'sign in as Encoder 2'; await signIn(p, e2); await p.waitForSelector('#nm'); for (const a of B) await typeName(p, ...a); await check(B, 6); await shot('Encoder 2 typed six');
  at = 'name already on the list'; await p.click('#nm'); await k.type('maria  santos'); await k.press('Enter'); await p.getByText('Already on the list').first().waitFor(); await shot('duplicate name'); ok((await S(p)).people.length === 12, 'duplicate not added'); await p.fill('#nm', '');
  await signOut(p);
  at = 'sign in as Admin'; await signIn(p, admin); await shot('Admin signed in'); ok(await p.evaluate(() => location.hash) === '#run', 'Admin with names lands on Run');
  at = 'add practice names';
  const find = () => p.getByRole('button', { name: /practice/i }).filter({ hasNotText: /remove/i }).first();
  let where = ''; for (const h of ['names', 'setup', 'run']) { if (!await p.$(`header a[href="#${h}"]`)) continue; await nav(h); if (await find().isVisible()) { where = h; break; } }
  ok(where, 'a button to add practice names exists on Names, Setup or Run'); if (where) { await shot('practice button on ' + where); await find().click(); const yes = p.locator('dialog[open] .main'); if (await yes.count()) await yes.click(); await p.waitForTimeout(250); await shot('practice names added'); }
  ok((await S(p)).people.length > 100, 'practice names are in');
  at = 'choose 10 seconds in Setup'; await nav('setup'); await shot('Setup'); await fits('Setup'); const ten = p.getByRole('button', { name: /^10 seconds$/ }).or(p.getByLabel(/^10 seconds$/)); ok(await ten.count(), 'Setup offers 10 seconds'); if (await ten.count()) await ten.first().click();
  at = 'go to Run'; await nav('run'); await p.waitForSelector('.big .main'); await p.waitForTimeout(900); await shot('Run page'); await fits('Run');
  at = 'Present full screen'; await p.getByRole('button', { name: 'Present full screen' }).click(); await p.waitForSelector('.frame.on'); await p.waitForSelector('.bar .main'); await p.waitForTimeout(900); await shot('presenting');
  ok((await p.textContent('.bar .main')).trim() === 'Show the names', 'strip button on the event name says Show the names, shows ' + await p.textContent('.bar .main'));
  ok(await p.evaluate(() => { const r = document.querySelector('.frame').getBoundingClientRect(); return r.width >= innerWidth - 1 && r.height >= innerHeight - 1 && r.left <= 0 && r.top <= 0; }), 'presented stage fills the whole screen');
  ok(await p.evaluate(() => !document.querySelector('header')?.checkVisibility() || !document.elementFromPoint(innerWidth / 2, 10)?.closest('header')), 'the header is hidden or covered while presenting');
  const hall = async when => { const t = await p.evaluate(() => { const f = document.querySelector('.frame'); return [f.innerText, ...[...f.querySelectorAll('*')].map(e => [e.getAttribute('aria-label'), e.title].join(' '))].join(' '); }); ok(await p.$('.frame .bar'), `${when}: the strip is inside .frame`); const m = t.match(PRIZE); ok(!m, `full screen, ${when}: the hall can read "${m?.[0]}" in "${t.replace(/\s+/g, ' ').trim().slice(0, 140)}"`); };
  await hall('waiting');
  ok(!await p.locator('.bar').getByRole('button', { name: 'Not here' }).isVisible(), 'strip offers Not here when nobody has been called');
  const results = [], key = async name => { await p.waitForTimeout(420); await k.press(name); };
  const go = async (how, i) => { // one draw by keyboard alone
    at = `draw ${i}: Space to get ready`; await key('Space'); await waitPhase(p, 'ready', 3000); await p.waitForTimeout(500); await shot(`draw ${i} ready`); await hall('ready');
    at = `draw ${i}: Space to start`; await key('Space'); await waitPhase(p, 'run', 3000); const s = await S(p), w = s.people.find(a => a.id === s.live.pick);
    await p.waitForTimeout(1500); await shot(`draw ${i} spinning`); await hall('spinning');
    ok(await p.evaluate(([nm, id]) => { const h = document.documentElement.outerHTML; return !h.includes(nm) && !h.includes(id); }, [w.name, w.id]), `draw ${i}: the winner ${w.name} is in the page while the wall still spins`);
    at = `draw ${i}: wait for the winner`; await waitTimer(p); await p.waitForTimeout(700); await shot(`draw ${i} winner called`); await hall('winner called');
    const shown = await p.evaluate(() => document.querySelector('.frame').innerText); ok(!shown.trim() || shown.toLowerCase().includes(w.name.toLowerCase()) || /please come forward/i.test(shown), `draw ${i}: stage words after the stop: ${shown.slice(0, 80)}`);
    at = `draw ${i}: move the mouse for the strip`; await p.mouse.move(600 + i * 20, 500); await p.mouse.move(640 + i * 20, 520); await p.waitForTimeout(400); await shot(`draw ${i} strip shown over the winner`);
    const under = await p.evaluate(() => { const b = document.querySelector('.bar').getBoundingClientRect(); return [...document.querySelectorAll('.frame .words *')].filter(e => !e.children.length && e.textContent && e.getBoundingClientRect().bottom > b.top + 2 && e.getBoundingClientRect().top < b.bottom).map(e => e.textContent); });
    ok(!under.length, `draw ${i}: the strip covers the stage words when the mouse moves: ${under.join(', ')}`); ok(await p.locator('.bar').getByRole('button', { name: 'Not here' }).isVisible(), `draw ${i}: Not here is on the strip while a name is called`);
    at = `draw ${i}: ${how}`;
    if (how === 'Enter') { await key('Enter'); await waitPhase(p, 'given', 3000); } else if (how === 'N') { await key('n'); await waitPhase(p, 'missed', 3000); } else { await waitPhase(p, 'missed', 14000); }
    await p.waitForTimeout(900); await shot(`draw ${i} ${how === 'Enter' ? 'given' : how === 'N' ? 'not here (N)' : 'timer ran out'}`); await hall(how === 'Enter' ? 'given' : 'missed');
    results.push({ name: w.name, result: how === 'Enter' ? 'Given' : 'Missed' });
  };
  await go('Enter', 1); await go('timer', 2); await go('N', 3);
  at = 'leave full screen'; ok(await p.getByRole('button', { name: 'Leave full screen' }).isVisible() || await p.mouse.move(700, 450).then(() => true), 'Leave full screen button'); await p.mouse.move(700, 500); await p.getByRole('button', { name: 'Leave full screen' }).click(); await p.waitForSelector('.frame.on', { state: 'detached' }); ok(!await p.$('.bar'), '.bar gone after leaving'); await p.waitForTimeout(700); await shot('back on Run'); await fits('Run after presenting');
  at = 'check Winners'; await nav('winners'); await p.waitForSelector('tbody tr'); await shot('Winners'); await fits('Winners');
  const rows = await p.$$eval('tbody tr', r => r.map(e => e.textContent)); ok(rows.length === 3, 'Winners has 3 rows, got ' + rows.length); for (const r of results) { const row = rows.find(t => t.includes(r.name)); ok(row && row.includes(r.result), `Winners shows ${r.name} as ${r.result}: ${row || 'no row'}`); }
  at = 'sign out at the end'; await signOut(p); await shot('signed out at the end');
  const wall = await p.evaluate(() => [...window.wall]); const bad = wall.filter(t => PRIZE.test(t)); ok(!bad.length, 'the wall itself wrote: ' + bad.slice(0, 4));
} catch (e) { ok(false, `stopped at "${at}": ${e.message.split('\n').slice(0, 4).join(' | ')}`); await p.screenshot({ path: out + 'journey-stopped.png' }).catch(() => {}); }
await x.close(); done(`journey, ${((Date.now() - t0) / 1000).toFixed(0)} s`, x); process.exit();
