// The client's own path through the team pages, by hand: first Admin, Encoders, names, and back to the raffle.
import { open, ok, done, out } from './lib.mjs';
const x = await open({ w: 1440, h: 900 }), p = await x.page();
p.setDefaultTimeout(5000);
const data = () => p.evaluate(() => JSON.parse(localStorage.getItem('yes2026:v2')));
const hash = () => p.evaluate(() => location.hash);
const at = async h => { await p.waitForFunction(h => location.hash === h, h); };
const text = sel => p.locator(sel).first().innerText();
const toast = async want => { await p.waitForSelector(`.toast:has-text("${want}")`); ok(true, want); };
const button = name => p.getByRole('button', { name, exact: true });
let step = '';

// Nothing cut off or running past the edge, at the three widths. Takes a picture of each.
async function widths(tag) {
  for (const [w, h] of [[390, 844], [1024, 768], [1440, 900]]) {
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(120);
    const bad = await p.evaluate(() => {
      const W = document.documentElement.clientWidth, list = [];
      if (document.documentElement.scrollWidth > W) list.push('page is ' + (document.documentElement.scrollWidth - W) + 'px too wide');
      for (const e of document.querySelectorAll('button,a,input,select,h1,h2,p,td,th,li,label,strong,span,b,.scroll')) {
        const r = e.getBoundingClientRect(); if (!r.width || e.closest('.log')) continue;
        if (r.right > W + 1 || r.left < -1) list.push('outside: ' + e.tagName + ' ' + (e.textContent || e.id).slice(0, 30));
        else if (e.clientWidth && !e.matches('input,select') && e.scrollWidth > e.clientWidth + 1) list.push('cut off: ' + e.tagName + ' ' + e.textContent.slice(0, 30));
      }
      return [...new Set(list)].slice(0, 5);
    });
    ok(!bad.length, `${tag} at ${w}: ${bad.join('; ')}`);
    await p.screenshot({ path: `${out}pages-${w}-${tag}.png`, fullPage: true });
  }
}
async function signIn(user, pin) { await p.fill('#u', user); await p.fill('#p', pin); await p.press('#p', 'Enter'); }
const signOut = async () => { await button('Sign out').click(); await at('#signin'); await p.waitForSelector('#u'); };
async function addPerson(name, user, pin, role = 'Encoder') { await p.fill('#tm-n', name); await p.fill('#tm-u', user); await p.fill('#tm-p', pin); await p.selectOption('#tm-r', role); await button('Add person').click(); await toast(name + ' can sign in now'); }
// Keyboard only, starting with the cursor in Name.
async function typeName(name, purok, group) { const k = p.keyboard; await k.type(name); await k.press('Enter'); await k.type(purok); await k.type(group); await k.press('Enter'); }

try {
  step = 'first Admin';
  await p.goto(x.url); await p.waitForSelector('#st-n'); ok(await hash() === '#start', 'empty site opens on #start');
  await p.goto(x.url + '#team'); await p.waitForSelector('#st-n'); ok(await hash() === '#start', 'no team: any address gives #start');
  await widths('start');
  await button('Create the Admin sign-in').click(); ok(await text('.door .err') === 'Type your name.', 'empty form says what is missing');
  await p.fill('#st-n', 'Maria Santos'); await p.fill('#st-u', 'Maria'); await p.fill('#st-p', '12');
  await button('Show').click(); ok(await p.getAttribute('#st-p', 'type') === 'text', 'Show shows the PIN');
  await p.press('#st-p', 'Enter'); ok(/6 numbers/.test(await text('.door .err')), 'short PIN refused');
  await p.fill('#st-p', '111111'); await p.press('#st-p', 'Enter'); await at('#names'); await p.waitForSelector('#nm');
  ok((await text('.top .who')).includes('Maria Santos, Admin'), 'header shows who and role');
  ok(await p.evaluate(() => document.activeElement.id) === 'nm', 'cursor starts in Name');
  await widths('names-empty');

  step = 'Team';
  await p.click('nav >> text=Team'); await p.waitForSelector('#tm-n');
  await addPerson('Jun Reyes', 'jun', '222222'); await addPerson('Liza Cruz', 'liza', '333333');
  await p.fill('#tm-n', 'Other'); await p.fill('#tm-u', 'JUN'); await p.fill('#tm-p', '444444'); await button('Add person').click(); ok(await text('.add .err') === 'That username is taken.', 'usernames ignore capitals');
  ok(await p.locator('tbody tr').count() === 3, 'three sign-ins');
  ok(await button('Remove Maria Santos').count() === 0 && await button('Remove Jun Reyes').count() === 1, 'the only Admin cannot remove themselves');
  await p.waitForSelector('.toast', { state: 'detached' });
  await widths('team');

  step = 'sign in';
  await signOut(); await widths('signin');
  await signIn('jun', '000000'); await p.waitForSelector('.door .err:has-text("That username and PIN do not match.")');
  ok(await p.inputValue('#u') === 'jun' && await p.evaluate(() => document.activeElement.id) === 'p', 'after a wrong PIN: username kept, cursor in PIN');
  await signIn('JUN', '222222'); await at('#names'); await p.waitForSelector('#nm');
  ok(await p.locator('.top nav a').count() === 1, 'Encoder sees only Names');
  ok(await button('Add practice names').isHidden() && await p.locator('.tally').isHidden(), 'Encoder has no practice button or Purok counts');
  for (const a of ['#team', '#setup', '#run']) { await p.evaluate(a => { location.hash = a; }, a); await at('#names'); }
  await toast('Only Admins can open that page.');

  step = 'typing 20 names';
  await p.click('#nm');
  const first = [['Ana Dizon', '1', 'bu'], ['Ben Ramos', '12', 'k'], ['Carla Lim', '13', 'p'], ['Dario Uy', '3', 'bi']];
  for (const [n, k, g] of first) await typeName(n, k, g);
  for (let i = 5; i <= 20; i++) await typeName(`Person ${String.fromCharCode(64 + i)} Santos`, String(2 + (i % 8)), ['bu', 'k', 'bi', 'p'][i % 4]);
  let S = await data();
  ok(S.people.length === 20, `20 names typed by keyboard, got ${S.people.length}`);
  ok(first.every(([n, k, g]) => S.people.some(q => q.name === n && q.purok === 'P' + k && q.group.toLowerCase().startsWith(g))), 'Purok and Group land right, "1" then "bu" too');
  ok((await text('tbody tr')).includes('Person T Santos'), 'newest on top');
  await p.keyboard.type('ana  dizon'); ok(/Already on the list: Ana Dizon.*added by Jun Reyes/.test(await text('#nm-err')), 'duplicate says who added it');
  await p.keyboard.press('Enter'); ok((await data()).people.length === 20 && await p.evaluate(() => document.activeElement.id) === 'nm', 'duplicate is not added');
  await p.fill('#nm', '');
  await p.fill('input[type=search]', 'carla'); ok(await p.locator('tbody tr').count() === 1, 'search');
  await button('Fix Carla Lim').click(); await p.fill('#fx-n', 'Carla Lim Reyes'); await p.press('#fx-n', 'Enter'); await toast('Saved');
  ok(await button('Remove Carla Lim Reyes').count() === 0, 'Encoder cannot remove');
  await signOut(); await signIn('liza', '333333'); await at('#names'); await p.waitForSelector('#nm');
  ok(await p.inputValue('input[type=search]') === '' && await p.inputValue('#nm') === '', 'the next person gets a clean page');
  ok(await button('Fix Ana Dizon').count() === 0, 'an Encoder cannot fix another one\'s name');

  step = 'Admin again';
  await signOut(); await signIn('maria', '111111'); await at('#run');
  ok(true, 'Admin with names lands on the raffle');
  await p.click('nav >> text=Names'); await p.waitForSelector('#nm');
  await p.selectOption('select[aria-label="Show one Purok"]', 'P12'); ok(await p.locator('tbody tr').count() === 1, 'Purok filter'); await p.selectOption('select[aria-label="Show one Purok"]', '');
  await button('Remove Dario Uy').click(); await p.locator('dialog >> text=Remove').last().click(); await p.waitForFunction(() => document.querySelectorAll('tbody tr').length === 19);
  ok(/No Purok has enough names yet/.test(await text('.short')), 'short Puroks are said plainly');
  await widths('names-typed');
  await p.reload(); await p.waitForSelector('#nm'); ok((await text('.top .who')).includes('Maria Santos'), 'reload keeps you signed in');

  step = 'practice names';
  await button('Add practice names').click(); await p.waitForSelector('.practice:visible');
  ok((await text('.practice')).includes('130 practice names are in the list. Take them out before the event.'), 'practice note');
  ok((await text('tbody tr')).includes('Practice'), 'practice rows are marked');
  ok(await button('Add practice names').isHidden() && await p.locator('.short p').count() === 0, 'button goes away, no Purok short');
  await widths('names-practice');
  await p.click('nav >> text=Setup'); await p.waitForSelector('.set'); ok(await p.locator('.practice:visible').count() === 1, 'note is on every team page');
  await button('10 seconds').click(); ok((await data()).event.secs === 10, 'time to come forward saves');
  await widths('setup');
  await p.click('nav >> text=Names'); await p.waitForSelector('#nm');
  await button('Remove practice names').click(); await p.locator('dialog >> text=Cancel').click(); ok((await data()).people.length === 149, 'Cancel keeps them');
  await button('Remove practice names').click(); await p.locator('dialog button.full').click(); await p.waitForSelector('.practice', { state: 'hidden' });
  ok((await data()).people.length === 19, 'practice names out, typed names stay');

  step = 'spinning';
  // The spin itself belongs to the raffle pages; here the saved state is put into a spin to see that Names holds still.
  await p.evaluate(async () => { const m = await import('/js/store.js'); m.change(S => { S.live = { phase: 'run', cat: 'minor', pick: S.people[0].id, draw: 'd1', at: Date.now(), land: 5000, driver: m.TAB }; }); });
  await p.locator('tbody .btn:has-text("Fix")').first().click(); await toast('Wait for the spin to finish.');
  await p.locator('tbody .btn:has-text("Remove")').first().click(); await toast('Wait for the spin to finish.');
  ok(await p.locator('dialog').count() === 0, 'no dialog during the spin');
  const won = await p.evaluate(async () => { const m = await import('/js/store.js'); return m.change(S => { const w = S.people[0]; S.draws.push({ id: 'd1', person: w.id, cat: 'minor', key: w.purok, at: Date.now(), status: 'given' }); S.live = { phase: 'standby' }; return w.name; }); });
  await button('Fix ' + won).click(); ok(await p.locator('#fx-p').isDisabled() && await p.locator('#fx-g').isDisabled(), 'a drawn person: spelling only'); await p.locator('dialog >> text=Cancel').click();
  await button('Remove ' + won).click(); await toast('This person has been drawn.');

  step = 'Setup';
  await p.click('nav >> text=Setup'); await p.waitForSelector('.set');
  await button('Clear the draws, keep the names').click(); await p.fill('#ask-type', 'CLEAR'); await p.locator('dialog button.full').click(); await toast('Every draw cleared');
  S = await data(); ok(!S.draws.length && S.people.length === 19, 'draws cleared, names kept');
  await button('Start again with nothing').click(); ok(await p.locator('dialog button.full').isDisabled(), 'DELETE must be typed');
  await p.fill('#ask-type', 'DELETE'); await p.locator('dialog button.full').click(); await at('#start'); await p.waitForSelector('#st-n');
  S = await data(); ok(!S.team.length && !S.people.length, 'everything gone');

  step = 'damaged data';
  await p.evaluate(() => { localStorage.setItem('yes2026:v2', '{broken'); localStorage.setItem('yes2026:v2:copy', '{broken'); });
  await p.reload(); await p.waitForSelector('#st-n');
  ok((await text('.door')).includes('damaged'), 'damaged data says so');
  ok(await p.evaluate(() => localStorage.getItem('yes2026:v2:damaged')) === '{broken', 'a copy is kept');
  await p.fill('#st-n', 'Maria Santos'); await p.fill('#st-u', 'maria'); await p.fill('#st-p', '111111'); await p.press('#st-p', 'Enter'); await at('#names'); await p.waitForSelector('#nm');
  ok(!(await data()).damaged, 'fresh start after damage');
} catch (e) { ok(false, `${step}: ${e.message.split('\n').slice(0, 3).join(' ')}`); await p.screenshot({ path: out + 'pages-stopped.png' }); }
await x.close(); done('pages', x); process.exit();
