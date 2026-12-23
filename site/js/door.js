// The two pages before anyone is signed in: the first Admin, and Sign in.
import * as R from './rules.js';
import * as store from './store.js';
import { isBusy } from './game.js';
import { h, toast, plural, DEVICE, ask, field, pinField, goodPin, goodUser, working, seen, nextTo, NONET, BADPIN, BADUSER } from './dom.js';
const { get, setMe, online } = store;
// Said above the boxes only when there is something to say.
const told = () => {
  const n = store.atDoor(); if (!n) return [];
  return [n.ended && h('p.note', { role: 'alert' }, 'You were signed out. Sign in again, or ask an Admin for a new PIN.'),
    ...n.held.map(x => h('p.note', {}, `${plural(x.n, 'name')} typed by ${x.who} ${x.n === 1 ? 'is' : 'are'} still waiting on this ${DEVICE}. ${x.who} has to sign in here to send ${x.n === 1 ? 'it' : 'them'}.`))];
};
const username = () => ({ type: 'text', autocapitalize: 'none', autocorrect: 'off', spellcheck: false, maxLength: 20, enterKeyHint: 'next' });
// Online, signing in needs the internet: say so at once and don't leave the button spinning.
const reach = (btn, label, job) => (online && !navigator.onLine ? NONET : working(btn, online && label, job));

function door(root, submit, ...kids) {
  const S = get();
  const unsaved = h('p.note.bad', { role: 'alert', hidden: !store.isTemporary() }, 'This browser is not saving right now. Everything typed here is lost if the page closes.');
  const form = h('form', { noValidate: true, onsubmit: e => { e.preventDefault(); submit(); } }, h('div', {}, h('h1', {}, S.event.short), h('p.soft', {}, S.event.name)), unsaved, ...kids);
  root.replaceChildren(h('main.door', {}, h('div.pic1'), form));
  return { update() { unsaved.hidden = !store.isTemporary(); } };
}
const focus = el => { if (matchMedia('(hover:hover)').matches) el.focus(); };

export function start(root) {
  const user = h('input', { ...username(), id: 'st-u', autocomplete: 'off', onkeydown: nextTo(() => pin.input) }), name = h('input', { type: 'text', id: 'st-n', maxLength: 40, autocomplete: 'name', autocapitalize: 'words', enterKeyHint: 'next', onkeydown: nextTo(() => user) }), pin = pinField('st-p'), err = h('p.err', { role: 'alert' });
  const go = h('button.btn.main', { type: 'submit' }, 'Create the Admin sign-in');
  const no = (text, el) => { err.textContent = text; el.focus(); seen(err); };
  const page = door(root, async () => {
    const n = R.cleanName(name.value), u = user.value.trim().toLowerCase(), p = pin.input.value;
    if (go.disabled) return; if (!n) return no('Type your name.', name); if (!goodUser(u)) return no(BADUSER, user); if (!goodPin(p)) return no(BADPIN, pin.input);
    err.textContent = '';
    const why = await reach(go, 'Creating…', () => store.firstAdmin({ name: n, user: u, pin: p }));
    if (!why) return;
    if (online) no(why, pin.input); else toast(why);
  },
  get().damaged && h('p.note.bad', { role: 'alert' }, 'The names saved in this browser are damaged and cannot be read. A copy was kept for repair. You can start again with an empty list.'),
  h('h2', {}, 'Make the first Admin sign-in'), online && h('p.soft', {}, 'If you use a username that already exists, it gets this new PIN.'),
  field('Your name', 'st-n', name), field('Username', 'st-u', user), field('6-digit PIN', 'st-p', pin.el), err, go,
  h('a.quiet', { href: '#screen' }, 'Raffle screen'));
  focus(name); return page;
}

// A PIN can't be looked up. Starting again gives nobody the list or the winners, it only empties this browser,
// and once an Admin has closed the list for the raffle it can't be done from here at all.
async function forgot() {
  // Online nothing on this device can reset a PIN, and nothing is ever erased from here.
  if (online) return ask({ title: 'Forgot your sign-in?', text: 'Ask an Admin to give you a new PIN on the Team page. If no Admin can sign in, the owner opens the owner link again and chooses a new PIN. Nothing is erased.', yes: 'OK', cancel: false });
  const no = () => (get().event.closed ? 'Ask another Admin to give you a new PIN on the Team page.' : isBusy() ? 'Finish the draw on screen first.' : ''), n = get().people.length;
  if (no()) return toast(no());
  if (!await ask({ title: 'Forgot your sign-in?', text: `Another Admin can give you a new PIN on the Team page. If there is no other Admin, start again: every sign-in, draw and name in this browser is removed${n ? `, ${n === 1 ? '1 name' : n + ' names'} now` : ''}. This cannot be undone.`, type: 'DELETE', yes: 'Remove everything', danger: true })) return;
  if (no()) return toast(no());
  store.replaceAll(store.fresh()); setMe(null);
}

export function signin(root) {
  const u = h('input', { ...username(), id: 'u', autocomplete: 'username', onkeydown: nextTo(() => pin.input) }), pin = pinField('p', { autocomplete: 'current-password' }), err = h('p.err', { role: 'alert' });
  const go = h('button.btn.main', { type: 'submit' }, 'Sign in');
  const screen = online && location.hash === '#screen'; // the raffle screen was asked for: signing in here opens it
  const page = door(root, async () => {
    if (go.disabled) return; err.textContent = '';
    const why = await reach(go, 'Signing in…', () => store.signIn(u.value.trim().toLowerCase(), pin.input.value));
    if (why) { err.textContent = why; pin.input.focus(); pin.input.select(); seen(err); }
  }, screen && h('p.soft', {}, 'Sign in as an Admin to show the raffle screen.'), ...told(), field('Username', 'u', u), field('PIN', 'p', pin.el), err, go, h('div.under', {}, h('button.quiet', { type: 'button', onclick: forgot }, 'Forgot your sign-in?'), !screen && h('a.quiet', { href: '#screen' }, 'Raffle screen')));
  focus(u); return page;
}
