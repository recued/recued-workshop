/** Made-up things for the preview of a draft, so an owner sees it filled in before anyone works with it. */
import { papersIn, stagesOf } from '../page/screens.js';
import { recipesOf } from './layout.mjs';

const PEOPLE = ['Alex', 'Sam', 'Robin', 'Kim'];

export const sample = (layout, toolOf = () => undefined, now = Date.now()) => {
  const word = layout.words?.thing ?? 'item', title = (n) => `${word[0].toUpperCase()}${word.slice(1)} ${n}`;
  /** What stands in a place of the layout is that place's own name, so the owner sees where each thing goes. */
  const named = (name) => { const label = layout.fields[name]?.label ?? layout.fields[name], text = typeof label === 'string' ? label : name.replaceAll('_', ' '); return `${text[0].toUpperCase()}${text.slice(1)}`; };
  const long = Object.keys(layout.fields).find((name) => layout.fields[name]?.long === true);
  const stagesIn = (screen) => stagesOf(layout, screen).map((stage) => stage.id), stages = stagesIn(), screenOf = (block) => layout.screens.find((s) => s.block === block);
  const board = (screen) => {
    const card = screen.card ?? {}, fields = [card.title, ...(card.lines ?? [])].filter(Boolean), stages = stagesIn(screen);
    const rows = Array.from({ length: Math.max(6, stages.length * 2) }, (_, n) => ({
      id: `sample-${n + 1}`, stage: stages[n % Math.max(1, stages.length)] ?? null, revision: 0,
      ...Object.fromEntries(fields.map((field, i) => [field, i === 0 ? title(n + 1) : named(field)])),
      ...(card.alert ? { [card.alert]: n === 1 ? '?' : '' } : {}), ...(card.due ? { [card.due]: n % 3 === 0 ? new Date(now + n * 86_400_000).toISOString().slice(0, 10) : null } : {}), ...(card.since ? { [card.since]: now - n * 3_600_000 } : {}), ...(screen.counts ? { [screen.counts]: n < 2 } : {}),
      changed_by: PEOPLE[n % 4], last_change: '…' }));
    return { columns: fields.map((field) => ({ field, label: field })), rows };
  };
  const checklist = Object.entries(layout.checklists)[0], marks = screenOf('checklist')?.marks ?? [], kinds = screenOf('lines')?.kinds ?? [];
  const points = (checklist?.[1] ?? []).flatMap((group) => group.points);
  const lines = (kinds.length > 0 ? kinds : [{ value: '', name: title(1) }]).slice(0, 2).map((kind, n) => ({ id: `l${n}`, kind: kind.value, what: `${kind.name} ${n + 1}`, words: '', hours: null, quantity: '1.0000', price: `${40 + n * 25}.0000`, total: `${40 + n * 25}.0000`, tax: n === 0 ? '6.9400' : '11.2800', state: 'open', by: PEOPLE[n], at: now, revision: 0 }));
  /** Whatever field of its recipe sets the tax, with a usual one in it. */
  const taxField = Object.entries(toolOf(screenOf('lines')?.taxes)?.fields ?? {}).find(([, field]) => field.type === 'number')?.[0], taxes = taxField ? [{ field: taxField, percent: 21, usual: 21 }] : [];
  const TAX = { name: 'VAT', added: false }, total = `${lines.reduce((sum, line) => sum + Number(line.total), 0)}.0000`;
  const thing = {
    id: 'sample-1', title: title(1), stage: stages[0] ?? null, counts_as: stages[0] ?? null, revision: 0, closed: false, text: long ? named(long) : '', question: '', waiting: false, agreed: null,
    facts: Object.entries(layout.fields).slice(0, 4).map(([name]) => ({ name, label: named(name), value: '…' })),
    marks: points.slice(0, 5).map(({ point, label }, n) => ({ id: `m${n}`, checklist: checklist[0], point, label, mark: marks[n % Math.max(1, marks.length)]?.value ?? '', note: n === 1 ? '…' : '', reading: '', by: PEOPLE[n % 4], at: now, revision: 0 })),
    lines: kinds.length > 0 ? lines : [], pictures: [], offers: [], story: PEOPLE.slice(0, 2).map((who, n) => ({ id: `s${n}`, who, what: '…', at: now - n * 600_000 })), before: { visits: [], lines: [] },
    money: { currency: 'EUR', tax: TAX, taxes, mailbox: '' },
  };
  const message = { id: 'sample-1', title: title(1), revision: 0, closed: false, say: '', phone: '+00 000 000', email: '', text: 'Hello {customer}.\n…\n{shop}', facts: thing.facts, about: null, told: null, offer: true, money: thing.money, values: { customer: PEOPLE[0], shop: layout.name } };
  const offer = { offer: 'sample', version: 1, state: 'sent', title: title(1), customer: PEOPLE[0], lines, total, currency: 'EUR', valid_until: new Date(now + 14 * 86_400_000).toISOString().slice(0, 10),
    over: false, changing: false, extra: false, chosen: [], chosen_total: null, answered_at: null, shown: { pictures: [], note: '…', shop: layout.name, phone: '', tax: TAX }, closed: false, asked: '', papers: Object.entries(papersIn(layout)).map(([of, name]) => ({ of, name, number: '12', total, currency: 'EUR', files: [] })) };
  /** The next days, of which one is full and one is closed. */
  const dayAt = (n) => new Date(now + n * 86_400_000).toISOString().slice(0, 10), times = ['08:30', '10:00', '16:00'];
  const free = { open: true, today: dayAt(0), days_before: 1, days_ahead: 9, note: '…', confirms: false, currency: 'EUR', shop: layout.name, phone: '', days: Array.from({ length: 8 }, (_, n) => ({ day: dayAt(n + 1), away: n + 1, closed: n === 4, why: '', times, full: n === 1 ? times : n === 2 ? ['10:00'] : null, left: n === 1 ? 0 : 5 })),
    rows: [{ id: 'one', name: `${title(1)}: …`, help: '…', price: '89.0000', price_from: false, until: null, asks_first: false, full: null }, { id: 'two', name: `${title(2)}: …`, help: '', price: null, price_from: false, until: null, asks_first: true, full: null }] };
  const form = (screen) => { const names = (screen.groups ?? []).flatMap((group) => group.fields ?? []), { fields, required } = toolOf(screen.runs) ?? made_up(screen.runs), own = (field) => (typeof field === 'string' ? { label: field } : field ?? {}); return { groups: screen.groups, fields: Object.fromEntries(names.map((name) => [name, { ...own(layout.fields[name]), ...own(screen.fields?.[name]) }])), tool: { fields, required } }; };
  const register = (screen) => ({
    who: 'sample', preset: 'service',
    clients: screen.view === 'office' ? [{ id: 'person', name: PEOPLE[2] }] : [],
    items: [{ id: 'visit', client: 'person', subject: 'Service visit', kind: 'job', state: 'Scheduled', when_at: now, assignee: 'sample' }],
  });
  const answer = (screen) => ({ register: () => register(screen), album: () => ({ open: true, people: PEOPLE.map((name, i) => ({ id: String(i), name, notice: i === 1 ? '…' : null })), pictures: [{ id: 'sample', state: 'new', suggestion: '0' }] }), board: () => board(screen), number: () => ({ number: '12', at: '', before: ['11', '10', '9'] }), offer: () => offer, book: () => free, message: () => ({ ...message, stage: stagesIn(screen)[0] ?? null }) }[screen.block] ?? (() => (stagesIn(screen).includes(thing.stage) ? thing : { ...thing, stage: stagesIn(screen)[0], counts_as: stagesIn(screen)[0] })))();
  /** A recipe nobody here has yet still gets its form: every field it is said to have, as text. */
  const made_up = (recipe) => ({ title: recipe, required: [], fields: Object.fromEntries(layout.screens.filter((s) => s.runs === recipe).flatMap((s) => [...(s.groups ?? []).flatMap((group) => group.fields ?? []), ...(s.kinds ?? []).flatMap((kind) => kind.fields ?? [])]).map((name) => [name, { type: 'string' }])) });
  return {
    answers: { ...Object.fromEntries(layout.screens.filter((s) => s.block === 'album').map((s) => [s.lists, { albums: [{ id: 'sample', title: layout.name }] }])), ...Object.fromEntries(Object.values(layout.fields).map((field) => [field?.times ?? field?.choices, free]).filter(([recipe]) => recipe !== undefined)), ...Object.fromEntries(layout.screens.filter((screen) => screen.from).map((screen) => [screen.from, answer(screen)])) },
    forms: Object.fromEntries(layout.screens.filter((screen) => screen.block === 'book').map((screen) => [screen.id, form(screen)])),
    tools: Object.fromEntries([...recipesOf(layout)].map((recipe) => { const { title: name, fields, required } = toolOf(recipe) ?? made_up(recipe); return [recipe, { title: name, fields, required }]; })),
  };
};
