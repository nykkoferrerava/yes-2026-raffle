// Presses that arrive a moment too late, two Admins at once, and the clicker after a click in the header.
import { open, ok, done, out, S, phase, waitPhase, waitTimer, makeAdmin, signOut, signIn, KEY } from './lib.mjs';
const setup = async (o = {}) => {
  const x = await open(o), p = await x.page(); await p.goto(x.url); await makeAdmin(p); await p.waitForSelector('#nm'); await p.click('text=Add practice names');
  await p.evaluate(async () => (await import('/js/store.js')).change(S => { S.event.secs = 10; S.event.fx = false; })); await p.evaluate(() => { location.hash = 'run'; }); await p.waitForSelector('.run .big .main'); await p.waitForTimeout(700); return { x, p };
};
const missedNow = p => p.waitForFunction(k => JSON.parse(localStorage.getItem(k)).live.phase === 'missed', KEY, { polling: 'raf', timeout: 16000 });
async function desk() { // Present clicked just as the timer runs out
  const { x, p } = await setup(), b = await p.locator('.run .big .main').boundingBox(), click = () => p.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await click(); await waitPhase(p, 'ready'); await p.waitForTimeout(700); await click(); await waitTimer(p); await missedNow(p); await p.waitForTimeout(80); await click(); await p.waitForTimeout(200);
  ok(await phase(p) === 'missed', 'desk: a click 80 ms after zero does not go on to the next name'); ok(await p.getByRole('button', { name: 'Change to given' }).isVisible(), 'desk: Change to given is still there');
  await p.waitForTimeout(600); await click(); await p.waitForTimeout(200); ok(await phase(p) === 'ready', 'desk: the next click works'); return x;
}
async function strip() { // the same in full screen
  const { x, p } = await setup({ w: 1366, h: 768 }); await p.getByRole('button', { name: 'Present full screen' }).click(); await p.waitForTimeout(900);
  await p.keyboard.press('Space'); await waitPhase(p, 'ready'); await p.waitForTimeout(700); await p.keyboard.press('Space'); await waitTimer(p); await p.waitForTimeout(8500); await p.mouse.move(300, 300); await p.mouse.move(330, 320); await p.waitForSelector('.bar.up'); await p.waitForTimeout(250);
  const b = await p.locator('.bar .main').boundingBox(); await missedNow(p); await p.waitForTimeout(80); await p.mouse.click(b.x + 60, b.y + b.height / 2); await p.waitForTimeout(200);
  ok(await phase(p) === 'missed', 'strip: a click 80 ms after zero does not go on to the next name'); return x;
}
async function header() { // Space after a click in the header, then two Admins pressing together
  const { x, p } = await setup();
  await p.click('header a[href="#run"]'); await p.waitForTimeout(700); await p.keyboard.press('Space'); await p.waitForTimeout(300); ok(await phase(p) === 'ready', 'Space works after clicking the page link');
  await p.click('text=Remove practice names'); await p.click('dialog[open] button[value=no]'); await p.waitForTimeout(700); await p.keyboard.press('Space'); await p.waitForTimeout(300);
  ok(await p.locator('dialog[open]').count() === 0 && await phase(p) === 'run', 'Space works after a cancelled question in the header');
  const q = await x.c.newPage(); await q.addInitScript(([k, u]) => sessionStorage.setItem(k + ':me', u), [KEY, 'boss']); await q.goto(x.url + '#run'); await q.waitForSelector('.run .big .main');
  await waitTimer(p); await p.waitForTimeout(700); await p.keyboard.press('Enter'); await waitPhase(p, 'given'); await p.waitForTimeout(800);
  await p.keyboard.press('Space'); await q.waitForTimeout(120); await q.keyboard.press('Space'); await q.waitForTimeout(300); ok(await phase(p) === 'ready', 'two Admins press Space together: one step, not a spin nobody meant to start');
  await q.waitForTimeout(500); await q.keyboard.press('Space'); await q.waitForTimeout(300); ok(await phase(p) === 'run', 'the second Admin can go on after that'); return x;
}
async function forgotten() { // the only Admin forgot the username or PIN
  const x = await open({ w: 1200, h: 900 }), p = await x.page(), link = p.getByRole('button', { name: 'Forgot your sign-in?' }), set = f => p.evaluate(async f => (await import('/js/store.js')).change(new Function('S', f)), f);
  await p.goto(x.url); const a = await makeAdmin(p); await p.waitForSelector('#nm'); await p.click('text=Add practice names'); await p.waitForTimeout(200); await signOut(p);
  await link.click(); await p.waitForSelector('dialog[open]'); await p.waitForTimeout(150); await p.screenshot({ path: out + 'forgot.png' });
  ok(/130 names/.test(await p.textContent('dialog')) && await p.locator('dialog .danger').isDisabled(), 'forgot: says what is removed and needs the word typed'); await p.click('dialog >> text=Cancel'); await p.waitForTimeout(150); ok((await S(p)).people.length === 130, 'forgot: Cancel keeps everything');
  await set("S.event.closed = true"); await link.click(); await p.waitForTimeout(200); ok(!await p.locator('dialog[open]').count() && /another Admin/.test(await p.textContent('.toast')), 'forgot: nothing can be removed once the list is closed'); await set("S.event.closed = false");
  await signIn(p, a); await p.waitForSelector('.top'); ok((await S(p)).people.length === 130, 'forgot: the old sign-in still works after Cancel'); await signOut(p);
  await link.click(); await p.fill('#ask-type', 'DELETE'); await p.click('dialog .danger'); await p.waitForSelector('#st-n'); const s = await S(p); ok(!s.team.length && !s.people.length && !s.draws.length, 'forgot: starts again empty');
  await makeAdmin(p, { name: 'New Admin', user: 'newboss', pin: '000000' }); await p.waitForSelector('#nm'); ok((await S(p)).team[0].user === 'newboss', 'forgot: a new Admin can be made');
  const m = await open({ w: 390, h: 844, mobile: true }), q = await m.page(); await q.goto(m.url); await makeAdmin(q); await q.waitForSelector('#nm'); await signOut(q); await q.screenshot({ path: out + 'forgot-phone.png' }); ok(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'forgot: fits a phone'); await m.close(); return x;
}
const xs = await Promise.all([desk(), strip(), header(), forgotten()]); for (const x of xs) await x.close(); done('late presses', ...xs); process.exit();
