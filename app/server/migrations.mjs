/** One live import per installation. Only the original manager may continue it.
 * The key stays in memory. After a restart the manager signs in and reviews
 * again. Source pages are committed before their cursors, never the reverse. */
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import yazl from 'yazl';
import { writePrivately } from './config.mjs';
import { hashOf, makeSecrets } from './secrets.mjs';
import { OWN } from './door.mjs';
import { readSourceFiles, sourceFiles } from './migration-files.mjs';

const refuse = (text) => { throw new Error(text); };
const check = (ok, text) => { if (!ok) refuse(text); };
const fresh = () => randomBytes(12).toString('hex');
const phases = ['reading', 'comparing', 'checking', 'saving', 'verifying'];
const timeout = 'Recued did not confirm the request. Reconnect and compare again.';
const permissions = 'Check the manager code and connection access, then resume.';
const disk = 'Check free space and write access on the Workshop computer, then resume.';
const reason = (error) => error.path ? disk : error.message || timeout;
const active = (job) => phases.includes(job?.phase);

export function makeMigrations({ kit, config, folder, door, shop, automations, delay = wait }) {
  const { profiles, convert, readPage, connectedTables, prepare, plan, write } = kit.migrations;
  const screen = kit.pack.layout.screens.find(s => s.block === 'register' && s.view === 'office');
  const required = [screen.from, screen.settings, screen.creates, screen.adds, screen.edits, screen.changes];
  const can = (person) => required.every(name => person.tools?.has(name));
  const scope = JSON.stringify([kit.id, config.recued, config.secret]);
  const path = join(folder, 'migration-' + hashOf(scope).slice(0, 20));
  const box = makeSecrets(hashOf('migration-source/' + scope));
  const put = (file, data) => writePrivately(join(path, file), box.seal({ file, data }));
  const get = (file) => {
    const saved = box.unseal(readFileSync(join(path, file), 'utf8'));
    check(saved?.file === file, 'The saved import could not be read. Use the original export.');
    return saved.data;
  };
  let job = null, unreadable = false;
  let work, pause = false, stopping = false;
  const save = () => put('state', job);
  // A damaged transfer must neither prevent the office opening nor be
  // replaced by a new import before the owner can recover the original.
  try {
    if (existsSync(join(path, 'state'))) job = get('state');
    if (active(job)) { job.phase = 'paused'; job.message = 'Workshop restarted. Resume to check the saved work.'; }
  } catch { unreadable = true; }
  const viewer = (person) => person.staff?.id;
  const allowed = (person) => can(person) && viewer(person) && viewer(person) === job?.actor;
  const available = (person, profile) => profile.streams && Object.values(profile.streams).every(name => person.tools.has(name)) &&
    config.extras?.includes(profile.streams.contacts) && !config.halfway?.includes(profile.streams.contacts);
  const options = (person) => Object.entries(profiles).map(([id, profile]) => ({ id, name: profile.name, history: profile.history,
    guide: profile.guide, example: profile.example, historyExample: profile.historyExample,
    ...(available(person, profile) && { connection: true }) }));
  const view = (person) => {
    if (!job) return { ok: true, options: options(person) };
    if (!allowed(person)) return { ok: false, say: 'Another manager has an import open. Ask them to finish it first.' };
    const { id, source, account, phase, message, saved, total, connected, review, retained, pages } = job;
    const read = Object.fromEntries(Object.entries(job.read).map(([k, { count, done }]) => [k, { count, done }]));
    return { ok: true, job: { id, source, name: profiles[source].name, account, phase, message, saved, total, read, connected, review, retained, pages,
      active: active(job), ...(review && !active(job) && { report: get('report') }) } };
  };
  const ready = () => {
    check(!pause && !stopping, 'Paused. Resume to compare against the latest saved records.');
  };
  const checkpoint = (phase, message = '') => {
    job.phase = phase; job.message = message; save();
  };
  const notify = () => { shop.refresh(); shop.touched(kit.layout, job.id); };
  const guardRules = () => check(!automations?.importsEnabled(), 'Pause rules that include imported records before starting a migration.');
  const verified = async (person) => {
    const result = await shop.who(person.key, { newest: true, strict: true });
    check(result.ok && result.person.id === person.id && allowed(result.person), permissions);
    if (job.connected) check(available(result.person, profiles[job.source]), permissions);
    ready();
  };
  // Never retry an uncertain write blindly. Reconcile every external ID
  // against Recued again before offering more writes.
  const request = async (person, name, args, writing = false) => {
    for (let attempt = 0; ; attempt++) {
      ready();
      const tool = person.tools.get(name);
      check(tool && allowed(person), permissions);
      const result = await door.run(person.key, tool, args, OWN);
      if (result.ok) return result.answer;
      if (result.asked) {
        job.pending = result.ref; save();
        refuse('Waiting for the owner in Recued. Resume after the decision.');
      }
      if (['out', 'off', 'account', 'level'].includes(result.why)) refuse(permissions);
      if (attempt >= 4 || !(result.why === 'busy' || !writing && ['silent', 'there'].includes(result.why))) refuse(timeout);
      job.message = 'Waiting to retry…';
      await delay(1000 * 2 ** attempt);
      job.message = '';
    }
  };
  const collect = async (person, profile) => {
    const sections = Object.keys(job.read);
    for (const key of sections) {
      const progress = job.read[key];
      while (!progress.done) {
        if (job.pages % 10 === 0) await verified(person);
        const data = await request(person, profile.streams[key], { after: progress.cursor });
        const { account, rows, cursor, total } = readPage(data);
        const count = progress.count + rows.length;
        check(total == null || progress.expected == null || total === progress.expected, 'The source total changed. Start from a fresh export.');
        const expected = progress.expected ?? total;
        check(expected == null || (cursor ? count < expected : count === expected),
          'The source total and received rows differ. Review a fresh export.');
        check(!job.account || job.account === account, 'The connected account changed. Restore the original connection before continuing.');
        check(!cursor || !progress.seen.includes(cursor), 'The connection repeated a page. Check the export before trying again.');
        check(progress.count + rows.length <= 50000 && job.pages < 2000, 'This import is too large. Choose a smaller export.');
        const bytes = Buffer.byteLength(JSON.stringify(data));
        check(job.bytes + bytes <= 50000000, 'The data exceeds 50 MB. Choose a smaller export.');
        put('page-' + job.pages, { key, data });
        progress.expected = expected;
        job.account = account;
        job.pages++; job.bytes += bytes;
        progress.count += rows.length;
        if (cursor) progress.seen.push(cursor);
        progress.cursor = cursor;
        progress.done = !cursor;
        save();
      }
    }
  };
  const source = async (profile) => {
    if (!job.connected) return readSourceFiles(get('files'), profile);
    const pages = Object.fromEntries(Object.keys(job.read).map(k => [k, []]));
    for (let i = 0; i < job.pages; i++) {
      const { key, data } = get('page-' + i);
      pages[key].push(...readPage(data).rows);
    }
    return connectedTables(pages);
  };
  const compare = async (person, data) => {
    const live = await request(person, screen.from, {});
    check(live?.who === job.actor && Array.isArray(live.items) && Array.isArray(live.clients), permissions);
    ready();
    const result = plan(data, prepare(live));
    check(!result.review, 'Apply business-wide settings separately before importing.');
    return result;
  };
  const present = (info, losses) => {
    put('report', { ...info, losses });
    job.review = fresh();
  };
  const removeSource = () => {
    rmSync(join(path, 'files'), { force: true });
    for (let i = 0; i < job.pages; i++) rmSync(join(path, 'page-' + i), { force: true });
  };
  // The verification receipt is durable before any source bytes are removed.
  if (job?.phase === 'complete' && !job.retained) {
    try { removeSource(); } catch { job.message = 'Records verified. Remove the saved copy to finish cleanup.'; }
  }
  const run = async (person, apply) => {
    await verified(person);
    if (job.pending) {
      const response = await door.follow(person.key, job.pending);
      check(!response.asked && (response.ok || ['no', 'gone'].includes(response.why)), 'Check the outstanding request in Recued, then resume.');
      delete job.pending;
      save();
      check(response.why !== 'no', 'Declined in Recued. Check saved work before continuing.');
    }
    const profile = profiles[job.source];
    if (job.connected) await collect(person, profile);
    ready();
    checkpoint(apply ? 'checking' : 'comparing');
    const { data, losses } = convert(job, await source(profile));
    const current = await compare(person, data);
    const { jobs, info } = current;
    job.saved = info.counts.reduce((n, r) => n + r.saved, 0);
    job.total = job.saved + jobs.length;
    const fingerprint = hashOf(JSON.stringify([info, losses, jobs]));
    if (!apply || job.fingerprint !== fingerprint) {
      job.fingerprint = fingerprint;
      present(info, losses);
      checkpoint('review', apply ? 'Records changed since the preview. Review the updated comparison.' : '');
      return;
    }
    guardRules();
    job.counts ??= info.counts;
    data.counts = job.counts;
    checkpoint('saving');
    let checked = -25;
    for (let index = 0; index < jobs.length;) {
      if (index - checked >= 25) { await verified(person); guardRules(); checked = index; }
      ready();
      const { action, args } = write(data, jobs[index]);
      const batch = kit.migrations.batches?.[action];
      const rows = [args];
      if (batch && person.tools.has(batch)) {
        let bytes = Buffer.byteLength(JSON.stringify(args));
        while (rows.length < 25 && index + rows.length < jobs.length) {
          const next = write(data, jobs[index + rows.length]);
          bytes += Buffer.byteLength(JSON.stringify(next.args));
          if (next.action !== action || bytes > 100000) break;
          rows.push(next.args);
        }
      }
      const response = rows.length > 1 ? await request(person, batch, { rows: rows.map(kit.migrations.batchRow) }, true)
        : await request(person, screen[action], args, true);
      check(response?.done && response.id === args.id && (rows.length === 1 || response.count === rows.length), timeout);
      job.saved += rows.length; index += rows.length;
      if (index - checked >= 25) save();
    }
    checkpoint('verifying');
    const final = await compare(person, data);
    check(!final.jobs.length && final.info.counts.every(r => r.matched + r.changed === r.source), 'Some records are missing. Compare again before continuing.');
    present({ ...final.info, completed: new Date().toISOString() }, losses);
    checkpoint('complete', final.info.changes.length ? 'Finished with differences. Check the comparison.' : 'All selected records accounted for.');
    if (!job.retained) removeSource();
  };
  function launch(person, apply) {
    pause = false;
    try { checkpoint(apply ? 'checking' : 'reading'); }
    catch { job.phase = 'paused'; job.message = disk; return; }
    work = run(person, apply).catch(error => {
      try {
        if (job.phase === 'complete') checkpoint('complete', 'Records verified. Remove the saved copy to finish cleanup.');
        else checkpoint('paused', reason(error));
      } catch {
        job.phase = 'paused';
        job.message = disk;
      }
    }).finally(() => {
      work = undefined;
      if (apply || job.saved) notify();
    });
  }
  const handle = (person, body) => {
    try {
      check(!stopping && can(person) && viewer(person), permissions);
      check(!unreadable, 'The saved import could not be opened. Ask the owner to restore the Workshop data before starting another import.');
      if (body.action === 'status') return view(person);
      if (body.action === 'start') {
        check(!job && !work, 'Finish the current import first.');
        const fields = person.tools.get(screen.from).fields;
        check(fields?.register_part && fields.register_cursor, 'Update the register pack in Recued before using a background import.');
        const { source, account, connected } = body;
        check(typeof source === 'string' && Object.hasOwn(profiles, source), 'Choose a source.');
        const profile = profiles[source], read = {};
        if (connected === true) {
          check(available(person, profile), permissions);
          for (const key of Object.keys(profile.streams)) if (key === 'contacts' || body.history === true)
            read[key] = { count: 0, cursor: '', seen: [], done: false };
        } else {
          check(typeof account === 'string' && /^[\w.@-]{1,100}$/.test(account), 'Enter one stable account ID, using letters, numbers, dots, dashes or underscores.');
          sourceFiles(body.files);
          put('files', body.files);
        }
        job = { id: fresh(), at: Date.now(), actor: viewer(person), source, account: connected === true ? '' : account,
          connected: connected === true, utc: body.utc === true, read, saved: 0, pages: 0, bytes: 0, retained: true };
        launch(person, false);
      } else {
        check(job && allowed(person) && body.id === job.id, 'Reopen this migration with the original manager code.');
        if (body.action === 'pause' && work) pause = true;
        else {
          check(!work, 'Wait for the current step to finish.');
          if (body.action === 'resume' && ['paused', 'review'].includes(job.phase)) launch(person, false);
          else if (body.action === 'approve' && job.phase === 'review' && body.review === job.review && body.accepted === true) {
            guardRules();
            job.retained = body.keep === true;
            launch(person, true);
          } else if (body.action === 'clear' && body.confirmed === true) {
            check(!job.pending, 'Resolve the pending request in Recued and resume before clearing this import.');
            rmSync(path, { recursive: true, force: true });
            job = null;
          } else refuse('Review the latest comparison before continuing.');
        }
      }
      return view(person);
    } catch (error) { return { ok: false, say: reason(error) }; }
  };
  const archive = (person, id) => {
    if (!job || job.id !== id || !allowed(person) || !job.review || work || (job.phase === 'complete' && !job.retained)) return null;
    const zip = new yazl.ZipFile();
    zip.addBuffer(Buffer.from(JSON.stringify(get('report'), null, 2)), 'comparison.json');
    if (!job.connected) sourceFiles(get('files')).forEach(({ name, data }, i) => zip.addBuffer(data, 'source-' + i + '.' + name.split('.').at(-1)));
    else for (let i = 0; i < job.pages; i++) zip.addBuffer(Buffer.from(JSON.stringify(get('page-' + i))), 'page-' + i + '.json');
    zip.end();
    return zip.outputStream;
  };
  return { can, handle, archive, layout: kit.layout, idle: () => work, saving: () => ['saving', 'verifying'].includes(job?.phase),
    stop: async () => { stopping = true; await work; } };
}
