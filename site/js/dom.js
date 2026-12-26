// Small helpers for building pages. Text always goes in as text, never as markup.
export function h(tag, props = {}, ...kids) {
  const [t, ...cls] = tag.split('.'), e = document.createElement(t || 'div'); if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) { if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && !['list', 'form'].includes(k)) e[k] = v; else e.setAttribute(k, v === true ? '' : v); }
  // Every box here takes names and usernames: the phone must not "correct" them. As attributes, because an iPhone reads any text set the other way as "on".
  if (t === 'input' && ['text', 'search'].includes(e.type)) { e.setAttribute('autocorrect', 'off'); e.setAttribute('spellcheck', 'false'); }
  e.append(...kids.flat(9).filter(x => x != null && x !== false)); return e;
}
let tt; export function toast(text) { document.querySelector('.toast')?.remove(); const t = h('div.toast', { role: 'status' }, text); (document.fullscreenElement || document.body).append(t); clearTimeout(tt); tt = setTimeout(() => t.remove(), Math.max(3200, text.length * 70)); }
export const time = ms => new Date(ms).toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' });
export const plural = (n, one, many = one + 's') => n.toLocaleString('en') + ' ' + (n === 1 ? one : many);
export const notSaved = lost => (lost.every(l => l.old) ? plural(lost.length, 'change was', 'changes were') : plural(lost.length, 'name was', 'names were')) + ' not saved';
// Opens a window over the page. Phones from before 2022 can't do that by themselves, so there it is laid over the page by hand.
export function popup(d) {
  const title = d.querySelector('h2'); if (title) d.setAttribute('aria-label', title.textContent);
  if (d.showModal) return d.showModal();
  d.className = 'nomodal'; d.setAttribute('open', '');
  d.close = v => { if (v != null) d.returnValue = v; d.removeAttribute('open'); d.dispatchEvent(new Event('close')); };
  d.addEventListener('click', e => { const b = e.target.closest('button'); if (b?.value) { e.preventDefault(); d.close(b.value); } });
}
export function ask({ title, text, type, yes = 'Yes', danger, cancel = true }) { // a question the person has to answer; type is a word they must type first
  return new Promise(done => {
    const go = h('button.btn.main' + (danger ? '.danger.full' : ''), { value: 'yes', disabled: !!type }, yes), box = type && h('input', { type: 'text', id: 'ask-type', autocomplete: 'off', oninput: e => { go.disabled = e.target.value.trim() !== type; } });
    const d = h('dialog', { onclose: () => { done(d.returnValue === 'yes'); d.remove(); if (document.querySelector('.run,.frame')) document.activeElement?.blur(); /* the clicker must work again at once */ } }, h('form', { method: 'dialog' }, h('h2', {}, title), text && h('p', {}, text), type && h('div', {}, h('label', { htmlFor: 'ask-type' }, `Type ${type} to continue`), box), h('div.acts', {}, cancel && h('button.btn', { value: 'no', formNoValidate: true }, 'Cancel'), go)));
    (document.fullscreenElement || document.body).append(d); popup(d);
  });
}
// After a click or a tap the focus is let go, so the next Space goes to the raffle. The keyboard keeps its place.
export function release(e) {
  const at = document.activeElement;
  if (e.detail && at?.matches('button,a') && !at.closest('dialog')) at.blur();
}
export async function copy(text, said) { try { await navigator.clipboard.writeText(text); toast(said); } catch { toast('Copying was blocked by the browser.'); } }
// A row of choices that can be tapped, or picked by typing: "7" picks P7, "bu" picks BUK.
export function picker(kind, values, label, onPick, onBad = () => {}) { // onBad gets a number that can't be a Purok
  let val = '', typed = '';
  const btns = values.map(v => h('button', { type: 'button', role: 'radio', tabIndex: -1, onclick: () => { set(v); onPick(v); } }, v));
  const el = h('div.pick.' + kind, { role: 'radiogroup', tabIndex: 0, onkeydown: key, onfocus: () => { typed = ''; } }); el.setAttribute('aria-label', label); el.append(...btns);
  function set(v) { // the keyboard stays on the group, so the group has to say which one is chosen
    val = v; el.removeAttribute('aria-activedescendant'); btns.forEach((b, i) => { b.id = `pk-${kind}-${values[i]}`; b.setAttribute('aria-checked', values[i] === v); if (values[i] === v) el.setAttribute('aria-activedescendant', b.id); });
  }
  function key(e) {
    if (e.key.startsWith('Arrow')) { e.preventDefault(); const i = values.indexOf(val), n = values.length; set(values[(i + (/(Right|Down)/.test(e.key) ? 1 : -1) + n) % n]); return; }
    if (e.key === 'Enter') { e.preventDefault(); if (val) onPick(val); return; }
    if (e.key.length === 1 && !e.metaKey && !e.ctrlKey) { e.preventDefault(); feed(e.key); }
  }
  function feed(key) {
    const base = v => (kind === 'p' ? v.slice(1) : v.toLowerCase()), k = key.toLowerCase(), hits = t => values.filter(v => base(v).startsWith(t));
    if (kind === 'p' && typed && val && /[a-z]/.test(k)) { typed = ''; return onPick(val, k); } // "1" could still become 10 to 13, but a letter means the Group has begun
    if (/\d/.test(k) && (kind === 'g' || !hits(typed + k).length)) { const wrong = kind === 'g' ? k : typed + k; typed = ''; if (kind === 'p') set(''); return onBad(wrong); } // "99" must not quietly become P9
    typed = hits(typed + k).length ? typed + k : hits(k).length ? k : ''; const m = typed ? hits(typed) : []; if (!m.length) return;
    const exact = m.find(v => base(v) === typed); if (exact) set(exact); else if (m.length === 1) set(m[0]); if (m.length === 1) { typed = ''; onPick(m[0]); }
  }
  set(''); return { el, get value() { return val; }, set, feed };
}

// What the person is holding, for messages about names kept on it.
export const DEVICE = matchMedia('(pointer:coarse)').matches ? 'phone' : 'computer';
export const NONET = 'No internet. Connect, then try again.';
// Runs one slow job from a button: the button says what is happening and can't be pressed again until it is done.
// Gives back what the job gives: '' or the reason it did not work.
export async function working(btn, label, job) {
  if (btn.getAttribute('aria-busy')) return null;
  const was = btn.textContent; btn.setAttribute('aria-busy', 'true'); btn.disabled = true; if (label) btn.textContent = label;
  try { return await job(); } catch (e) { console.error(e); return navigator.onLine ? 'That did not work. Try again.' : NONET; } finally { btn.removeAttribute('aria-busy'); btn.disabled = false; btn.textContent = was; }
}
// A message below a form can sit under the open keyboard: bring it into view.
export const seen = el => el.scrollIntoView({ block: 'nearest' });
// When a phone keyboard opens, keep the box being typed in on screen, with its label and its message.
function keepSeen() {
  const at = document.activeElement;
  if (matchMedia('(pointer:coarse)').matches && at?.matches('input:not([type=checkbox],[type=range])')) (at.closest('.pin')?.parentElement || at.parentElement).scrollIntoView({ block: innerHeight < 400 ? 'start' : 'nearest' }); // little is left above the keyboard: the box goes to the top, so its message fits under it
}
globalThis.visualViewport?.addEventListener('resize', keepSeen);
// On a phone keyboard, Next goes to the following box while that box is still empty; otherwise the form is sent.
export const nextTo = get => e => { const to = get(); if (e.key === 'Enter' && !to.value) { e.preventDefault(); to.focus(); } };

export const options = (list, all) => [all && h('option', { value: '' }, all), ...list.map(v => h('option', { value: v }, v))];
export const head = (title, sub, ...acts) => h('div.head', {}, h('div', {}, h('h1', {}, title), sub), h('div.acts', {}, acts));
export const table = (cols, body) => h('div.scroll', {}, h('table', {}, h('thead', {}, h('tr', {}, cols.map(c => h('th', { scope: 'col' }, c)))), body));
export const field = (label, id, control) => h('div', {}, h('label', { htmlFor: id }, label), control);
export const goodPin = p => /^\d{6}$/.test(p), goodUser = u => /^[a-z0-9._-]{2,20}$/.test(u);
export const BADUSER = 'The username needs 2 to 20 letters or numbers, with no spaces.', BADPIN = 'The PIN needs exactly 6 numbers.';
// A PIN box with its own Show button.
export function pinField(id, props = {}) {
  const input = h('input', { type: 'password', id, inputMode: 'numeric', enterKeyHint: 'go', maxLength: 6, autocomplete: 'new-password', ...props });
  const set = on => { input.type = on ? 'text' : 'password'; show.textContent = on ? 'Hide' : 'Show'; };
  const show = h('button.btn', { type: 'button', onclick: () => set(input.type === 'password') }, 'Show');
  return { input, el: h('div.pin', {}, input, show), hide: () => set(false) };
}
