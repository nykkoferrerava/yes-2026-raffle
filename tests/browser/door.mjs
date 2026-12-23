// Takes the picture of the stage used on the sign-in page. Usage: node door.mjs (writes site/photos/door.jpg)
import { open, root } from './lib.mjs'; const x = await open({ w: 1400, h: 1530 }), p = await x.page(); await p.goto(x.url + 'dev.html'); await p.waitForFunction(() => window.scr); await p.evaluate(() => store.change(S => { S.people = []; S.draws = []; S.live = { phase: 'standby' }; })); await p.waitForTimeout(3500);
await p.locator('#s').screenshot({ path: root + '/photos/door.jpg', type: 'jpeg', quality: 84 }); console.log(x.errs); await x.close(); process.exit();
