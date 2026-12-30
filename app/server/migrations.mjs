/** One live import per installation. Only the original manager may continue it.
 * The key stays in memory. After a restart the manager signs in and reviews
 * again. Recued reads and saves the long lists by itself and keeps its place,
 * so what it began goes on without this app. */
import { randomBytes } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { lossReport, reviewOf } from './migration-report.mjs';
import { migrationStore } from './migration-store.mjs';
import { hashOf } from './secrets.mjs';
import { OWN } from './door.mjs';
import { readSourceFiles, sourceFiles } from './migration-files.mjs';

const refuse = (text) => { throw new Error(text); };
const check = (ok, text) => { if (!ok) refuse(text); };
const fresh = () => randomBytes(12).toString('hex');
const phases = ['reading', 'comparing', 'checking', 'saving', 'verifying'];
const timeout = 'Recued did not confirm the request. Reconnect and compare again.';
const permissions = 'Check the manager code and connection access, then resume.';
const outdated = 'Update the pack for the connected account in Recued before reading from it. You can import a file from your old app meanwhile.';
const disk = 'Check free space and write access on the Workshop computer, then resume.';
const reason = (error) => error.path ? disk : error.message || timeout;
const active = (job) => phases.includes(job?.phase);
const savedIn = ({ counts }) => counts.reduce((n, r) => n + r.saved, 0);

export function makeMigrations({ kit, config, folder, door, shop, automations, delay = wait }) {
  const { profiles, convert, connectedTables, compare: reconcile, write, target, imports, importRow } = kit.migrations;
  const { read, writes, ready: compatible } = target(kit.pack.layout);
  const required = [read, ...Object.values(writes)];
  const can = (person, layout) => {
    if (!required.every(name => person.tools?.has(name))) return false;
    if (!layout) return true;
    const configured = target(layout);
    return configured?.read === read && Object.keys(writes).every(action => configured.writes[action] === writes[action]);
  };
  const store = migrationStore(folder, JSON.stringify([kit.id, config.recued, config.secret]));
  const put = (file, data) => store.put(job, file, data);
  const get = file => store.get(job, file);
  let job = null, unreadable = false;
  let work, pause = false, stopping = false;
  const save = () => put('state', job);
  // A damaged transfer must neither prevent the office opening nor be
  // replaced by a new import before the owner can recover the original.
  try {
    job = store.current();
    if (active(job)) { job.phase = 'paused'; job.message = 'Workshop restarted. Resume to check the saved work.'; }
  } catch { unreadable = true; }
  const viewer = (person) => person.staff?.id;
  const allowed = (person) => can(person) && viewer(person) && viewer(person) === job?.actor;
  const available = (person, profile) => {
    const streams = Object.values(profile.streams ?? {});
    return streams.length && streams.every(name => person.tools.has(name)) &&
      config.extras?.includes(streams[0]) && !config.halfway?.includes(streams[0]);
  };
  // What a manager's code still needs for Recued to save whole lists. Without it, records go one at a time.
  const lacking = (person) => Object.values(imports ?? {}).filter(name => !person.tools.has(name));
  // An older pack hands over one page at a time.
  const readable = (person, profile) => Object.values(profile.streams).every(name => person.tools.get(name)?.fields.list);
  const options = (person) => Object.entries(profiles).filter(([, p]) => !p.sections).map(([id, profile]) => ({ id, name: profile.name, history: profile.history,
    guide: profile.guide, files: profile.files,
    example: profile.example, historyExample: profile.historyExample,
    ...(available(person, profile) && { connection: true }) }));
  const summary = (current, dir) => {
    const { id, source, account, phase, message, until, saved, total, connected, review, retained, at, finished, setup } = current;
    const read = Object.fromEntries(Object.entries(current.read).map(([k, { count, done }]) => [k, { count, done }]));
    return { id, source, name: profiles[source]?.name ?? source, account, phase, message, until, saved, total, read, connected, review,
      retained, at, finished, setup, active: active(current),
      matching: current.matching, matchingOption: !current.counts && profiles[source]?.matching,
      ...(review && !active(current) && { report: reviewOf(store.get(current, 'report', dir)) }) };
  };
  const history = person => store.list(viewer(person)).map(row => ({ ...row, name: profiles[row.source]?.name ?? row.source }));
  const view = person => {
    if (!job) return { ok: true, options: options(person), history: history(person) };
    if (!allowed(person)) return { ok: false, say: 'Another manager has an import open. Ask them to finish it first.' };
    return { ok: true, job: { ...summary(job), lacking: lacking(person).map(kit.nameOf) } };
  };
  const ready = () => {
    check(!pause && !stopping, 'Paused. Resume to compare against the latest saved records.');
  };
  const checkpoint = (phase, message = '') => {
    job.phase = phase; job.message = message; delete job.until; save();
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
  const ask = async (person, call, writing = false) => {
    for (let attempt = 0; ; attempt++) {
      ready();
      check(allowed(person), permissions);
      const result = await call();
      if (result.ok) return result.answer;
      if (result.asked) {
        job.pending = result.ref; save();
        refuse('Waiting for the owner in Recued. Resume after the decision.');
      }
      if (['out', 'off', 'account', 'level'].includes(result.why)) refuse(permissions);
      if (attempt >= 4 || !(result.why === 'busy' || !writing && ['silent', 'there'].includes(result.why))) refuse(result.say || timeout);
      job.message = 'Waiting to retry…';
      await delay(1000 * 2 ** attempt);
      job.message = '';
    }
  };
  const request = (person, name, args, writing) => {
    const tool = person.tools.get(name);
    check(tool, permissions);
    return ask(person, () => door.run(person.key, tool, args, OWN), writing);
  };
  // Looks at what Recued does by itself until it has come this far.
  const follow = async (person, ref, until) => {
    for (let pause = 250; ; pause = Math.min(pause * 2, 4000)) {
      const state = await ask(person, () => door.follow(person.key, ref)), { halted, waiting } = state;
      check(halted?.by !== 'problem', halted?.reason);
      job.message = halted ? 'Paused in Recued. The owner can resume it on the recipe’s page.' : waiting?.reason ?? '';
      job.until = waiting?.until;
      if (until(state)) return state;
      check(!state.over, 'This import was ended in Recued. Compare again before continuing.');
      await delay(pause);
    }
  };
  // Recued reads each list at the pace the other service allows, and keeps it until it is here.
  const collect = async (person, profile) => {
    for (const [key, progress] of Object.entries(job.read)) {
      if (progress.done) continue;
      // A list is here to its end or not at all. An earlier version kept half of one.
      while (job.pages && get('page-' + (job.pages - 1)).key === key) job.pages--;
      await verified(person);
      check(readable(person, profile), outdated);
      // Asked again under the same name, Recued goes on with the same list.
      const { ref } = await request(person, profile.streams[key], { list: job.id });
      progress.ref = ref; save();
      const within = (ok) => {
        if (ok) return;
        void door.end(person.key, ref);
        refuse('This import is too large. Choose an export of up to 50,000 records and 50 MB per list.');
      };
      await follow(person, ref, ({ read, phase }) => {
        within(read <= 50000);
        progress.count = read;
        return phase === 'kept';
      });
      let pages = job.pages, bytes = 0;
      for (let after = ''; after !== null;) {
        const { records, next, account } = await ask(person, () => door.follow(person.key, ref, after));
        check(account && (job.account || account) === account, 'The connected account changed. Restore the original connection before continuing.');
        bytes += Buffer.byteLength(JSON.stringify(records));
        within(bytes <= 50000000);
        put('page-' + pages++, { key, rows: records.map(({ id, values }) => ({ id, ...values })) });
        job.account = account;
        after = next;
      }
      job.pages = pages; progress.done = true; save();
      await door.end(person.key, ref);
    }
  };
  const source = async (profile) => {
    if (!job.connected) return readSourceFiles(get('files'), profile);
    const pages = Object.fromEntries(Object.keys(job.read).map(k => [k, []]));
    for (let i = 0; i < job.pages; i++) {
      const { key, rows, data } = get('page-' + i);
      pages[key].push(...rows ?? data.page.results);
    }
    return connectedTables(pages);
  };
  // Approved records of one kind go to Recued as one list. It compares each once
  // more, and after the yes it saves them, through a restart of either program.
  const saveList = async (person, action, rows) => {
    const before = job.saved, parts = [];
    let size = Infinity;
    for (const row of rows.map(importRow)) {
      const bytes = Buffer.byteLength(JSON.stringify(row));
      size += bytes;
      if (size > 1000000 || parts.at(-1).length === 1000) { parts.push([]); size = bytes; }
      parts.at(-1).push(row);
    }
    // Recued takes a name once, so half a list from before never comes back.
    job.lists = (job.lists ?? 0) + 1; save();
    for (const [i, part] of parts.entries()) {
      const { ref } = await request(person, imports[action], { rows: part, list: job.id + '-' + job.lists, last: i === parts.length - 1 });
      if (job.list !== ref) { job.list = ref; save(); }
    }
    // It is over at once where everything is there already.
    const compared = await follow(person, job.list, state => ['review', 'finished'].includes(state.phase));
    const refused = (compared.review ?? compared).refused, [first] = compared.problems;
    check(!refused, refused + ' of these records cannot be saved. ' + [first?.label, first?.reason].filter(Boolean).join(' · '));
    if (compared.review) {
      await verified(person);
      guardRules();
      const response = await request(person, imports.save, { import_id: job.list, review_id: compared.review.review_id }, true);
      check(response?.done, timeout);
      await follow(person, job.list, state => { job.saved = before + state.saved; return ['review', 'finished'].includes(state.phase); });
    }
    await settle(person);
  };
  const saveEach = async (person, action, rows) => {
    for (const [i, args] of rows.entries()) {
      if (i % 25 === 0) { await verified(person); guardRules(); save(); }
      const response = await request(person, writes[action], args, true);
      check(response?.done && response.id === args.id, timeout);
      job.saved++;
    }
  };
  // Recued finishes a list the manager approved. Any other is ended here. What is missing then is compared and handed in anew.
  const settle = async (person) => {
    const { ok, why, answer } = await door.follow(person.key, job.list);
    check(ok || why === 'gone', timeout);
    if (answer?.phase === 'saving' && answer.halted?.by !== 'problem') {
      checkpoint('saving');
      await follow(person, job.list, state => state.phase !== 'saving');
    }
    if (ok) await door.end(person.key, job.list);
    delete job.list; save();
  };
  const compare = async (person, data) => {
    const live = await request(person, read, {});
    ready();
    return reconcile(data, live, job.actor);
  };
  const present = (info, losses) => {
    const transfer = { id: job.id, provider: profiles[job.source].name, started: new Date(job.at).toISOString(),
      via: job.connected ? 'connection' : 'files', utc: job.utc, matching: job.matching, files: job.files,
      received: Object.fromEntries(Object.entries(job.read).map(([name, r]) => [name, { count: r.count }])) };
    put('report', { ...info, losses, transfer });
    job.review = fresh();
  };
  // The verification receipt is durable before any source bytes are removed.
  if (job?.phase === 'complete' && !job.retained) {
    try { store.removeSource(); } catch { job.message = 'Records verified. Remove the saved copy to finish cleanup.'; }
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
    if (job.list) await settle(person);
    const profile = profiles[job.source];
    if (job.connected) await collect(person, profile);
    ready();
    checkpoint(apply ? 'checking' : 'comparing');
    const { data, losses } = convert(job, await source(profile));
    const current = await compare(person, data);
    const { jobs, info, setup } = current;
    if (profile.accountInFile) { job.account = info.user; job.origin = info.source; }
    job.setup = !!setup;
    job.saved = savedIn(info);
    job.total = job.saved + jobs.length;
    const fingerprint = hashOf(JSON.stringify([info, losses, jobs, setup]));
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
    if (setup) {
      await verified(person);
      guardRules();
      const result = await request(person, writes[setup.action], setup.args, true);
      check(result?.done, timeout);
      job.setup = false;
      save();
    }
    const groups = Map.groupBy(jobs.map(one => write(data, one)), ({ action }) => action);
    // Contacts come before their history. Changes to saved records check each revision, so they go one at a time.
    const listed = lacking(person).length === 0;
    for (const [action, group] of groups)
      await (listed && imports?.[action] ? saveList : saveEach)(person, action, group.map(({ args }) => args));
    checkpoint('verifying');
    const final = await compare(person, data);
    check(!final.setup && !final.jobs.length && final.info.counts.every(r => r.matched + r.changed === r.source), 'Some records are missing. Compare again before continuing.');
    job.saved = savedIn(final.info);
    job.finished = Date.now();
    present({ ...final.info, completed: new Date(job.finished).toISOString() }, losses);
    checkpoint('complete', final.info.changes.length ? 'Finished with differences. Check the comparison.' : 'All selected records accounted for.');
    if (!job.retained) store.removeSource();
  };
  function launch(person, apply) {
    pause = false;
    try { checkpoint(apply ? 'checking' : 'reading'); }
    catch { job.phase = 'paused'; job.message = disk; return; }
    work = run(person, apply).catch(async error => {
      // A manager's pause also holds what Recued is saving. A list that is only read goes on.
      if (pause && job.list) await door.end(person.key, job.list);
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
  // Nobody needs what Recued still reads or holds for an import that was removed here.
  const endLists = (person, { list, read }) => {
    for (const ref of [list, ...Object.values(read).map(r => !r.done && r.ref)]) if (ref) void door.end(person.key, ref);
  };
  const handle = (person, body) => {
    try {
      check(!stopping && can(person) && viewer(person), permissions);
      const actor = viewer(person);
      if (body.action === 'history') return { ok: true, history: history(person), busy: !!job || unreadable };
      if (['inspect', 'deleteSaved', 'discardSource'].includes(body.action)) {
        const { job: saved, dir } = store.saved(actor, body.id);
        if (body.action === 'inspect') return { ok: true, archived: summary(saved, dir), busy: !!job || unreadable };
        check(body.confirmed === true, 'Confirm removal first.');
        if (body.action === 'deleteSaved') { store.clear(saved, dir); endLists(person, saved); }
        else store.forgetSource(saved, dir);
        return { ok: true, history: history(person), busy: !!job || unreadable };
      }
      check(!unreadable, 'The saved import could not be opened. Ask the owner to restore the Workshop data before starting another import.');
      if (body.action === 'status') return view(person);
      if (body.action === 'restore') {
        check(!job && !work, 'Finish the current import first.');
        job = store.restore(actor, body.id);
        launch(person, false);
      } else if (body.action === 'start') {
        check(!job && !work, 'Finish the current import first.');
        check(compatible(person.tools.get(read).fields), 'Update the register pack in Recued before using a background import.');
        const { source, account, connected } = body;
        check(typeof source === 'string' && Object.hasOwn(profiles, source), 'Choose a source.');
        const profile = profiles[source], streams = {};
        let files;
        if (connected === true) {
          check(available(person, profile), permissions);
          check(readable(person, profile), outdated);
          const keys = Object.keys(profile.streams);
          for (const key of body.history === true ? keys : keys.slice(0, 1))
            streams[key] = { count: 0, done: false };
        } else {
          check(profile.accountInFile || typeof account === 'string' && /^[\w.@-]{1,100}$/.test(account), 'Enter one stable account ID, using letters, numbers, dots, dashes or underscores.');
          files = sourceFiles(body.files, profile).map(({ name, data, section }, i) => ({
            name, section, bytes: data.length, sha256: hashOf(data), copy: 'source-' + i + '.' + name.split('.').at(-1),
          }));
        }
        const next = { id: fresh(), format: 2, at: Date.now(), actor, source, files, account: connected === true || profile.accountInFile ? '' : account,
          connected: connected === true, utc: body.utc === true, matching: false,
          read: streams, saved: 0, pages: 0, retained: false };
        if (files) store.put(next, 'files', body.files);
        job = next;
        launch(person, false);
      } else {
        check(job && allowed(person) && body.id === job.id, 'Reopen this migration with the original manager code.');
        if (body.action === 'pause' && work) pause = true;
        else {
          check(!work, 'Wait for the current step to finish.');
          if (body.action === 'resume' && ['paused', 'review'].includes(job.phase)) launch(person, false);
          else if (body.action === 'match' && job.phase === 'review' && body.review === job.review &&
            profiles[job.source].matching && !job.counts && typeof body.matching === 'boolean') {
            job.matching = body.matching;
            launch(person, false);
          } else if (body.action === 'approve' && job.phase === 'review' && body.review === job.review && body.accepted === true) {
            guardRules();
            check(!job.setup || body.settings === true, 'Confirm the changes to shared settings before importing.');
            job.retained = body.keep === true;
            launch(person, true);
          } else if (body.action === 'park' && ['review', 'paused', 'complete'].includes(job.phase)) {
            check(!job.pending, 'Resolve the pending request in Recued and resume before putting this import away.');
            // Put away, it is not saved to its end behind the manager's back.
            if (job.list) void door.end(person.key, job.list);
            store.park(job);
            job = null;
          } else if (body.action === 'clear' && body.confirmed === true) {
            check(!job.pending, 'Resolve the pending request in Recued and resume before clearing this import.');
            store.clear(job);
            endLists(person, job);
            job = null;
          } else refuse('Review the latest comparison before continuing.');
        }
      }
      return view(person);
    } catch (error) {
      return { ok: false, say: error.code === 'ENOENT' ? 'This saved import is unavailable.' : reason(error) };
    }
  };
  const archive = (person, id, format = null) => {
    if (!can(person) || !viewer(person)) return null;
    try {
      if (job?.id === id && (work || !allowed(person))) return null;
      const { job: item, dir } = job?.id === id ? { job } : store.saved(viewer(person), id);
      if (!item.review) return null;
      if (format === null) return store.archive(item, profiles[item.source], dir);
      const info = store.get(item, 'report', dir);
      if (format === 'txt') return lossReport(info);
      if (format === 'json') return JSON.stringify(info, null, 2);
      return null;
    } catch { return null; }
  };
  // Recued may still be saving an open list after this app was restarted.
  return { can, handle, archive, layout: kit.layout, idle: () => work, saving: () => !!job?.list || ['saving', 'verifying'].includes(job?.phase),
    stop: async () => { stopping = true; await work; } };
}
