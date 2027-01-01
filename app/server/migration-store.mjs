/** A transfer is one directory. Moving it on the same filesystem parks
 * the complete checkpoint, including a partially read account. No staff
 * key is written to disk. Older single-transfer installations use the
 * same active path and encryption key. */
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import yazl from 'yazl';
import { writePrivately } from './config.mjs';
import { hashOf, makeSecrets } from './secrets.mjs';
import { sourceFiles } from './migration-files.mjs';

const valid = id => typeof id === 'string' && /^[a-f0-9]{24}$/.test(id);
const missing = () => { throw new Error('The saved import could not be opened. Check the original manager code and the files on the Workshop computer.'); };

export function migrationStore(folder, scope) {
  const suffix = hashOf(scope).slice(0, 20);
  const active = join(folder, 'migration-' + suffix);
  const shelf = actor => join(folder, 'imports-' + suffix, hashOf(actor));
  const box = makeSecrets(hashOf('migration-source/' + scope));
  const location = (actor, id) => valid(id) ? join(shelf(actor), id) : missing();
  const read = (dir, file, job) => {
    const saved = box.unseal(readFileSync(join(dir, file), 'utf8'));
    if (saved?.file !== file || (job?.format === 2 && saved.id !== job.id)) missing();
    return saved.data;
  };
  const state = (dir, actor, id) => {
    const job = read(dir, 'state');
    if (!valid(job?.id) || !job.actor || (actor && (actor !== job.actor || id !== job.id))) missing();
    return job;
  };
  const put = (job, file, data, dir = active) =>
    writePrivately(join(dir, file), box.seal({ id: job.id, file, data }));
  const get = (job, file, dir = active) => read(dir, file, job);
  const saved = (actor, id) => {
    const dir = location(actor, id);
    return { job: state(dir, actor, id), dir };
  };
  const list = actor => {
    if (!existsSync(shelf(actor))) return [];
    return readdirSync(shelf(actor), { withFileTypes: true }).filter(f => f.isDirectory() && valid(f.name)).map(f => {
      try {
        const { job } = saved(actor, f.name);
        const { id, at, source, origin, account, phase, saved: count, total, retained, finished } = job;
        return { id, at, source, origin, account, phase, saved: count, total, retained: phase !== 'complete' || retained,
          finished, filenames: job.files?.map(file => file.name) };
      } catch { return { id: f.name, unreadable: true }; }
    }).sort((a, b) => (b.finished || b.at || 0) - (a.finished || a.at || 0));
  };
  function park(job) {
    const dir = location(job.actor, job.id);
    if (state(active).id !== job.id || existsSync(dir)) missing();
    mkdirSync(shelf(job.actor), { recursive: true, mode: 0o700 });
    if (job.phase === 'complete' && !job.retained) removeSource();
    // A restart may have turned an in-progress checkpoint into a pause in memory.
    put(job, 'state', job);
    renameSync(active, dir);
  }
  function restore(actor, id) {
    const { dir, job } = saved(actor, id);
    if (existsSync(active) || !['paused', 'review'].includes(job.phase)) missing();
    renameSync(dir, active);
    return job;
  }
  // An interrupted transfer can leave a page that it never counted.
  const removeSource = (dir = active) => {
    for (const name of readdirSync(dir)) if (name === 'files' || name.startsWith('page-')) rmSync(join(dir, name), { force: true });
  };
  function forgetSource(job, dir = active) {
    if (job.phase !== 'complete') missing();
    // Keep the removal action available if cleanup is interrupted.
    removeSource(dir);
    job.retained = false;
    put(job, 'state', job, dir);
  }
  const clear = (job, dir = active) => {
    if (state(dir).id !== job.id || job.pending) missing();
    rmSync(dir, { recursive: true, force: true });
  };
  function archive(job, profile, dir = active) {
    if (!job.review || (job.phase === 'complete' && !job.retained)) return null;
    const zip = new yazl.ZipFile();
    zip.addBuffer(Buffer.from(JSON.stringify(get(job, 'report', dir), null, 2)), 'comparison.json');
    if (!job.connected) sourceFiles(get(job, 'files', dir), profile).forEach(({ name, data }, i) =>
      zip.addBuffer(data, 'source-' + i + '.' + name.split('.').at(-1)));
    else for (let i = 0; i < job.pages; i++) zip.addBuffer(Buffer.from(JSON.stringify(get(job, 'page-' + i, dir))), 'page-' + i + '.json');
    zip.end();
    return zip.outputStream;
  }
  return { current: () => existsSync(join(active, 'state')) ? state(active) : null,
    put, get, list, saved, park, restore, removeSource, forgetSource, clear, archive };
}
