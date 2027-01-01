import { prospects } from './prospects.js';
import { migrate, pendingMigration } from './register-migration.js';
import { availability, contracts, dispatcher } from './register-schedule.js';
/** A staff register. Every request runs under the current person's key.
 * Changes from another screen only trigger a read. They never supply row data. */
import { fieldPhone } from './register-offline.js';
import { shiftButton } from './operations.js';
import { automations } from './automations.js';
import { registerKey } from './field-sync.js';
import { useZone, zone } from './register-clock.js';
import { attention, changes, terms, touch } from './register-work.js';
import { bulk, chooseZone, duplicates, vocabulary } from './register-tools.js';
import { newTap } from '../fields.js';
import { button, group, h, note, sheet } from '../ui.js';
import { day, finished, join, overdue, prepare, record, selectRows, showDate, valuesOf } from './register-model.js';
import { choose, edit, filter, line, newRecord, saveView, settings } from './register-editor.js';
import { importRows, fieldImport, importHistory, exportSheet } from './register-import.js';
import { profile, quiet, results, resumeField, today, work } from './register-views.js';

const primary = {
  personal: ['Today', 'Contacts', 'Activity', 'Calendar'],
  sales: ['Today', 'Contacts', 'Sales', 'Follow-ups'],
  service: ['Today', 'Contacts', 'Jobs', 'Dispatch'],
  field: ['Today', 'My jobs', 'Calendar', 'Map'],
};
const all = ['Today', 'Contacts', 'Activity', 'Calendar', 'Follow-ups', 'Jobs', 'My jobs', 'Dispatch', 'Sales', 'Map', 'Gallery', 'Reports', 'Needs attention', 'What changed'];
const kinds = { Contacts: 'contact', Activity: 'log', 'Follow-ups': 'reminder', Jobs: 'job', Dispatch: 'job', Sales: 'sale' };
const formats = (tab) => tab === 'Calendar' ? ['Week', 'Day', 'Month'] :
  ['Sales', 'Jobs', 'My jobs'].includes(tab) ? ['List', 'Board', 'Table'] :
    ['Activity', 'Contacts', 'Follow-ups'].includes(tab) ? ['List', 'Table'] : [];
const pageFor = (next, back = false) => {
  const filters = ['Dispatch', 'Map', 'Follow-ups'].includes(next.tab) ? { state: 'active' } : { reverse: next.tab === 'Activity' };
  const fmt = ['Sales', 'Jobs'].includes(next.tab) ? 'Board' : formats(next.tab)[0];
  return { ...next, offset: back ? next.offset : undefined, format: formats(next.tab).includes(next.format) ? next.format : fmt, filters: { ...next.filters ?? filters } };
};
const menu = (d) => sheet('More', (close) => {
  const action = (title, run, options) => button(title, () => { close(); run(); }, options);
  return h('div', {}, h('div', { class: 'rg-grid' }, d.tabs.map((tab) => action(terms(d.db, tab), () => d.go({ tab }), { kind: tab === d.page.tab ? 'main' : 'plain' }))),
    d.db.views.length > 0 && group('Saved views', d.db.views.map((v) => line(
      action(join(v.data.name, v.audience === 'office' && 'Shared'), () => d.go(v.data.page)),
      action(d.pin === v.id ? 'Unpin' : 'Pin', () => d.pinView(v.id), { kind: 'quiet' })))),
    !d.field && line(shiftButton(d.ctx, 'office', '', (id) => d.open(id), close, dispatcher(d)), d.ctx.screen.settings && action('Custom fields', () => settings(d)),
      d.canUseRules() && action('Automations', d.rules),
      action('Import contacts', () => d.import(false)), action('Import activities', () => d.import(true))),
    !d.field && line(
      d.prospects && action('Prospects', d.prospects),
      d.ctx.screen.settings && action('Migration assistant', () => migrate(d)),
      d.ctx.screen.settings && action('Worker availability', () => availability(d)),
      action('Service contracts', () => d.full(contracts)),
      d.ctx.screen.settings && action('Import field settings', () => fieldImport(d)),
      d.ctx.screen.settings && action('Business terms', () => vocabulary(d)),
      d.ctx.screen.merge && action('Possible duplicates', () => d.full(duplicates)),
      action('Import history', () => d.full(importHistory)), action('Export', () => exportSheet(d))),
    line(d.phone && action('Offline work', d.phone.settings), action('Time zone', () => chooseZone(d)), action('Refresh', d.load)));
});
function pager(d) {
  const info = d.db.window;
  if (!info || info.total <= info.size || (d.page.tab === 'Reports' && !d.page.id)) return;
  const { offset, size, total } = info;
  const page = d.page;
  const move = delta => { if (!d.searching && d.page === page) d.go({ ...page, offset: offset + delta }, true); };
  return line(offset > 0 && button('Previous page', () => move(-size), { icon: 'back' }),
    quiet(`${offset + 1}–${Math.min(total, offset + size)} of ${total}`),
    offset + size < total && button('Next page', () => move(size), { icon: 'next' }));
}
function list(d) {
  const { page, db } = d, { tab, filters } = page;
  const body = h('div', { class: 'rg-stack' }), count = h('span', { class: 'help' });
  const selected = () => db.window ? (tab === 'Contacts' ? [...db.clients.values()] : db.items) : selectRows(db, page).filter((r) => tab !== 'Needs attention' || attention(r).length);
  const draw = () => {
    const rows = selected();
    const n = db.window?.total ?? rows.length;
    count.textContent = n === 1 ? '1 record' : n + ' records';
    body.replaceChildren(results(d, rows));
  };
  const search = h('input', { type: 'search', placeholder: 'Search ' + tab.toLowerCase(), value: filters.q ?? '', 'aria-label': 'Search',
    maxlength: 512, oninput: () => {
      filters.q = search.value;
      if (!db.window) return draw();
      body.replaceChildren(quiet('Searching…'));
      count.textContent = '';
      d.search(page);
    } });
  draw();
  const fmt = formats(tab), active = Object.entries(filters).some(([key, value]) => key !== 'q' && value);
  const change = (e) => d.go({ ...page, format: e.target.value });
  return [h('div', { class: 'row rg-tools' }, search, button('Filters', () => filter(d), { kind: active ? 'main' : 'plain' }),
    fmt.length > 0 && choose(fmt, page.format, { 'aria-label': 'Display', onchange: change }),
    d.ctx.screen.saves && button('Save view', () => saveView(d), { kind: 'quiet' }), count,
    active && button('Reset', () => d.go({ ...page, filters: {} }), { kind: 'quiet' })),
    filters.archived && quiet('Showing archived records only.'),
    !d.field && !filters.archived && ['Contacts', 'Activity', 'Sales', 'Jobs', 'Dispatch', 'Follow-ups'].includes(tab) &&
      line(button((tab === 'Contacts' ? 'Edit categories' : 'Bulk edit') + (db.window?.total > db.window?.size ? ' on this page' : ''),
        () => { if (!d.searching && d.page === page) bulk(d, selected()); }, { kind: 'quiet' })),
    body];
}
function team(d) {
  const log = d.history;
  if (!log) return quiet('Reading team history…');
  return group('Recent changes', log.more && quiet('Showing the latest 200 changes.'),
    !log.rows.length && quiet('No changes yet.'), log.rows.map((row) => {
      const contact = d.db.clients.get(row.thing);
      const item = d.db.entries.get(row.thing) ?? d.db.entries.get([...d.db.notes, ...d.db.files].find((x) => x.id === row.thing)?.entry);
      return h('div', { class: 'rg-history' }, h('div', {}, h('strong', {}, row.who), ' · ', row.what, quiet(showDate(row._record.created_at))),
        (contact || item) && button(contact?.name ?? item.subject, () => d.open(row.thing === contact?.id ? row.thing : item.id, !!contact), { kind: 'quiet' }));
    }));
}

export function register(ctx) {
  const { app, screen } = ctx, field = screen.view === 'field';
  const el = h('div', { class: 'rg' }, quiet('Opening your work…'));
  const prefix = registerKey(ctx.layoutId, app.me.id);
  const tabs = field ? [...primary.field, 'Follow-ups', 'Needs attention', 'What changed'] : [...all, ...screen.history ? ['Team history'] : []];
  let stopped = false, changed, busy = false, pending = false, version = 0, last = '', timer;
  const previous = [];
  const d = { ctx, field, tabs, page: { tab: 'Today', filters: {} }, db: null, draft: null, pin: null };
  const phone = field && !ctx.preview ? fieldPhone(ctx, prefix, () => d.refresh()) : null;
  d.phone = phone;
  d.migrationPending = (value) => { d.hasMigration = value; if (!stopped && d.db) render(); };
  d.canUseRules = () => !field && !ctx.preview && app.me?.layouts.some(l => l.id === ctx.layoutId && l.automations);
  d.rules = () => { if (d.canUseRules()) d.full(automations); };
  const stored = (name) => app.store.get('kept', prefix + name).catch(() => null);
  const store = async (name, value) => {
    if (!app.store.lasting) { note('Storage is unavailable on this device. Keep this page open until you save to Recued.', 'danger'); return false; }
    try {
      if (value) await app.store.put('kept', value, prefix + name);
      else await app.store.remove('kept', prefix + name);
      return true;
    } catch { note('This device could not save your changes.', 'danger'); return false; }
  };
  d.keep = async (value) => {
    if (!await store('draft', value)) return false;
    d.draft = value; render(); return true;
  };
  d.pinView = async (id) => {
    const next = id === d.pin ? null : id;
    if (await store('pin', next)) { d.pin = next; render(); }
  };
  const server = !field && !ctx.preview && Boolean(ctx.tool?.(screen.from)?.fields?.register_prefix);
  d.query = async (request, round) => {
    const params = { layout: ctx.layoutId, zone: Intl.DateTimeFormat().resolvedOptions().timeZone, ...request };
    while (!stopped) {
      const result = await app.post('/api/register/search', params);
      if (stopped || (round != null && round !== version)) return;
      if (!result.ok) { note(result.say || 'Could not read the register. Refresh and try again.', 'danger'); return; }
      if (!result.pending) return result.answer;
      if (!d.db) el.replaceChildren(quiet('Preparing your register · ' + result.count.toLocaleString() + ' records read…'));
      params.poll = true;
    }
  };
  // These tools compare records across the entire register. Only load
  // their complete input when the person explicitly opens the tool.
  d.complete = async () => {
    if (!d.db?.window) return d.db;
    const all = await d.query({ action: 'all', fresh: true });
    return all && prepare(all);
  };
  d.full = async fn => {
    const db = await d.complete();
    if (db) return fn(db === d.db ? d : { ...d, db });
  };
  d.import = entry => d.full(desk => importRows(desk, entry));
  if (!field && !ctx.preview && screen.settings && ctx.can(screen.settings) && app.me.layouts.some(l => l.id === ctx.layoutId && l.migrations))
    d.importFile = () => migrate(d);
  let openProspects;
  if (!field && !ctx.preview && app.me.layouts.some(l => l.id === ctx.layoutId && l.prospects)) {
    d.prospects = async (id, handoff) => {
      if (openProspects) return;
      const controller = openProspects = new AbortController();
      try {
        await prospects(body => app.post('/api/prospects', body), false, id, handoff, controller.signal, app);
      } finally { openProspects = null; }
      if (!stopped && !controller.signal.aborted) await d.load();
    };
  }
  const handoff = app.at?.screen === screen.id && app.at.prospect;
  if (handoff) delete app.at.prospect;
  const shortcut = app.at?.screen === screen.id && app.at.customize;
  if (shortcut) delete app.at.customize;
  const overview = !field && app.at?.screen === screen.id && app.at.overview;
  if (overview) delete app.at.overview;
  if (d.importFile && app.at?.screen === screen.id && app.at.query.get('bring') === '1') d.page.tab = 'Contacts';
  else if (overview === 'Overdue' && tabs.includes('Follow-ups'))
    d.page = pageFor({ tab: 'Follow-ups', filters: { state: 'active', overdue: true } });
  else if (tabs.includes(overview)) d.page = pageFor({ tab: overview });
  else if (tabs.includes(screen.guidance?.tab)) d.page = pageFor({ tab: screen.guidance.tab });
  d.write = async (key, args, what) => {
    if (!ctx.can(screen[key])) { note('This action needs another staff role.', 'danger'); return false; }
    if (phone?.on && ['progress', 'notes'].includes(key)) return phone.save(key, args, d.db.who);
    const result = await ctx.tap({ recipe: screen[key], args, what });
    if (!result.done) d.refresh();
    return result.done;
  };
  d.change = async (row, patch) => {
    if (busy) return;
    if (!row.kind && patch.archived && (d.db.window?.openWork || d.db.items.some((x) => x.client === row.id && !x.archived && !finished(x) && (x.kind !== 'log' || x.bell || x.data.awaiting)))) {
      note('Finish or archive open work for this contact first.', 'danger'); return;
    }
    const args = { id: row.id, tap: newTap(), seen: row._record.revision };
    busy = true;
    try {
      const visit = field || (row.kind === 'job' && patch.state);
      const ok = await d.write(visit ? 'progress' : row.kind ? 'changes' : 'edits',
        { ...args, ...visit ? { occurred: new Date().toISOString(), ...patch } : valuesOf({ ...row, ...patch }) }, 'Update record');
      if (ok) await d.load();
      return ok;
    } finally { busy = false; }
  };
  let typing;
  d.search = page => {
    clearTimeout(typing);
    d.searching = true;
    version++;
    typing = setTimeout(() => d.go(page), 220);
  };
  d.go = (next, back = false) => {
    clearTimeout(typing);
    d.searching = false;
    if (!d.tabs.includes(next.tab)) return;
    d.restore = null;
    phone?.remember(next.id);
    if (!back && next.id) previous.push(d.page);
    else if (!back) previous.length = 0;
    d.page = pageFor(next, back);
    d.opened = null;
    if (d.db?.window) {
      version++;
      pending = true;
      const body = el.querySelector('.rg-content');
      if (!el.querySelector('input[type=search]:focus')) body?.replaceChildren(quiet('Loading…'));
      void load();
    } else {
      if (next.tab === 'Team history' || (next.id && field)) void d.load();
      render();
    }
    el.closest('main')?.scrollTo(0, 0);
  };
  d.open = (id, contact = false) => {
    if (d.page.id !== id) d.go({ ...d.page, id, contact });
  };
  if (phone) phone.openDraft = ({ id, kind }) => {
    d.go({ tab: 'My jobs', id });
    d.restore = { id, editor: kind };
  };
  const resume = async () => {
    const draft = d.draft, contact = draft.kind === 'contact';
    let db = d.db;
    if (db.window) {
      const found = await d.query({ page: { tab: 'Activity', id: draft.id, contact, client: draft.value.client } });
      if (!found) return;
      db = prepare(found);
    }
    const row = (contact ? db.clients : db.entries).get(draft.id);
    if (row && draft.revision == null) return note('Already saved. Check the record and discard this draft.', 'danger');
    return edit({ ...d, db }, draft.kind, { draft, row, person: db.clients.get(draft.value.client) });
  };
  function render() {
    if (stopped || !d.db) return;
    const { page, db } = d, { tab, id } = page;
    const active = document.activeElement, search = el.contains(active) && active.type === 'search' ? [active.selectionStart, active.selectionEnd] : null;
    const pinned = db.views.find((v) => v.id === d.pin);
    const nav = primary[field ? 'field' : db.preset] ?? primary.personal;
    const row = id && (page.contact ? db.clients : db.entries).get(id);
    const from = previous.at(-1);
    const navButton = (label, run, current) => h('button', { type: 'button', onclick: run, 'aria-current': current ? 'page' : null }, label);
    const links = h('nav', { class: 'rg-tabs', 'aria-label': 'Workspace' },
      nav.map((name) => navButton(terms(db, name), () => d.go({ tab: name }), name === tab)),
      navButton('More', () => menu(d), !nav.includes(tab)));
    const heading = id ? button('Back', () => d.go(previous.pop() ?? { tab }, true), { kind: 'quiet', icon: 'back', title: from?.tab }) :
      h('div', {}, tab === 'Today' && quiet(new Date().toLocaleDateString(undefined, { timeZone: zone(), weekday: 'long', month: 'long', day: 'numeric' })), h('h2', {}, terms(db, tab)));
    const kind = kinds[tab];
    const main = h('div', { class: 'row rg-heading' }, heading, h('span', { class: 'rg-grow' }),
      pinned && !id && button(pinned.data.name, () => d.go(pinned.data.page), { kind: 'quiet' }),
      d.prospects && !id && tab === 'Today' && button('Prospect inbox', () => d.prospects()),
      !id && tab === 'Contacts' && d.importFile && button('Import from a file', d.importFile),
      field ? button('Refresh', () => d.load(), { kind: 'quiet' }) : !id && button(kind ? { contact: 'Add contact', log: 'Log activity', reminder: 'Add follow-up', job: 'Add job', sale: 'Add sale' }[kind] : 'Add',
        () => kind ? edit(d, kind) : newRecord(d), { kind: 'main', icon: 'plus' }));
    let content;
    if (id) {
      if (!row || (field && d.opened === false)) content = group('No longer available', quiet('Return to the current list to check your work.'));
      else if (page.contact) content = profile(d, row);
      else content = field && d.opened?.item?.id !== id ? quiet('Checking assignment…') :
        work(d, field ? record(d.opened.item) : row, field ? d.opened : db);
    } else if (tab === 'Today') content = today(d);
    else if (tab === 'Team history') content = team(d);
    else if (tab === 'What changed') content = group('Updates from colleagues',
      quiet('Latest changes to your records since the last time this device opened the register.'),
      d.updates.length ? d.updates.map(({ row, by, at, text }) => h('div', { class: 'rg-history' },
        h('div', {}, by, ' · ', text, quiet(showDate(at))),
        button(row.name || row.subject, () => d.open(row.id, !row.kind), { kind: 'quiet' }))) : quiet('You are up to date.'));
    else content = list(d);
    el.replaceChildren(links, h('div', { class: 'rg-content' }, main, phone?.banner(), d.stale && quiet('Could not refresh. Check your connection, then refresh.'),
      d.hasMigration && line(quiet('An account migration is unfinished on this device.'), button('Review migration', () => migrate(d))),
      !field && d.draft && line(button('Resume draft', resume), button('Discard draft', () => { if (confirm('Discard this draft?')) void d.keep(null); }, { kind: 'quiet' })),
      pager(d), content));
    if (search) {
      const input = el.querySelector('input[type=search]');
      input?.focus({ preventScroll: true }); input?.setSelectionRange(...search);
    }
  }
  let refreshSource = false;
  const readRegister = async () => {
    if (d.searching) return;
    const fresh = refreshSource;
    refreshSource = false;
    const round = ++version;
    const { id, tab } = d.page;
    const history = tab === 'Team history' && !id && screen.history ? await ctx.look(screen.history, {}) : null;
    const answer = phone ? await phone.load(id) : { data: server ?
      await d.query({ page: d.page, since: d.since, fresh, things: history?.rows?.map(r => r.thing) }, round) : await ctx.look(screen.from, {}) };
    const { data } = answer;
    if (round !== version || stopped) return;
    if (!Array.isArray(data?.items)) {
      last = ''; d.stale = true;
      if (!d.db || field || d.db.window) { d.db = null; el.replaceChildren(group('Could not open your work', button('Try again', load))); }
      else render();
      return;
    }
    const opened = answer.opened;
    // Only redraw an unchanged register when the day rolls over or another callback becomes overdue.
    const now = Date.now();
    const snapshot = JSON.stringify([data, opened, history, phone?.on, phone?.cached, phone?.unfinished, phone?.drafts, phone?.tasks.map((t) => [t.args.tap, t.problem]), day(now), data.items.filter((row) => overdue(row, now)).length]);
    if (last === snapshot && !pending) return;
    pending = false; last = snapshot; d.stale = false;
    d.db = prepare(data);
    useZone(d.db.zone);
    const latest = data.window?.latest ?? [...d.db.clients.values(), ...d.db.items, ...d.db.notes, ...d.db.files].reduce((max, row) => Math.max(max, touch(row)), 0);
    d.since ??= latest;
    d.updates = data.window ? data.window.recent ?? [] : changes(d.db, d.since);
    if (!ctx.preview && app.store.lasting && !document.hidden) void store('seen', latest || 1);
    d.opened = opened ?? false; d.history = history;
    render();
    if (d.restore && d.restore.id === id && opened) {
      const { editor } = d.restore;
      d.restore = null;
      resumeField(d, record(opened.item), opened, editor);
    }
  };
  // A long page walk may overlap the next refresh. Finish it before
  // starting a new one, so a busy office still sees complete results.
  let reading, again;
  function load() {
    if (reading) { again = true; return reading; }
    reading = (async () => {
      do { again = false; await readRegister(); } while (again && !stopped);
    })().finally(() => { reading = undefined; });
    return reading;
  }
  d.load = () => { refreshSource = true; pending = true; return load(); };
  d.refresh = () => { clearTimeout(changed); changed = setTimeout(load, 180); };
  const visible = () => { if (!document.hidden) d.refresh(); };
  const start = async () => {
    [d.draft, d.pin, d.since] = await Promise.all([field ? null : stored('draft'), stored('pin'), stored('seen')]);
    d.hasMigration = !field && await pendingMigration(ctx).catch(() => false);
    d.restore = await phone?.restore().catch(() => null);
    if (d.restore?.id) {
      previous.push(d.page);
      d.page = { tab: 'My jobs', id: d.restore.id, filters: {} };
    }
    if (stopped) return;
    if (ctx.preview) { el.inert = true; await load(); return; }
    document.addEventListener('visibilitychange', visible);
    if (phone) window.addEventListener('online', visible);
    timer = setInterval(() => { if (!reading) visible(); }, 45_000);
    await load();
    if (!stopped && handoff && /^[a-f0-9]{32}$/.test(handoff)) {
      if (d.prospects && d.db && !d.stale) void d.prospects(null, handoff);
      else note('Open the prospect inbox with the linked Customer Desk manager account.', 'danger');
    }
    // These links are only shortcuts into the manager's existing tools.
    // Pairing, live register access and the settings grant are still needed.
    if (shortcut && !stopped && d.db && !d.stale && !field && screen.settings && ctx.can(screen.settings) && app.at?.screen === screen.id) {
      if (shortcut === 'fields') settings(d);
      if (shortcut === 'terms') vocabulary(d);
    }
  };
  void start();
  return { el, refresh: d.refresh, accessChanged: () => openProspects?.abort(), leave: () => {
    openProspects?.abort();
    stopped = true; clearTimeout(typing); phone?.stop(); window.removeEventListener('online', visible); clearTimeout(changed); clearInterval(timer); document.removeEventListener('visibilitychange', visible);
  } };
}
