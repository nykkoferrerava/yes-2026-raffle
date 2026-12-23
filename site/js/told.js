// Does a press and says what came of it. Small on its own, so that Winners and Setup don't load the raffle screen for it.
import * as game from './game.js';
import * as sound from './sound.js';
import { toast, ask } from './dom.js';

// What a press comes to is told when it is refused. On another device's stage that takes a moment, and until then the buttons say so.
let sending = 0; const paints = new Set();
export const isSending = () => sending > 0, onSending = f => { paints.add(f); return () => paints.delete(f); };
export async function told(f) {
  const a = f(); if (!(a instanceof Promise)) { if (a) toast(a); return a; }
  sending++; paints.forEach(p => p()); let no = ''; try { no = await a; } finally { sending--; paints.forEach(p => p()); }
  if (no === game.SILENT) await carryOn(); else if (no) toast(no); return no;
}
// The laptop on the stage was closed, fell asleep or lost its internet. The raffle must be able to go on without it.
async function carryOn() {
  if (!await ask({ title: 'The presenting device is not answering', text: 'It may be closed, asleep or without internet. You can carry on from this device. The sound then plays here. Do this only if that device can\'t be used.', yes: 'Carry on from here' })) return;
  sound.wake(); toast(await game.takeOver() || 'This device runs the raffle now. Press again.'); // the press itself was not done
}
