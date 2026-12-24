/** Recued on this same computer. Its own command gives a pairing code to whoever uses this account, as it does on a terminal, so nobody
 *  has to read one off and type it. */
import { execFile } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { OwnerError } from './owner.mjs';

/** Where the command is, or null: on the path first, then where Recued's installer puts it. A program that starts with the computer
 *  is given a shorter path than a terminal has. */
export const findRecued = ({ env = process.env, home = homedir(), windows = process.platform === 'win32' } = {}) => {
  const folders = [...(env.PATH ?? env.Path ?? '').split(delimiter), join(home, '.local', 'bin'), '/usr/local/bin', ...(env.LOCALAPPDATA ? [join(env.LOCALAPPDATA, 'recued', 'bin')] : [])];
  return folders.filter((folder) => folder !== '').map((folder) => join(folder, windows ? 'recued.exe' : 'recued')).find((path) => { try { accessSync(path, constants.X_OK); return true; } catch { return false; } }) ?? null;
};

/** A new code, and the address Recued has on this computer. What the command prints is never logged: the code is in it. */
export const codeFrom = (command, { env = process.env, seconds = 30 } = {}) => new Promise((done, fail) => {
  execFile(command, ['pair', '--no-url-prefill'], { env, timeout: seconds * 1000, windowsHide: true }, (error, out = '') => {
    const code = /Pairing code:\s*(\S+)/.exec(out)?.[1], url = /http:\/\/127\.0\.0\.1:\d+/.exec(out)?.[0];
    if (error || code === undefined || url === undefined) fail(new OwnerError('command'));
    // The first device to pair with a new Recued is the owner's own: it shows the recovery key, which a person has to keep.
    else if (/has not been enrolled/.test(out)) fail(new OwnerError('new'));
    else done({ code, url });
  });
});
