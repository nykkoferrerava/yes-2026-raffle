// What a first-time user tripped over on 23 December, one check for each.
import { addNames } from '../names.mjs';
import { open, ok, done, out, S } from './lib.mjs';
const x = await open({ w: 1366, h: 768 }), p = await x.page(), k = p.keyboard, live = async () => (await S(p)).live;
const until = (f, a) => p.waitForFunction(f, a, { timeout: 14000 }), phase = ph => until(ph => JSON.parse(localStorage.getItem('yes2026:v2')).live.phase === ph, ph), timer = () => until(() => JSON.parse(localStorage.getItem('yes2026:v2')).live.until > 0);
const admin = async (p, x) => { await p.goto(x.url); await p.fill('#st-n', 'Ann Reyes'); await p.fill('#st-u', 'ann'); await p.fill('#st-p', '482915'); await p.keyboard.press('Enter'); await p.waitForSelector('#nm'); };
await admin(p, x);
for (const [typed, said] of [['99', 'P99'], ['19', 'P19'], ['130', 'P130'], ['0', 'P0']]) { await p.fill('#nm', 'Wrong Purok'); await p.focus('#nm'); await k.press('Enter'); await k.type(typed); const t = await p.textContent('.status'); ok(t.includes(`There is no ${said}.`), `typing ${typed}: ${t}`); ok(!await p.$('.pick.p [aria-checked=true]'), typed + ' leaves no Purok chosen'); await p.fill('#nm', ''); }
await p.fill('#nm', 'Right Purok'); await k.press('Enter'); await k.type('9ka'); await k.press('Enter'); let s = await S(p); ok(s.people.length === 1 && s.people[0].purok === 'P9' && s.people[0].group === 'KAD', 'a right number still works'); ok(/Added Right Purok/.test(await p.textContent('.status')), 'says what was added');
await addNames(p); await p.click('nav >> text=Run the raffle'); await p.waitForSelector('.frame canvas'); await p.waitForTimeout(700); await p.click('text=Present full screen'); await p.waitForSelector('.frame.on');
// everybody on the wall is there once
await k.press('Space'); await phase('ready');
await p.waitForTimeout(500); await k.press('Space'); await phase('run'); await phase('called'); await k.press('n'); await k.press('Enter'); ok((await live()).phase === 'called', 'keys pressed as the wall stops decide nothing');
await timer(); await p.waitForTimeout(400); await k.press('n'); await phase('missed'); ok(/Not here/.test(await p.textContent('.frame .words')) && !/Time's up/.test(await p.textContent('.frame .words')), 'Not here does not say the time is up');
await p.mouse.move(400, 300); await p.mouse.move(420, 310); await p.waitForSelector('.bar.up'); await p.waitForTimeout(300); await p.screenshot({ path: out + 'client-strip.png' });
await p.click('.bar >> text=Change to given'); await phase('given'); await p.mouse.move(500, 300); await p.click('.bar >> text=Put back'); await p.waitForTimeout(250);
const d = await p.evaluate(() => { const d = document.querySelector('dialog[open]'), b = d?.getBoundingClientRect(), t = d && document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!d && d.contains(t) && b.top >= 0 && b.bottom <= innerHeight; }); ok(d, 'the question can be seen and used in full screen'); await p.screenshot({ path: out + 'client-question.png' });
await k.press('Space'); await p.waitForTimeout(200); ok(!await p.$('dialog') && (await S(p)).draws.length === 1, 'Space on the question means Cancel, and the draw is kept'); await p.mouse.move(520, 330); await p.click('.bar >> text=Put back'); await p.click('dialog button.main'); await phase('standby'); ok((await S(p)).draws.length === 0, 'the draw is undone from full screen');
await p.waitForTimeout(700); await k.press('Space'); await phase('ready'); await p.waitForTimeout(400); await k.press('Space'); await timer(); await p.waitForTimeout(400); await k.press('Enter'); await phase('given'); await k.press('Escape'); await p.waitForTimeout(400);
s = await S(p); ok(s.people.length === 131 && s.draws.length === 1 && s.live.phase === 'given', 'after Escape every name and the draw are still there'); await x.close();
const m = await open({ w: 390, h: 844, mobile: true }), q = await m.page(); await admin(q, m); const seen = sel => q.$eval(sel, e => { const b = e.getBoundingClientRect(), t = document.querySelector('.top').getBoundingClientRect(); return !!e.textContent && b.top >= t.bottom - 1 && b.bottom <= innerHeight; });
await q.fill('#nm', 'Phone Person'); await q.click('.entry .btn.main'); await q.waitForTimeout(250); ok(await seen('.status'), 'phone: "Choose a Purok." can be seen'); await q.screenshot({ path: out + 'client-phone-1.png' });
await q.click('.pick.p button >> nth=2'); await q.click('.pick.g button >> nth=1'); await q.click('.entry .btn.main'); await q.waitForTimeout(300); ok(/Added Phone Person/.test(await q.textContent('.status')) && await seen('.status'), 'phone: "Added" can be seen'); await q.screenshot({ path: out + 'client-phone-2.png' });
await m.close(); done('first-time user', x, m); process.exit();
