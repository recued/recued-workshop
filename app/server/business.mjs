/** Build the editor from the installed layout. Only the server knows how
 * each control changes the saved overlay. No client-supplied layout paths. */
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { isWhole, mergeLayout, parsed } from './layout.mjs';
import { inputsFor, shortLabel, startsHere, tabsFor } from './guidance.mjs';
import { OwnerError } from './owner.mjs';

const fail = message => { throw new OwnerError('layout', message); };
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const empty = o => Object.keys(o).length === 0;
const note = 'Workshop business settings';
const stale = () => fail('The layout or its draft changed. Reopen Business settings to review the latest version.');
const advanced = () => fail('Open Words, stages and lists to review this custom layout before using Business settings.');
const choices = names => names.map(name => [name, name]);
const assign = (obj, key, value, base) => {
  if (value === base) delete obj[key];
  else obj[key] = value;
};
function onRow(own, key, id, edit) {
  const list = own[key] ??= [];
  let part = list.find(r => r.id === id);
  if (!part) { part = { id }; list.push(part); }
  edit(part);
  if (Object.keys(part).length === 1) list.splice(list.indexOf(part), 1);
  if (!list.length) delete own[key];
}
function onScreen(own, screen, edit) {
  onRow(own, 'screens', screen.id, part => {
    const g = part.guidance ??= {};
    edit(g);
    if (empty(g)) delete part.guidance;
  });
}

function controls(kit, layout) {
  const pack = kit.pack.layout, result = [];
  const add = (section, group, key, label, value, base, write, extra) =>
    result.push({ section, group, key, label, value, base, write, ...extra });
  const words = (key, label, part = 'words') => {
    const base = pack[part]?.[key], value = layout[part]?.[key];
    if (typeof base !== 'string' || typeof value !== 'string') return;
    add('Names', 'Everyday words', part + '.' + key, label, value, base, (own, v) => {
      assign(own[part] ??= {}, key, v, base);
      if (empty(own[part])) delete own[part];
    });
  };
  words('thing', 'One item'); words('things', 'Several items');
  words('customer', 'Person you serve'); words('offer', 'Offer');
  if (pack.screens.some(s => s.block === 'album')) {
    words('album', 'Event list', 'fields'); words('create', 'Start an event', 'fields');
    words('title', 'Event name field', 'fields'); words('example', 'Example event name', 'fields');
    words('join', 'Guest invitation', 'fields');
  }
  const screens = layout.screens.filter(s => s.on.some(size => size === 'phone' || size === 'desk'));
  const top = screens.filter(startsHere);
  if (top.length > 1) add('Workflow', 'Opening the app', 'first', 'Start staff on',
    top.find(s => s.guidance?.first)?.id ?? '', '', (own, id) => {
      for (const s of top) if (s.guidance?.first || s.id === id)
        onScreen(own, s, g => assign(g, 'first', s.id === id ? true : undefined));
    }, { options: [['', 'Usual screen'], ...top.map(s => [s.id, s.name])] });
  for (const screen of screens) {
    const { id, guidance: g = {} } = screen;
    const base = pack.screens.find(s => s.id === id && s.block === screen.block);
    if (!base) continue;
    const key = id + '.';
    add('Names', 'Staff screens', key + 'name', base.name, screen.name, base.name, (own, v) =>
      onRow(own, 'screens', id, part => assign(part, 'name', v, base.name)), { distinct: 'Staff screens' });
    const tabs = tabsFor(screen);
    if (tabs.length) add('Workflow', 'Opening the app', key + 'tab', screen.view === 'office' ? 'Office starts on' : 'Field staff start on',
      g.tab ?? 'Today', 'Today', (own, v) => onScreen(own, screen, next => assign(next, 'tab', v, 'Today')), { options: choices(tabs) });
    const form = inputsFor(screen, layout, kit.variablesOf);
    if (!form) continue;
    const { title, labels, extra } = form;
    const titleKey = screen.block === 'form' ? key + 'name' : undefined;
    const set = (own, edit) => onScreen(own, screen, edit);
    for (const [field, original] of Object.entries(labels)) {
      add('Forms', title, key + 'label.' + field, original, g.labels?.[field] ?? original, original, (own, v) =>
        set(own, next => {
          assign(next.labels ??= {}, field, v, original);
          if (empty(next.labels)) delete next.labels;
        }), { distinct: title, form: id, titleKey });
      if (extra.includes(field)) add('Forms', title, key + 'require.' + field, 'Require ' + original, g.required?.includes(field) ?? false, false,
        (own, v) => set(own, next => {
          const required = new Set(next.required);
          if (v) required.add(field); else required.delete(field);
          if (required.size) next.required = extra.filter(name => required.has(name)); else delete next.required;
        }), { pair: key + 'label.' + field });
    }
    if (base.button) add('Forms', title, key + 'button', 'Submit button', screen.button, base.button, (own, v) =>
      onRow(own, 'screens', id, part => assign(part, 'button', v, base.button)));
    add('Workflow', 'Double-check before saving', key + 'confirm', title, g.confirm ?? false, false,
      (own, v) => set(own, next => assign(next, 'confirm', v ? true : undefined)), { titleKey });
  }
  for (const stage of layout.stages) {
    const base = pack.stages?.find(s => s.id === stage.id);
    if (base) add('Workflow', 'Stage names', 'stage.' + stage.id, base.name, stage.name, base.name,
      (own, v) => onRow(own, 'stages', stage.id, part => assign(part, 'name', v, base.name)), { distinct: 'Stage names' });
  }
  return result;
}

function compile(current, fields, edits, problemsIn) {
  if (!object(edits) || Object.keys(edits).some(k => !fields.some(f => f.key === k))) stale();
  const next = structuredClone(current), seen = new Map();
  let count = 0;
  for (const f of fields) {
    const raw = Object.hasOwn(edits, f.key) ? edits[f.key] : f.value;
    const value = typeof raw === 'string' ? raw.trim() : raw;
    if (value !== f.value) {
      const valid = f.options ? f.options.some(([id]) => id === value) :
        typeof f.base === 'boolean' ? typeof value === 'boolean' : shortLabel(value);
      if (!valid) fail('Check “' + f.label + '”. Choose one of the options or enter a short name without braces.');
      f.write(next, value);
      count++;
    }
    if (f.distinct) {
      const k = JSON.stringify([f.distinct, value.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ')]);
      if (seen.has(k) && (seen.get(k) || value !== f.value)) fail('Choose different names in “' + f.distinct + '”.');
      seen.set(k, value !== f.value);
    }
  }
  if (!count) fail('Change a setting before saving a draft.');
  if (Buffer.byteLength(JSON.stringify(next)) > 65536) fail('That layout is too large. Shorten some names.');
  const problems = problemsIn(next);
  if (problems.length) fail(problems.join(' '));
  return next;
}

// A saved draft can be resumed only if these same controls explain every
// difference. A note alone never authorizes editing or publishing a draft.
export function businessView(kit, row, problemsIn) {
  const pack = kit.pack.layout;
  const read = raw => {
    const value = raw ? parsed(raw) : {};
    if (!object(value) || isWhole(value) || problemsIn(value).length) advanced();
    return value;
  };
  const current = read(row?.changes), live = mergeLayout(pack, current);
  const office = live.screens.find(s => s.block === 'register' && s.view === 'office' && s.settings)?.id;
  const fields = controls(kit, live);
  const build = edits => compile(current, fields, edits, problemsIn);
  const version = createHash('sha256').update(JSON.stringify([kit.id, pack, row?.changes, row?.draft, row?.note, row?._record?.revision])).digest('hex');
  let saved, edits = {};
  if (row?.draft) {
    if (row.note !== note) throw new OwnerError('draft_waits');
    saved = read(row.draft);
    const other = new Map(controls(kit, mergeLayout(pack, saved)).map(f => [f.key, f.value]));
    for (const f of fields) if (f.value !== other.get(f.key)) edits[f.key] = other.get(f.key);
    if (!isDeepStrictEqual(build(edits), saved)) advanced();
  }
  return { build, saved, current, view: { version, layout: kit.layout, title: live.name, office, draft: !!saved, edits,
    fields: fields.map(({ write, ...f }) => f) } };
}

export const businessApi = ({ kitNow, rowOf, change, shop, problemsIn }) => {
  const read = async line => businessView(kitNow(), await rowOf(line), problemsIn);
  return {
    'GET /api/setup/business': async ({ owner }) => (await read(await owner())).view,
    'POST /api/setup/business': async ({ owner, body }) => {
      const line = await owner(), before = await read(line);
      if (body.version !== before.view.version) stale();
      const action = body.action;
      let expected;
      if (action === 'save') {
        expected = before.build(body.edits);
        await change(line, 'Save a draft', { changes: JSON.stringify(expected), note });
      } else {
        if (!before.saved || !['drop', 'publish'].includes(action)) stale();
        await change(line, action === 'drop' ? 'Throw the draft away' : 'Publish the draft');
      }
      await shop()?.readLayouts();
      const after = await read(line);
      if (!isDeepStrictEqual(after.saved, expected) ||
          !isDeepStrictEqual(after.current, action === 'publish' ? before.saved : before.current)) stale();
      return after.view;
    },
  };
};
