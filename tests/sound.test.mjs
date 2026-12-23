// say() must always finish, whatever the browser's voice does.
import test, { mock } from 'node:test'; import assert from 'node:assert/strict';
import './world.mjs';
globalThis.window = {}; globalThis.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
mock.timers.enable({ apis: ['setTimeout'] });
const sound = await import('../site/js/sound.js');
const track = p => { const t = { done: false }; p.then(() => { t.done = true; }); return t; };
const flush = () => new Promise(r => setImmediate(r));
const voice = (speak, voices = [{ lang: 'en-US' }]) => { window.speechSynthesis = { cancel() {}, getVoices: () => voices, speak }; };

test('no voice at all, a voice that never ends, one that throws, and hush', async () => {
  let t = track(sound.say('Hello')); mock.timers.tick(700); await flush(); assert.ok(t.done, 'no voice');
  voice(() => {}); t = track(sound.say('Hello')); mock.timers.tick(1000); await flush(); assert.ok(!t.done); mock.timers.tick(5000); await flush(); assert.ok(t.done, 'never ends');
  voice(() => { throw new Error('no'); }); t = track(sound.say('Hello')); mock.timers.tick(700); await flush(); assert.ok(t.done, 'throws');
  voice(() => {}); t = track(sound.say('Hello')); sound.hush(); await flush(); assert.ok(t.done, 'hush');
  let u; voice(x => { u = x; }); t = track(sound.say('Hello')); assert.equal(u.volume, .7); u.onerror(); await flush(); assert.ok(t.done, 'error');
  sound.count(3); assert.equal(u.text, '3'); sound.count(0); assert.equal(u.text, "Time's up"); sound.hush();
  let said = 0; voice(() => { said++; }, []); sound.count(7); sound.count(0); assert.equal(said, 0, 'with no voice installed the last ten seconds are beeps, not silence');
  assert.doesNotThrow(() => { sound.wake(); sound.spin(5000); sound.chime(); sound.count(30); sound.applause(); });
});
