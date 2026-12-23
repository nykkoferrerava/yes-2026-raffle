// Who can sign in.
import * as R from './rules.js';
import * as store from './store.js';
import { h, toast, ask, copy, options, head, table, field, pinField, goodPin, goodUser, working, seen, nextTo, NONET, BADPIN, BADUSER } from './dom.js';
const { get, me, online } = store;
// Online the team lives in the database, so changing it needs the internet.
const reach = (btn, label, job) => (online && !navigator.onLine ? NONET : working(btn, online && label, job));

// Where Encoders go: the address, and the same thing as a code to scan.
function join() {
  const url = location.origin + location.pathname;
  const code = h('img', { src: 'qr.svg', alt: 'Code to scan. It opens ' + url, width: 280, height: 280, onerror: () => code.remove() });
  return h('section.join', {}, code, h('div', {}, h('h2', {}, 'Open this on each phone'), h('p', {}, 'Scan the code with the phone camera, or type the address in Chrome. Then sign in.'), h('p.url', {}, url), h('button.btn', { type: 'button', onclick: () => copy(url, 'Address copied') }, 'Copy address')));
}

export function team(root) {
  const nm = h('input', { type: 'text', id: 'tm-n', autocomplete: 'off', autocapitalize: 'words', enterKeyHint: 'next', maxLength: 40, onkeydown: nextTo(() => us) }), us = h('input', { type: 'text', id: 'tm-u', autocomplete: 'off', autocapitalize: 'none', spellcheck: false, enterKeyHint: 'next', maxLength: 20, onkeydown: nextTo(() => pin.input) });
  const pin = pinField('tm-p'), role = h('select', { id: 'tm-r' }, options(['Encoder', 'Admin'])), err = h('p.err', { role: 'alert' }), body = h('tbody');
  const submit = h('button.btn.main', { type: 'submit' }, 'Add person'); let drawnKey = '';
  const no = (text, el) => { err.textContent = text; el.focus(); seen(err); };
  async function add(e) {
    e.preventDefault(); const n = R.cleanName(nm.value), u = us.value.trim().toLowerCase(), p = pin.input.value, r = role.value;
    if (submit.disabled) return; if (!n) return no('Type their name.', nm); if (!goodUser(u)) return no(BADUSER, us); if (get().team.some(t => t.user === u)) return no('That username is taken.', us); if (!goodPin(p)) return no(BADPIN, pin.input);
    err.textContent = '';
    const why = await reach(submit, 'Adding…', () => store.addMember({ name: n, user: u, role: r, pin: p }));
    if (why) return no(why, us);
    nm.value = us.value = pin.input.value = ''; pin.hide(); role.value = 'Encoder'; nm.focus(); toast(n + ' can sign in now');
  }
  root.append(head('Team', h('p.soft', {}, 'Encoders type names. Admins also run the raffle. ' + (online ? 'Each person signs in on their own phone.' : 'For now everyone signs in on this browser: names are not shared with other devices yet.'))),
    h('form.add', { noValidate: true, onsubmit: add }, field('Name', 'tm-n', nm), field('Username', 'tm-u', us), field('6-digit PIN', 'tm-p', pin.el), field('Role', 'tm-r', role), submit, err),
    h('div.people', {}, table(['Name', 'Username', 'Role', 'Names typed', ''], body)), ...(online ? [join()] : [])); // under the page as it was approved, so nothing in it moves
  function changePin(t) {
    const f = pinField('np'), er = h('p.err', { role: 'alert' }), ok = h('button.btn.main', {}, 'Save');
    const save = async e => {
      e.preventDefault(); if (ok.disabled) return; if (!goodPin(f.input.value)) { er.textContent = BADPIN; return; }
      er.textContent = ''; const why = await reach(ok, 'Saving…', () => store.newPin(t, f.input.value));
      if (why) { er.textContent = why; seen(er); return; } d.close(); toast('New PIN saved');
    };
    const d = h('dialog', { onclose: () => d.remove() }, h('form', { noValidate: true, onsubmit: save }, h('h2', {}, 'New PIN for ' + t.name), h('div', {}, field('6-digit PIN', 'np', f.el), er), h('div.acts', {}, h('button.btn', { type: 'button', onclick: () => d.close() }, 'Cancel'), ok)));
    document.body.append(d); d.showModal(); f.input.focus();
  }
  async function remove(t, btn) {
    if (!await ask({ title: `Remove ${t.name}?`, text: 'They can no longer sign in. The names they typed stay.', yes: 'Remove', danger: true })) return;
    const why = await reach(btn, 'Removing…', () => store.removeMember(t));
    if (why) toast(why);
  }
  function update() {
    const S = get(), rows = S.team.map(t => [t, S.people.filter(p => p.u === t.user).length]), key = JSON.stringify(rows);
    if (key === drawnKey) return; drawnKey = key;
    body.replaceChildren(...rows.map(([t, n]) => h('tr', {}, h('td', {}, h('b', {}, t.name)), h('td', {}, t.user), h('td', {}, t.role), h('td.num', { 'data-l': 'Names typed: ' }, n),
      h('td', {}, h('div.acts2', {}, h('button.btn.sm', { onclick: () => changePin(t), 'aria-label': 'New PIN for ' + t.name }, 'New PIN'), t.user !== me()?.user && h('button.btn.sm', { onclick: e => remove(t, e.currentTarget), 'aria-label': 'Remove ' + t.name }, 'Remove'))))));
  }
  update(); return { update };
}
