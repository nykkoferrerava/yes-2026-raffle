// Opens the right page for the address, checks who may see it, and keeps it up to date.
import * as store from './store.js';
import * as game from './game.js';
import * as sound from './sound.js';
import { told } from './told.js';
import { h, toast, plural, notSaved, ask, release, DEVICE } from './dom.js';
const { get, me, isAdmin } = store, app = document.getElementById('app');

// Each page is loaded when it is first opened, so one broken file never blanks the whole site.
const PAGES = [
  ['names', 'Names', () => import('./names.js')],
  ['run', 'Run the raffle', () => import('./run.js'), true],
  ['winners', 'Winners', () => import('./winners.js'), true],
  ['prizes', 'Prizes', () => import('./prizes.js'), true],
  ['team', 'Team', () => import('./team.js'), true],
  ['setup', 'Setup', () => import('./setup.js'), true],
];
const door = () => import('./door.js');
let page = null, shell = null, shown = '', turn = 0;
const home = () => (isAdmin() && get().people.length ? 'run' : 'names');

// Builds one page into `into` once its file has arrived, unless someone has moved on by then.
async function open(mine, loader, fn, into) {
  const wait = h('p.boot' + (fn === 'screenPage' ? '.dark' : ''), {}, fn === 'screenPage' ? get().event.short : 'Loading…'), t = setTimeout(() => into.append(wait), fn === 'screenPage' ? 0 : 250);
  const arrived = () => { clearTimeout(t); wait.remove(); };
  try {
    const mod = await loader(); arrived(); if (mine !== turn) return;
    page = mod[fn](into);
  } catch (e) {
    arrived(); console.error(e); if (mine !== turn) return;
    const msg = h('p.failed', { role: 'alert' }, 'This page did not load. Reload the page to try again.');
    if (into === app) app.replaceChildren(msg); else into.append(msg);
  }
}

async function removePractice() {
  const n = game.practiceCount();
  if (!await ask({ title: 'Remove practice names?', text: `The ${n} practice names and every draw made so far are removed, so everyone starts even. Typed names stay.`, yes: 'Remove', danger: true })) return;
  await told(game.removePractice);
}

/* ---- online only: a quiet line at the bottom, there only when there is something to say ---- */
const bar = h('div.netbar', { role: 'status' });
let since = 0, soon = 0, barKey = '';
const unsentNames = () => get().people.filter(p => store.unsent(p.id)).length;
function netLine() {
  clearTimeout(soon);
  const n = shell && me() ? store.net() : null, parts = [];
  if (n) {
    since = n.waiting ? since || Date.now() : 0;
    const off = n.off || !navigator.onLine, names = n.waiting ? unsentNames() : 0, what = names ? plural(names, 'name') : n.waiting ? 'changes' : '';
    if (n.lost.length) parts.push(['lost', `${notSaved(n.lost)}. Tap to see why.`]);
    if (off) parts.push(['off', what ? `No internet. ${what[0].toUpperCase() + what.slice(1)} waiting on this ${DEVICE}.` : 'No internet.']);
    // a name is normally sent at once, so it is only mentioned if it takes a while
    else if (what) { if (Date.now() - since >= 4000) parts.push(['slow', `Still sending ${what}…`]); else soon = setTimeout(netLine, 4100); }
  }
  const key = JSON.stringify(parts); if (key === barKey) return; barKey = key;
  document.body.classList.toggle('has-bar', !!parts.length); bar.classList.toggle('note', !!parts.length);
  bar.replaceChildren(...parts.map(([kind, text]) => (kind === 'lost' ? h('button.err', { type: 'button', onclick: seeLost }, text) : h('p', {}, text))));
}
function seeLost() {
  document.activeElement?.blur();
  if (location.hash !== '#names') location.hash = 'names'; else document.querySelector('.refused')?.scrollIntoView({ block: 'start' });
}
addEventListener('online', netLine); addEventListener('offline', netLine);

async function leave(btn) {
  const n = store.net();
  if (n && (n.waiting || n.lost.length)) {
    const names = unsentNames(), lost = n.lost.length;
    const text = [n.waiting && `${names ? plural(names, 'name has', 'names have') : 'Some changes have'} not been sent. ${names === 1 ? 'It stays' : 'They stay'} on this ${DEVICE} and ${names === 1 ? 'is' : 'are'} sent when you sign in again on it.`,
      lost && `${notSaved(n.lost)}. Look at the top of Names first.`].filter(Boolean).join(' ');
    if (!await ask({ title: 'Sign out?', text, yes: 'Sign out' })) return;
  }
  btn.disabled = true; try { await store.signOut(); } finally { btn.disabled = false; }
}

function teamShell(key) {
  const who = me(), links = PAGES.filter(p => !p[3] || isAdmin()), title = PAGES.find(p => p[0] === key)[1];
  const short = h('strong'), name = h('span');
  const unsaved = h('p.note.bad', { role: 'alert' }, 'This browser is not saving right now. Keep this page open and copy the lists you need. Names and winners are lost if it closes.');
  const count = h('span'), practice = h('div.note.practice', {}, count, isAdmin() && h('button.btn.sm', { onclick: removePractice }, 'Remove practice names'));
  const nav = h('nav', { 'aria-label': 'Pages' }, links.map(([k, t]) => h('a', { href: '#' + k, 'aria-current': k === key && 'page' }, t)));
  const top = h('header.top' + (links.length === 1 ? '.solo' : ''), { onclick: release }, h('div', {}, short, nav, h('div.who', {}, name, h('button.btn.sm', { onclick: e => leave(e.currentTarget) }, 'Sign out'))));
  const main = h('main.page.p-' + key, {}, unsaved, practice);
  app.replaceChildren(top, main);
  const update = () => {
    const S = get(), n = game.practiceCount(S);
    short.textContent = S.event.short; name.textContent = `${me().name}, ${who.role}`; document.title = `${title}, ${S.event.short}`;
    unsaved.hidden = !store.isTemporary(); practice.hidden = !n; count.textContent = `${n} practice names are in the list. Take them out before the event.`;
  };
  update(); return { main, update };
}

let who = '', ownerUsed = false;
function route() {
  let key = location.hash.slice(1), gate = false;
  // Online the raffle screen is for a signed-in Admin. Without one, #screen shows the sign-in, and stays #screen so it opens afterwards.
  if (key === 'screen' && store.online && !isAdmin()) { if (me()) toast('Only Admins can open that page.'); else gate = true; key = me() ? 'names' : 'signin'; }
  if (key !== 'screen') {
    // the owner link offers its page once: not again after someone has signed in as Admin
    if (isAdmin()) ownerUsed = true;
    if (store.online ? store.owner() && !ownerUsed : !get().team.length) key = 'start';
    else if (!me()) key = 'signin';
    else {
      const known = PAGES.find(p => p[0] === key);
      if (!known) key = home(); else if (known[3] && !isAdmin()) { key = 'names'; toast('Only Admins can open that page.'); }
    }
    if (!gate && location.hash !== '#' + key) history.replaceState(null, '', '#' + key);
  }
  const id = key === 'screen' ? key : [key, me()?.user, me()?.role, gate].join('|'); if (id === shown) return; shown = id;
  const mine = ++turn; page?.destroy?.(); page = shell = null; document.querySelectorAll('dialog[open]').forEach(d => d.close()); scrollTo(0, 0);
  if (who !== (who = me()?.user || '')) document.querySelector('.toast')?.remove(); // a message for one person isn't left for the next
  if (key === 'screen') { app.replaceChildren(); document.title = get().event.short + ' raffle'; open(mine, () => import('./present.js'), 'screenPage', app); }
  else if (key === 'start' || key === 'signin') { app.replaceChildren(); document.title = get().event.short + ' raffle'; open(mine, door, key, app); }
  else { shell = teamShell(key); open(mine, PAGES.find(p => p[0] === key)[2], key, shell.main); }
}
addEventListener('hashchange', route);
store.subscribe(() => { const was = shown; route(); if (was === shown) { shell?.update(); page?.update(); } netLine(); });
addEventListener('pointerdown', () => sound.wake(), { once: true }); addEventListener('keydown', () => sound.wake(), { once: true });
document.body.append(bar); addEventListener('hashchange', netLine); route(); netLine(); game.resume(); setInterval(game.resume, 2500);
