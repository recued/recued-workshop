/** What other accounts on the same computer are to a test. */
import { statSync } from 'node:fs';
import { ASKS } from '../../app/server/listener.mjs';

/** Whether a file or folder is closed to every other account. Windows has no such marks: what lies in an account's own folder is closed to the others
 *  there by that. (Tried on a real one, 2026-12-23: an ordinary account got at neither the settings, nor the pass, nor the pictures.) */
export const isClosed = (path) => process.platform === 'win32' || (statSync(path).mode & 0o077) === 0;

/** To a test, its own programs are another account's. What the computer says stays real, but for the one thing that is different then: a Mac does
 *  not name the other end, Linux has another account beside it, and Windows finds no such program of this account. */
export const asStrangers = (port) => ({
  darwin: { ask: async (...all) => (await ASKS.darwin(...all)).split('\n').filter((row) => !new RegExp(`^n(\\*|[\\d.]+|\\[[\\da-f:]+\\]):${port}(->|$)`).test(row)).join('\n') },
  linux: { uid: 4_000_000 },
  win32: { ask: async (command, ...args) => (command === 'tasklist' ? 'INFO: No tasks are running which match the specified criteria.\r\n' : ASKS.win32(command, ...args)) },
})[process.platform];
