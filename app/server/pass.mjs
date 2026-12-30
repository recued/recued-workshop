/** The way into the setup for whoever starts the app on this computer: a link that opens the page once, for ten minutes. Its pass lies in a
 *  file beside the settings that only this account can read. A browser is handed that file and never the link: what a program is started
 *  with, every account on the computer can see. */
import { createHmac, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { writePrivately } from './config.mjs';
import { same } from './secrets.mjs';

const GOOD_FOR = 10 * 60_000;
const fileIn = (folder) => join(folder, 'setup.html');

/** The address is a number, never `localhost`: for a name a browser may ask another address of this computer first, where somebody else's
 *  program could wait for the pass. */
export const leavePass = (folder, port, manager = false) => {
  const pass = randomBytes(24).toString('base64url'), link = `http://127.0.0.1:${port}/${manager ? 'manager' : 'setup'}#pass=${pass}`, file = fileIn(folder);
  writePrivately(file, `<!doctype html><meta charset="utf-8"><title>Setup</title><script>location.replace(${JSON.stringify(link)});</script><p><a href="${link}">Open the setup</a></p>\n`);
  return { link, file, pass };
};
/** One that was left only to ask with, and that nobody will use. */
export const dropPass = (folder) => rmSync(fileIn(folder), { force: true });
const passIn = (folder, now) => { const file = fileIn(folder); return existsSync(file) && now() - statSync(file).mtimeMs <= GOOD_FOR ? /#pass=([\w-]{32})"/.exec(readFileSync(file, 'utf8'))?.[1] : undefined; };
export const takePass = (folder, given, now = Date.now) => {
  const kept = passIn(folder, now); if (kept === undefined || typeof given !== 'string' || !same(kept, given)) return false;
  rmSync(fileIn(folder)); return true;
};
/** How the app shows that it is this account's: only then can it have read the pass that lies there, which it does not tell. The port it was asked
 *  at is part of the answer, so a program at another port cannot pass the question on and give the answer as its own. */
export const proofOf = (folder, port, n, now = Date.now) => { const pass = passIn(folder, now); return pass === undefined || !/^[a-f0-9]{32}$/.test(n ?? '') ? undefined : createHmac('sha256', pass).update(`${port}\n${n}`).digest('hex'); };
