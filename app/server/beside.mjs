/** Runs another program for exactly as long as the app is there. The app holds the other end of this one's input, and that closes when the app goes, however it goes:
 *  ended by somebody, broken off, or killed. Left to itself, the other program would go on, and keep its ports from the app that starts next.
 *
 *    node beside.mjs <program> <argument…> */
import { spawn } from 'node:child_process';

/** It is asked to end, once, and made to if it does not. */
let asked = false; const end = () => { if (asked) return; asked = true; child.kill(); setTimeout(() => child.kill('SIGKILL'), 5000).unref(); };
// Install signal handlers before spawning. The child can announce itself
// immediately, while this process is still setting up its input stream.
process.once('SIGTERM', end);
// Ctrl+C in a window reaches every program in it. The app decides when this one goes.
for (const signal of ['SIGINT', 'SIGHUP']) process.on(signal, () => undefined);
const [program, ...args] = process.argv.slice(2), child = spawn(program, args, { stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true });
child.once('error', (error) => { console.error(error.message); process.exit(127); });
child.once('exit', (code) => process.exit(code ?? 1));
for (const is of ['end', 'close', 'error']) process.stdin.once(is, end);
process.stdin.resume();
