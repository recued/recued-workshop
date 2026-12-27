/** A single local checker for consenting guests. Keep the model warm during a rush.
 *  No photo is written to disk until the final check-in. */
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import sharp from 'sharp';
import { hashOf } from './secrets.mjs';

const outcomes = new Set(['ready', 'none', 'many', 'small', 'edge', 'light', 'blur', 'unreadable']);
export const makeSelfieChecks = ({ python, script, signal }) => {
  const cache = new Map();
  let worker, pending = 0, last = Promise.resolve(), idle;
  const close = () => {
    clearTimeout(idle);
    worker?.kill();
    worker = undefined;
  };
  signal.addEventListener('abort', close, { once: true });
  const start = () => {
    const child = spawn(python, ['-I', '-u', script, 'check'], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
    let reply;
    const failure = () => {
      if (worker === child) close();
      reply?.('offline');
    };
    child.on('error', failure);
    child.once('close', failure);
    child.stdin.on('error', failure);
    lines.on('line', (line) => { if (outcomes.has(line)) reply?.(line); else failure(); });
    child.check = (jpeg) => new Promise((resolve) => {
      const timer = setTimeout(failure, 15_000);
      reply = (value) => { clearTimeout(timer); reply = undefined; resolve(value); };
      child.stdin.write(jpeg.toString('base64') + '\n');
    });
    return child;
  };
  const run = async (bytes) => {
    if (signal.aborted || !python) return 'offline';
    const jpeg = await sharp(bytes, { limitInputPixels: 4_000_000 }).rotate()
      .resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 82, mozjpeg: true }).toBuffer().catch(() => null);
    if (!jpeg) return 'unreadable';
    if (signal.aborted) return 'offline';
    clearTimeout(idle);
    worker ??= start();
    const status = await worker.check(jpeg);
    idle = setTimeout(close, 60_000);
    idle.unref();
    return status;
  };
  return async (token, bytes) => {
    // Bind a short-lived check to the invitation and exact submitted bytes. Never
    // accept a browser's own assessment or persist the selfie in the cache.
    const key = hashOf(token + '/' + hashOf(bytes)), hit = cache.get(key);
    if (hit && hit.expires > Date.now()) return hit.result;
    if (pending >= 12) return 'busy';
    pending++;
    const result = last.then(() => run(bytes)).catch(() => 'offline');
    last = result;
    if (cache.size >= 256) cache.delete(cache.keys().next().value);
    cache.set(key, { expires: Date.now() + 300_000, result });
    const status = await result;
    pending--;
    if (status === 'offline') cache.delete(key);
    return status;
  };
};
