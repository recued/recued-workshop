/** A recipe's own fields as a form. What each one is comes from the recipe; what it is called and how it is typed, from the
 *  layout. The app fills some by itself: which thing, the version on the screen, and an id for this tap. */
import { costOf, typedNumber } from './format.js';
import { stagesOf } from './screens.js';
import { makeTimes } from './times.js';
import { fullAt, h } from './ui.js';

export const BY_APP = new Set(['id', 'seen', 'lines_seen', 'tap', 'line', 'check', 'link', 'offer', 'secret', 'url', 'picture', 'pictures', 'chosen', 'clear']);
export const newTap = () => { const bytes = crypto.getRandomValues(new Uint8Array(12)); return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join(''); };

const pretty = (name) => { const text = name.replaceAll('_', ' '); return text[0].toUpperCase() + text.slice(1); };
export const labelOf = (layout, name, field) => {
  const own = layout.fields?.[name], text = typeof own === 'string' ? own : own?.label;
  return text ?? (field?.description && field.description.length <= 32 && !field.description.endsWith('.') ? field.description : pretty(name));
};
/** What stands below a field: what the layout says of it, or else what the recipe does. Recued sends the recipe's help, or the field's own name when it has none, so only a sentence is
 *  shown, and only a short one. Of a field that is picked from a list it is about ids, for whoever calls the recipe without a page. */
export const helpOf = (own, field) => own.help ?? (!own.choices && !own.times && /[.!?…]$/.test(field.description ?? '') && field.description.length < 140 ? field.description : undefined);
const canShow = (field) => field !== undefined && ['string', 'number', 'integer', 'boolean'].includes(field.type);
export const namesOf = (tool) => Object.keys(tool.fields).filter((name) => !BY_APP.has(name) && canShow(tool.fields[name]));

/** The rows of a recipe as cards, for a customer who sees them for the first time: what each is, what is in it and what it costs. The last one is for
 *  whatever is not among them. */
const makeCards = ({ say, fmt, id, first, onchange }) => {
  // Nothing is chosen for them, not even that it is something else.
  let wanted = first || undefined; const el = h('div', { class: 'offers', id, role: 'radiogroup', tabindex: -1 });
  const card = (row, costs, says_open) => h('label', { class: 'choice' }, h('input', { type: 'radio', name: id, value: row.id, checked: row.id === wanted, onchange: () => { wanted = row.id; onchange(); } }),
    h('span', { class: 'choice-what' }, h('strong', {}, row.name), row.help && h('span', { class: 'help' }, row.help), says_open && !costs && h('span', { class: 'help' }, say('price_open')), row.asks_first === true && h('span', { class: 'help' }, say('book_confirms_this'))),
    costs && h('span', { class: 'choice-price' }, costs));
  return { el, value: () => wanted ?? '', set: (value) => { wanted = value || undefined; for (const input of el.querySelectorAll('input')) input.checked = input.value === wanted; }, focus: () => (el.querySelector('input') ?? el).focus(),
    // What is not offered any more is not chosen either.
    show: (given) => { const rows = given?.rows ?? [], costs = rows.map((row) => costOf({ say, fmt }, row, given.currency, given.plus)); if (given && !rows.some((row) => row.id === wanted)) wanted = wanted === '' ? '' : undefined; el.replaceChildren(...rows.map((row, i) => card(row, costs[i], costs.some(Boolean))), ...(rows.length > 0 ? [card({ id: '', name: say('book_other') })] : [])); el.closest('.field')?.toggleAttribute('hidden', rows.length === 0); } };
};

/** `el` to put on the page, and `read` for what was typed: its values, or a word about what is missing. `look` reads a recipe that a field's choices
 *  or its free times come from, and `onread` is called when they are on the page. `values` is what the form starts with, and `called` the names of
 *  what was chosen before, where `values` has its id. */
export const makeFields = ({ say, fmt, layout, screen, tool, look, cards = false, names = namesOf(tool), values = {}, called = {}, onchange = () => {}, onread = () => {} }) => {
  /** Choices and times of one form come out of one reading, so they belong to the same moment. */
  const readings = new Map(), lookAt = (recipe) => { if (!readings.has(recipe)) readings.set(recipe, look(recipe)); return readings.get(recipe); };
  const ownOf = (name) => (layout.fields?.[name] !== null && typeof layout.fields?.[name] === 'object' ? layout.fields[name] : {});
  const parts = names.filter((name) => canShow(tool.fields[name])).map((name) => {
    const guidance = screen?.block === 'form' && screen.guidance;
    const field = tool.fields[name], own = ownOf(name), label = guidance?.labels?.[name] ?? labelOf(layout, name, field), id = `field-${name}`, first = values[name] ?? field.default ?? '';
    const changed = () => { input.removeAttribute('aria-invalid'); follow(); onchange(name); }, full = fullAt(say, own.most), typing = (event) => { changed(); full(event); };
    const options = name === 'stage' ? stagesOf(layout, screen).filter((stage) => stage.by_hand !== false).map((stage) => [stage.id, stage.name]) : field.enum?.map((value) => [value, own.options?.[value] ?? String(value)]);
    let input, read, typed = () => input.value, set = (value) => { input.value = value; }, focus = () => input.focus(), show, group = false;
    if (own.times && look) {
      const times = makeTimes({ say, fmt, id, onchange: changed, again: () => { readings.delete(own.times); void fill(); } }); let wanted = String(first), there = false;
      input = times.el; group = true; focus = times.focus; read = typed = () => (there ? times.value() : wanted); set = (value) => { wanted = String(value ?? ''); times.set(wanted); };
      show = (given) => { times.show(given); if (!there && wanted !== '') times.set(wanted); there = given !== null; }; set.put = times.put;
    } else if (own.choices && look && cards) {
      const all = makeCards({ say, fmt, id, first: String(first), onchange: changed }); input = all.el; group = true; focus = all.focus; read = typed = all.value; set = all.set; show = all.show;
    } else if (own.choices && look) {
      // The list comes from a recipe: rows with an id and a name. What it was before stays chosen, and in the list, also when it is not offered any more or the
      // list is not there: only the person changes it. Where one is needed, the only one there is needs no choosing.
      const was = String(first); let wanted = was, rows = [];
      const choose = () => { input.value = wanted === '' && rows.length === 1 && tool.required.includes(name) ? rows[0].id : wanted; if (input.selectedIndex < 0) input.value = ''; };
      input = h('select', { id, onchange: () => { wanted = input.value; changed(); } }, h('option', { value: '' }, say('choose'))); read = () => input.value; typed = () => wanted; set = (value) => { wanted = value; choose(); };
      show = (given) => { rows = given?.rows ?? []; input.replaceChildren(input.firstChild, ...[...(was === '' || rows.some((row) => row.id === was) ? [] : [{ id: was, name: called[name] }]), ...rows].map((row) => h('option', { value: row.id }, row.name ?? row.id))); choose(); }; show(null);
    } else if (options) {
      input = h('select', { id, onchange: changed }, options.map(([value, text]) => h('option', { value, selected: String(first) === String(value) }, text)));
      read = () => input.value;
    } else if (field.type === 'boolean') {
      input = h('input', { type: 'checkbox', id, checked: first === true, onchange: changed }); read = typed = () => input.checked; set = (value) => { input.checked = value === true; };
    } else if (field.type === 'string' && own.long) {
      input = h('textarea', { id, rows: 3, maxlength: own.most, oninput: typing }); input.value = String(first); read = () => input.value.trim();
    } else {
      const number = field.type !== 'string', date = field.format === 'date';
      input = h('input', { id, type: date ? 'date' : 'text', maxlength: own.most, inputmode: number ? 'decimal' : own.keyboard === 'tel' ? 'tel' : own.keyboard === 'email' ? 'email' : undefined, autocapitalize: own.capitals ? 'characters' : own.keyboard === 'email' ? 'none' : undefined, autocomplete: 'off', spellcheck: own.capitals || own.keyboard ? 'false' : undefined, oninput: typing });
      input.value = number && first !== '' && first !== null ? (own.money ? fmt.amount : fmt.plain)(first) : String(first ?? '');
      read = number ? () => typedNumber(input.value, fmt.decimal) : () => input.value.trim();
    }
    const help = helpOf(own, field), under = !group && own.help !== null && help && h('p', { class: 'help' }, help);
    const el = field.type === 'boolean' ? h('label', { class: 'field check', for: id }, input, h('span', {}, label)) : group ? h('div', { class: 'field', role: 'group', 'aria-label': label }, h('span', { class: 'label' }, label), input) : h('div', { class: 'field' }, h('label', { for: id }, label), input, under);
    const extra = guidance?.required?.includes(name);
    if (extra) { input.setAttribute('aria-required', 'true'); el.append(h('small', { class: 'help' }, 'Required')); }
    return { name, label, own, el, input, read, typed, set, show, focus, first, start: typed(), required: tool.required.includes(name) || own.times !== undefined || extra };
  });
  const partOf = (name) => parts.find((part) => part.name === name), recipeOf = (part) => part.own.times ?? part.own.choices;
  /** Free times go by what the time is for, and by whether a full one is meant. */
  const follow = () => { for (const part of parts) if (part.set.put) { const of = part.own.of && (partOf(part.own.of)?.typed() ?? values[part.own.of]), given = part.given; part.set.put({ service: given?.rows?.find((row) => row.id === of), over: Boolean(part.own.over && partOf(part.own.over)?.typed()) }); } };
  /** When nothing newer can be read, a list to choose from stays on the page, and with `keep` the free times too. Otherwise they go: somebody has just been told
   *  that one of them is gone. What is the same as before is not drawn again, because a person may be on it. */
  const fill = async (keep = false) => {
    await Promise.all(parts.filter((one) => one.show).map(async (part) => {
      const recipe = recipeOf(part), reading = lookAt(recipe), given = await reading;
      // It was read once more meanwhile, so this is older than what is on the page, or than what comes next.
      if (readings.get(recipe) !== reading) return;
      if (given === null ? part.given && (keep || !part.own.times) : JSON.stringify(given) === JSON.stringify(part.given)) return;
      part.given = given; part.show(given); follow();
    }));
    onread();
  };
  void fill();
  return {
    el: (only) => parts.filter((part) => only === undefined || only.includes(part.name)).map((part) => part.el),
    names: parts.map((part) => part.name),
    typed: () => Object.fromEntries(parts.map((part) => [part.name, part.typed()])),
    /** What a recipe gave this form last, such as the free times. */
    given: (name) => partOf(name)?.given,
    /** Reads choices and times once more, after somebody else took one, or because the page was left open for a while. */
    again: ({ keep = false } = {}) => { readings.clear(); return fill(keep); },
    /** Only what the person changed, to put on top of what someone else did meanwhile. */
    changed: () => Object.fromEntries(parts.filter((part) => part.typed() !== part.start).map((part) => [part.name, part.typed()])),
    put: (typed) => { for (const part of parts) if (Object.hasOwn(typed, part.name)) part.set(typed[part.name]); follow(); },
    /** Only what was filled in is sent. A field that had something and was emptied is named in `clear`, for a recipe that
     *  takes it; to any other, empty means "as it was". Of a group that `needs_one`, one field has to have something. */
    read: (groups = []) => {
      const args = {}, clear = [], needing = groups.filter((group) => group.needs_one).map((group) => parts.filter((part) => group.fields.includes(part.name) && !part.el.hidden));
      const wrong = (part, problem) => { part.focus(); part.input.setAttribute('aria-invalid', 'true'); return { problem }; };
      // From top to bottom, as the person goes through it.
      for (const part of parts) {
        const value = part.read();
        const problem = value === undefined ? say('not_a_number', { what: part.label }) : part.required && (value === '' || value === null) ? say('missing', { what: part.label }) : null;
        if (problem) return wrong(part, problem);
        part.input.removeAttribute('aria-invalid');
        if (value !== '' && value !== null) args[part.name] = value; else if (part.first !== '') clear.push(part.name);
        const group = needing.find((some) => some.at(-1) === part);
        if (group?.every((one) => args[one.name] === undefined)) return wrong(group[0], say(group.length === 1 ? 'missing' : 'missing_one', { what: group.map((one) => one.label).join(', ') }));
      }
      if (clear.length > 0 && tool.fields.clear) args.clear = clear;
      return { args };
    },
  };
};
