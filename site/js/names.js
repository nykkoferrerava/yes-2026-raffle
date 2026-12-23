// Names. Built once, then only the parts that change are redrawn, so typing is never interrupted.
import * as R from './rules.js';
import * as store from './store.js';
import * as game from './game.js';
import { h, toast, plural, notSaved, ask, popup, copy, picker, options, head, table, field, seen, DEVICE } from './dom.js';
const { get, change, me, isAdmin, online, unsent } = store;
const WAIT = 'Wait for the spin to finish.';
const drawn = (S, id) => S.draws.some(d => d.person === id);
const offline = () => online && (!navigator.onLine || !!store.net()?.off);

export function names(root) {
  const sub = h('p.soft'), total = h('b'), totalWord = h('span'), tally = h('ul.tally', { 'aria-label': 'Names in each Purok' }), shortBox = h('div.short'), added = h('p.status', { role: 'status' });
  const practice = h('button.btn', { onclick: () => { const no = game.addPractice(); if (no) toast(no); } }, 'Add practice names');
  const copyBtn = h('button.btn', { onclick: () => copy(['Name\tPurok\tGroup\tAdded by', ...get().people.map(p => [p.name, p.purok, p.group, p.by].map(v => (/^[=+\-@"]/.test(v) ? "'" + v : v)).join('\t'))].join('\n'), 'Copied. Paste it into a spreadsheet.') }, 'Copy list');
  const closeBtn = h('button.btn', { onclick: toggle });
  const name = h('input', { type: 'text', id: 'nm', maxLength: 80, autocomplete: 'off', autocapitalize: 'words', enterKeyHint: 'next', oninput: () => { if (fixing && !kin()) fixing = ''; say('', ''); check(); }, onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); if (R.cleanName(name.value) && !check()) { P.el.focus(); seen(go); } } } });
  name.setAttribute('aria-describedby', 'nm-err');
  const err = h('p.err', { id: 'nm-err', role: 'alert' }), P = picker('p', R.PUROKS, 'Purok', (v, k) => { say('', ''); G.el.focus(); if (k) G.feed(k); }, wrong), G = picker('g', R.GROUPS, 'Group', () => { say('', ''); go.focus(); }, k => wrong(P.value.slice(1) + k));
  function wrong(n) { P.set(''); P.el.focus(); say('err', `There is no P${n}. Choose P1 to P13.`); }
  const go = h('button.btn.main', { type: 'submit' }, 'Add');
  const form = h('form.entry', { onsubmit: add, noValidate: true }, h('div', {}, h('label', { htmlFor: 'nm' }, 'Name'), name, err), h('div', {}, h('span.lab', {}, 'Purok'), P.el), h('div', {}, h('span.lab', {}, 'Group'), G.el), added, go);
  const find = h('input', { type: 'search', placeholder: 'Find a name', oninput: list, 'aria-label': 'Find a name' }), fp = h('select', { onchange: list, 'aria-label': 'Show one Purok' }, options(R.PUROKS, 'All Puroks')), fg = h('select', { onchange: list, 'aria-label': 'Show one Group' }, options(R.GROUPS, 'All Groups'));
  const tools = h('div.tools', {}, find, fp, fg), body = h('tbody'), more = h('div.more-names'); let newest = '', full = false, drawnKey = '';
  // names the server did not take, kept at the very top until each is dealt with
  const refused = h('section.refused', { 'aria-label': 'Names not saved' }); let lostKey = '', fixing = '', last = null;
  root.append(head('Names', sub, practice, copyBtn, closeBtn), refused,
    h('div.names.summary', {}, h('div.count', {}, total, totalWord), h('div', {}, tally, shortBox)),
    h('div.names', {}, form, h('div', {}, tools, h('div.list', {}, table(['Name', 'Purok', 'Group', 'Added by', ''], body)), more)));

  // A refused name put back in the form is settled only by a name that shares a word with it. Another person typed over it leaves it in the list above.
  const words = t => R.sameKey(t).split(' ').filter(Boolean), kin = () => { const l = store.net()?.lost.find(x => x.id === fixing), w = words(l?.name); return words(name.value).some(x => w.includes(x)); };
  function check() { const same = R.cleanName(name.value) && R.findSame(get(), name.value); err.textContent = same ? `Already on the list: ${same.name}, ${same.purok}, ${same.group}, added by ${same.by}. If this is another person, add a middle initial.` : ''; name.classList.toggle('bad', !!same); return !!same; }
  function say(cls, text) { last = null; added.className = 'status ' + cls; added.textContent = text; }
  // Without internet the name is only on this device, and the message has to say so.
  function sayAdded(rec) {
    const text = offline() && unsent(rec.id) ? `Added ${rec.name}, ${rec.purok}, ${rec.group}. Not sent yet.` : `Added ${rec.name}, ${rec.purok}, ${rec.group}`;
    if (added.textContent !== text) added.textContent = text; added.className = 'status good'; last = rec;
  }
  function add(e) {
    e.preventDefault(); const n = R.cleanName(name.value);
    if (!n) { err.textContent = 'Type the name first.'; name.classList.add('bad'); return name.focus(); }
    if (check()) return name.focus();
    if (!P.value) { say('err', 'Choose a Purok.'); return P.el.focus(); } if (!G.value) { say('err', 'Choose a Group.'); return G.el.focus(); }
    if (get().event.closed && !isAdmin()) return;
    newest = store.uid(); const rec = { id: newest, name: n, purok: P.value, group: G.value, by: me().name, u: me().user, at: Date.now() };
    const ok = change(S => { if (R.findSame(S, n)) return false; S.people.push(rec); return true; }, () => (get().people.some(p => p.id === rec.id) ? `Added ${n}, ${rec.purok}, ${rec.group}` : ''));
    if (!ok) return check();
    if (fixing) { store.forget(fixing); fixing = ''; }
    sayAdded(rec); name.value = ''; P.set(''); G.set(''); name.classList.remove('bad'); err.textContent = ''; name.focus();
    // an open keyboard can cover the message under the form: then it is shown just above the keyboard as well
    if (matchMedia('(pointer:coarse)').matches) setTimeout(() => { const v = visualViewport; if (last === rec && added.isConnected && added.getBoundingClientRect().bottom > v.offsetTop + v.height) toast(added.textContent); }, 450);
  }
  async function toggle() {
    const c = get().event.closed;
    if (!c && !await ask({ title: 'Close the list?', text: `${plural(get().people.length, 'name')} typed in. After this, only Admins can add a late name.`, yes: 'Close the list' })) return;
    change(S => { S.event.closed = !c; }, c ? 'Opened the list again' : 'Closed the list');
  }
  function list() {
    const S = get(), q = R.sameKey(find.value), l = S.people.filter(p => (!q || R.sameKey(p.name).includes(q)) && (!fp.value || p.purok === fp.value) && (!fg.value || p.group === fg.value)).reverse(), show = full ? l : l.slice(0, 100);
    const can = p => isAdmin() || (p.u === me()?.user && !S.event.closed && !drawn(S, p.id));
    const held = body.contains(document.activeElement) && document.activeElement.getAttribute('aria-label');
    body.replaceChildren(...show.map(p => h('tr' + (p.id === newest ? '.new' : ''), {}, h('td', {}, h('b', {}, p.name)), h('td', {}, p.purok), h('td', {}, p.group), unsent(p.id) ? h('td.soft.waiting', {}, 'Not sent yet') : h('td.soft', {}, p.practice ? 'Practice' : p.by),
      h('td', {}, can(p) && h('div.acts2', {}, h('button.btn.sm', { onclick: () => fix(p), 'aria-label': 'Fix ' + p.name }, 'Fix'), isAdmin() && h('button.btn.sm', { onclick: () => remove(p), 'aria-label': 'Remove ' + p.name }, 'Remove'))))));
    if (held) [...body.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === held)?.focus({ preventScroll: true });
    newest = '';
    more.replaceChildren(...(!l.length ? [h('p.soft', {}, S.people.length ? 'No name matches.' : 'No names yet.')] : l.length > show.length ? [h('button.btn', { onclick: () => { full = true; list(); } }, `Show all ${l.length.toLocaleString('en')}`)] : []));
  }
  function update() {
    const S = get(), c = S.event.closed, admin = isAdmin(), no = c && !admin;
    total.textContent = S.people.length.toLocaleString('en'); totalWord.textContent = S.people.length === 1 ? 'name typed in' : 'names typed in';
    root.classList.toggle('enc', !admin); sub.classList.toggle('keys', !c);
    sub.textContent = c ? (no ? 'The list is closed. Ask an Admin to add a late name.' : 'The list is closed. You can still add a late name.') : 'Type the name, Enter, the Purok number, the Group letters, then Enter.';
    closeBtn.hidden = copyBtn.hidden = !admin; closeBtn.textContent = c ? 'Open the list again' : 'Close the list';
    const short = admin ? R.short(S) : []; practice.hidden = !admin || !!game.practiceCount(S) || !short.length;
    tally.hidden = shortBox.hidden = !admin;
    if (admin) {
      const low = new Set(S.people.length ? short.map(x => x.purok) : []);
      tally.replaceChildren(...R.PUROKS.map(k => h('li' + (low.has(k) ? '.low' : ''), {}, h('span', {}, k), ' ', h('b', {}, S.people.filter(p => p.purok === k).length))));
      shortBox.replaceChildren(...R.shortText(S).map(t => h('p', {}, t)));
    }
    tools.hidden = !S.people.length; name.disabled = go.disabled = no; form.inert = no; form.toggleAttribute('inert', no);
    // the list is only rebuilt when something in it changed, so a button being used is not swapped out
    const key = JSON.stringify([S.people, S.draws.map(d => d.person), c, admin, online && S.people.filter(p => unsent(p.id)).map(p => p.id)]); if (key !== drawnKey) { drawnKey = key; list(); }
    if (last) { if (store.net()?.lost.some(l => l.id === last.id)) say('', ''); else sayAdded(last); } // it was refused after all: the list above says so, and this line must not say "Added"
    showLost(no);
  }
  function showLost(closed) {
    const lost = store.net()?.lost || [], key = JSON.stringify([lost, closed]); if (key === lostKey) return; lostKey = key;
    // whatever appears above must not move the box someone is typing in
    const typing = form.contains(document.activeElement), page = document.documentElement, was = typing && name.getBoundingClientRect().top;
    if (typing) page.style.overflowAnchor = 'none';
    refused.className = lost.length ? 'refused note bad' : 'refused';
    refused.replaceChildren(...(lost.length ? [h('h2', { role: 'alert' }, notSaved(lost)), h('ul', {}, lost.map(l => h('li', {},
      h('p', {}, h('b', {}, l.name), ` ${l.purok}, ${l.group}`), h('p.err', {}, l.why), l.old && h('p', {}, `Still on the list as ${l.old}.`),
      h('div.acts2', {}, !closed && !l.old && h('button.btn.sm', { type: 'button', onclick: () => putBack(l), 'aria-label': 'Put ' + l.name + ' back in the form' }, 'Put back in the form'), h('button.btn.sm', { type: 'button', onclick: () => dismiss(l), 'aria-label': 'Dismiss ' + l.name }, 'Dismiss')))))] : []));
    if (typing) { scrollBy(0, name.getBoundingClientRect().top - was); page.style.overflowAnchor = ''; }
  }
  function putBack(l) {
    const typed = R.cleanName(name.value);
    if (typed && fixing !== l.id && typed !== l.name) return toast('First add or clear the name in the form.');
    fixing = l.id; say('', ''); name.value = l.name; P.set(l.purok); G.set(l.group); name.classList.remove('bad'); err.textContent = ''; check(); name.focus(); seen(name.parentElement);
  }
  async function dismiss(l) {
    // a name that is on the list anyway can go with one tap; one that is nowhere else is asked about first
    if (!l.old && !R.findSame(get(), l.name) && !await ask({ title: `Dismiss ${l.name}?`, text: `This name is not on the list. It will be gone from this ${DEVICE}.`, yes: 'Dismiss', danger: true })) return;
    if (fixing === l.id) fixing = '';
    store.forget(l.id); showLost(form.inert);
  }
  const elsewhere = S => !store.here() && S.draws.length > 0; // once draws exist, who is in which Purok is decided on the raffle device
  function fix(p) {
    if (game.isSpinning()) return toast(WAIT);
    const n = h('input', { type: 'text', id: 'fx-n', value: p.name, maxLength: 80, autocomplete: 'off', autocapitalize: 'words' }), a = h('select', { id: 'fx-p' }, options(R.PUROKS)), b = h('select', { id: 'fx-g' }, options(R.GROUPS)), er = h('p.err', { role: 'alert' });
    a.value = p.purok; b.value = p.group; const lock = drawn(get(), p.id); a.disabled = b.disabled = lock;
    const save = e => {
      e.preventDefault(); const v = R.cleanName(n.value), same = R.findSame(get(), v, p.id);
      if (!v) { er.textContent = 'Type the name.'; return; } if (same) { er.textContent = `Already on the list: ${same.name}, ${same.purok}, ${same.group}.`; return; }
      let no = '';
      change(S => {
        const x = R.personById(S, p.id), was = drawn(S, p.id);
        if (S.live.phase === 'run') no = WAIT; else if (!x) no = 'This name was removed.'; else if (!isAdmin() && (was || S.event.closed)) no = 'Ask an Admin to change this name.';
        else if (was && (a.value !== x.purok || b.value !== x.group)) no = 'This person has been drawn. Put that draw back in Winners first.'; else if (elsewhere(S) && (a.value !== x.purok || b.value !== x.group)) no = game.ELSEWHERE; else Object.assign(x, { name: v, purok: a.value, group: b.value });
      }, () => (no ? '' : `Fixed ${p.name} to ${v}, ${a.value}, ${b.value}`));
      if (no) { er.textContent = no; return; } d.close(); toast('Saved');
    };
    const d = h('dialog', { onclose: () => d.remove() }, h('form', { noValidate: true, onsubmit: save }, h('h2', {}, 'Fix this name'), h('div', {}, field('Name', 'fx-n', n), er), field('Purok', 'fx-p', a), field('Group', 'fx-g', b),
      lock && h('p.soft', {}, 'This person has been drawn, so only the spelling can change.'), h('div.acts', {}, h('button.btn', { type: 'button', onclick: () => d.close() }, 'Cancel'), h('button.btn.main', {}, 'Save'))));
    document.body.append(d); popup(d); n.select();
  }
  async function remove(p) {
    const why = () => (game.isSpinning() ? WAIT : drawn(get(), p.id) ? 'This person has been drawn. Put that draw back in Winners first.' : elsewhere(get()) ? game.ELSEWHERE : '');
    if (why()) return toast(why());
    if (!await ask({ title: `Remove ${p.name}?`, text: 'They will not be in the raffle.', yes: 'Remove', danger: true })) return;
    if (why()) return toast(why());
    change(S => { S.people = S.people.filter(x => x.id !== p.id); }, 'Removed ' + p.name);
  }
  update(); if (matchMedia('(hover:hover)').matches) name.focus();
  return { update };
}
