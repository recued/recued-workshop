/** Local owner editor. Presets are worked examples, never defaults inferred
 * from a business address. Publishing grants access only to selected roles. */
import { button, h, sheet } from './ui.js';
import { calculatePrice, digitsFor, pricingProfile } from './pricing.js';
import { lineInputs, newItem, priceBreakdown, priceMode } from './prices.js';

const stack = (...items) => h('div', { class: 'wm-stack' }, items);
const pair = (...items) => h('div', { class: 'price-pair' }, items);
const panel = (...items) => h('section', { class: 'wm-panel wm-stack wm-details' }, items);
const split = (...items) => h('div', { class: 'wm-split' }, items);
const row = (...items) => h('div', { class: 'row' }, items);
const help = text => h('p', { class: 'help' }, text);
const warn = text => h('p', { class: 'banner warning', role: 'alert' }, text);
const title = text => h('h3', {}, text);
const main = { kind: 'main' }, quiet = { kind: 'quiet' };
const field = (label, input) => {
  input.setAttribute('aria-label', label);
  if (input.tagName === 'INPUT' && !input.hasAttribute('type')) input.type = 'text';
  return h('label', { class: 'field' }, h('span', { class: 'label' }, label), input);
};
const money = { inputmode: 'decimal', maxlength: 19, placeholder: 'Optional' };
const indicator = text => h('span', { class: 'chip' }, text);
const named = (verb, name) => ({ 'aria-label': verb + ' · ' + name });
const kindNames = { discount: 'Discount', fee: 'Fee', minimum: 'Minimum charge' };
const key = () => 'p' + crypto.getRandomValues(new Uint32Array(2)).join('-');
const choices = (items, label) => items.map(item => [item, label?.(item) ?? item]);

const newRule = kind => ({ id: key(), name: kindNames[kind], kind,
  type: kind === 'minimum' ? 'amount' : 'percent', value: '0', base: 'current',
  treatment: 'net', withTax: false, previous: [], categories: [] });
const newTax = () => ({ id: key(), name: 'Tax', rate: '0', categories: [], compound: [] });
const newCategory = () => ({ id: key(), name: 'General' });

function example(currency, preset) {
  const included = preset === 'included';
  const profile = { name: included ? 'Member pricing' : preset === 'added' ? 'Service pricing' : '',
    currency, mode: included ? 'included' : 'added', rounding: 'line', increment: '1',
    taxes: preset === 'empty' ? [] : [{ ...newTax(), name: included ? 'VAT' : 'Tax', rate: included ? '20' : '0' }],
    categories: [newCategory()], rules: [], deposit: '0', retention: '0' };
  if (included) profile.rules = [
    { ...newRule('discount'), name: 'Member discount', value: '10', base: 'original' },
    { ...newRule('fee'), name: 'Service charge', value: '10', base: 'discounted' },
  ];
  return profile;
}

function editor(view, submit, back, entry, source) {
  const p = structuredClone(source.profile), access = { roles: [...source.roles], start: source.start || view.today };
  const first = p.services?.[0];
  const items = [first ? newItem(p, first.name, first.price) : newItem(p, 'Sample item', p.mode === 'included' ? '120' : '100')];
  const root = stack(), result = stack(), alert = stack(), total = indicator(''), shortTotal = indicator('');
  const expanded = new Set();
  const preview = () => {
    alert.replaceChildren();
    try {
      const calculated = calculatePrice({ ...p, name: p.name || 'New profile' }, items);
      result.replaceChildren(priceBreakdown(calculated));
      shortTotal.textContent = total.textContent = p.currency + ' ' + calculated.total;
      return calculated;
    } catch (e) {
      result.replaceChildren(warn(e.message));
      shortTotal.textContent = total.textContent = 'Check prices';
    }
  };
  const error = message => {
    alert.replaceChildren(warn(message));
    alert.scrollIntoView({ block: 'nearest' });
  };
  const text = (label, object, prop, props = {}) => field(label, h('input', { maxlength: 60, ...props, value: object[prop] ?? '',
    oninput: event => {
      object[prop] = event.target.value;
      if (prop === 'name' && object.id) {
        for (const ref of root.querySelectorAll('[data-price-ref]')) {
          if (ref.dataset.priceRef === object.id) ref.textContent = object.name;
        }
      }
      preview();
    } }));
  const select = (label, object, prop, options, changed) => field(label, h('select', {
    onchange: event => { object[prop] = event.target.value; changed?.(); render(); },
  }, options.map(([value, name]) => h('option', { value, selected: value === object[prop] }, name))));
  const details = (id, label, ...children) => h('details', { class: 'price-options', open: expanded.has(id),
    ontoggle: e => {
      if (e.target.isConnected) {
        if (e.target.open) expanded.add(id);
        else expanded.delete(id);
      }
    } }, h('summary', {}, label), stack(children));
  const checks = (label, options, selected) => stack(h('strong', {}, label),
    row(options.map(o => h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: selected.includes(o.id),
      onchange: e => {
        if (e.target.checked) selected.push(o.id);
        else selected.splice(selected.indexOf(o.id), 1);
        preview();
      } }), h('span', { data: { priceRef: o.id } }, o.name)))));
  const categories = item => p.categories.length > 1 || item.categories.length ?
    stack(checks('Applies to', p.categories, item.categories), help('Leave all unchecked to include every category.')) : null;
  function reorder(list, i, step) {
    const move = [...list], [item] = move.splice(i, 1);
    move.splice(i + step, 0, item);
    const seen = new Set();
    for (const r of move) {
      if ((r.compound ?? r.previous ?? []).some(id => !seen.has(id))) {
        error('Keep a charge or tax above every rule that uses it.'); return;
      }
      seen.add(r.id);
    }
    list.splice(0, list.length, ...move);
    render();
  }
  function remove(list, item) {
    if ([...p.rules, ...p.taxes].some(r =>
      [r.categories, r.previous, r.compound].some(ids => ids?.includes(item.id)))) {
      error('Another rule uses this entry. Clear that selection first.'); return;
    }
    list.splice(list.indexOf(item), 1);
    if (list === p.categories) for (const line of items) if (line.category === item.id) line.category = list[0].id;
    render();
  }
  const tools = (list, r, i) => row(
    i > 0 && button('Move up', () => reorder(list, i, -1), named('Move up', r.name)),
    i < list.length - 1 && button('Move down', () => reorder(list, i, 1), named('Move down', r.name)),
    button('Remove', () => remove(list, r), { ...quiet, ...named('Remove', r.name) }));
  const add = (list, item) => {
    const initial = item.name;
    for (let n = 2; list.some(r => r.name === item.name); n++) item.name = initial + ' ' + n;
    list.push(item);
    render();
  };
  const taxRow = (t, i) => stack(pair(text('Tax name', t, 'name'), text('Rate (%)', t, 'rate', money)),
    categories(t), i > 0 && checks('Include earlier taxes in this tax base', p.taxes.slice(0, i), t.compound),
    tools(p.taxes, t, i));
  const ruleRow = (r, i) => {
    const fees = p.rules.slice(0, i).filter(item => item.kind !== 'discount');
    const minimum = r.kind === 'minimum', percent = r.type === 'percent';
    return h('div', { class: 'group' }, split(title((i + 1) + '. ' + kindNames[r.kind]), tools(p.rules, r, i)),
      text('Name on breakdown', r, 'name'),
      pair(!minimum && select('Calculate as', r, 'type', [['percent', 'Percentage'], ['amount', 'Fixed amount']], () => {
        if (r.type === 'amount') { delete r.min; delete r.max; }
      }), text(minimum ? 'Minimum total' : percent ? 'Percentage (%)' : 'Amount', r, 'value', money)),
      !minimum && select('Calculate on', r, 'base', [
        ['original', 'Original subtotal'], ['discounted', 'After discounts only'], ['current', 'After all earlier rules'],
        ...(fees.length ? [['charges', 'Selected earlier fees']] : []),
      ], () => { r.previous = []; }),
      r.base === 'charges' && checks('Choose earlier fees', fees, r.previous),
      !minimum && h('label', { class: 'row' }, h('input', { type: 'checkbox', checked: r.withTax,
        onchange: e => { r.withTax = e.target.checked; preview(); } }), 'Include tax in the calculation base'),
      select('Tax treatment of this ' + kindNames[r.kind].toLowerCase(), r, 'treatment', [
        ['net', 'Before tax · adjust the taxable amount'], ['gross', 'Includes the applicable tax'],
        ...(!minimum ? [['outside', 'Leave the tax unchanged']] : []),
      ]),
      categories(r),
      details(r.id, 'Conditions and limits', help('Apply once to the selected subtotal. Leave unused limits blank.'),
        pair(text('From (inclusive)', r, 'from', money), text('Below (exclusive)', r, 'below', money)),
        percent && pair(text('Minimum amount', r, 'min', money), text('Maximum amount', r, 'max', money))));
  };
  async function save(publish) {
    let profile;
    try { profile = pricingProfile(p); } catch (e) { error(e.message); return; }
    const sample = preview();
    if (publish) {
      if (!sample) { error('Check the example before publishing.'); return; }
      if (!access.roles.length) { error('Choose at least one staff role.'); return; }
      if (!access.start || access.start < view.today) { error('Choose today or a future date.'); return; }
      const roles = view.apps.flatMap(app => app.roles.filter(r => access.roles.includes(r.id)).map(r => app.name + ' · ' + r.name));
      const upcoming = entry?.pending.map(n => entry.versions[n - 1]).find(v => v.start > access.start);
      const agreed = await sheet('Publish pricing rules?', close => stack(title(profile.name),
        help('Available from ' + access.start + ' in ' + view.zone + ' to the following roles'),
        profile.services && help('These roles will also see all ' + profile.services.length + ' service names, prices and durations.'),
        roles.map(name => h('p', {}, name)), help('Only new calculations use these rules. Previous amounts stay unchanged.'),
        upcoming && warn('Another version is scheduled for ' + upcoming.start + '. Its prices and staff access will take over then.'),
        help('Check your rates and rounding before publishing. Sample items will be discarded.'),
        h('strong', {}, 'Sample total · ' + sample.currency + ' ' + sample.total),
        row(button('Cancel', () => close(false)), button('Publish profile', () => close(true), main))));
      if (!agreed) return;
    }
    await submit({ action: publish ? 'publish' : 'draft', id: entry?.id, profile, ...access, confirmed: publish },
      profile.name + (publish ? ' published.' : ' draft saved.'));
  }
  function render() {
    const grants = view.apps.map(app => checks(app.name, app.roles, access.roles));
    const basics = panel(title('Prices'), text('Profile name', p, 'name'),
      help('Use 12.50 or 12,50 for amounts. Leave out thousands separators.'),
      pair(select('Currency', p, 'currency', choices(Intl.supportedValuesOf('currency'))),
        select('How prices are entered', p, 'mode', choices(['added', 'included'], priceMode))),
      p.services && stack(title('Service menu'), help('These suggestions fill a line in the first category. Check the category and amount before using it.'),
        p.services.map(s => stack(text('Service name', s, 'name'), pair(text('CAD price', s, 'price', money), text('Minutes', s, 'minutes')),
          button('Remove service', () => {
            p.services.splice(p.services.indexOf(s), 1);
            if (!p.services.length) delete p.services;
            render();
          }, quiet))),
        p.services.length < 12 && button('Add service', () => { p.services.push({ name: '', price: '', minutes: '60' }); render(); })),
      details('categories', 'Item categories · ' + p.categories.length,
        help('Use categories when only some items qualify for a discount or tax.'),
        p.categories.map(c => row(text('Category name', c, 'name'),
          p.categories.length > 1 && button('Remove', () => remove(p.categories, c), named('Remove', c.name)))),
        row(button('Add category', () => add(p.categories, newCategory())))));
    const taxes = panel(split(title('Taxes'), button('Add tax', () => add(p.taxes, newTax()))),
      p.taxes.length ? p.taxes.map(taxRow) : help('No taxes. Add one if needed.'));
    const rules = panel(title('Discounts and fees'), help('Rules run from top to bottom. Taxes follow the selected items.'),
      p.rules.map(ruleRow), row(Object.keys(kindNames).map(kind =>
        button('Add ' + kindNames[kind].toLowerCase(), () => add(p.rules, newRule(kind))))));
    const rounding = panel(details('round', 'Rounding and payments',
      select('Round tax', p, 'rounding', [['line', 'Per item and tax'], ['group', 'Per tax across items'], ['document', 'Once on the whole bill']]),
      select('Round final total to nearest', p, 'increment', choices(['1', '5', '10', '25', '50', '100'],
        unit => (Number(unit) / 10 ** digitsFor(p.currency)).toFixed(digitsFor(p.currency)) + ' ' + p.currency)),
      pair(text('Deposit (%)', p, 'deposit', money), text('Retention (%)', p, 'retention', money)),
      help('These split the total into payments. The tax stays the same.')));
    const actions = () => row(button('Save draft', () => save(false)), button('Review and publish', () => save(true), main));
    const staff = panel(title('Who can use these prices?'), help('Choose roles separately for each app. Other teams and customers have no access.'),
      grants, field('Effective date', h('input', { type: 'date', min: view.today, value: access.start,
        onchange: e => { access.start = e.target.value; } })), help('Start of the day in ' + view.zone + '.'), actions());
    const sample = h('aside', { class: 'wm-stack price-preview', 'aria-label': 'Live preview' },
      panel(split(title('Try an example'), total), help('Use sample items. Change any rule to see the new total.'),
        lineInputs(p, items, render, preview), result,
        h('div', { class: 'price-jump' }, button('Back to rules', () => basics.scrollIntoView()))));
    root.replaceChildren(split(h('h2', {}, entry ? 'Edit pricing profile' : 'New pricing profile'),
      row(button('Cancel', back), actions())), alert,
      h('div', { class: 'row price-jump' }, shortTotal, button('See example', () => sample.scrollIntoView())),
      h('div', { class: 'price-editor' }, stack(basics, taxes, rules, rounding, staff), sample));
    preview();
  }
  render();
  return root;
}

export function pricingPanel(view, submit) {
  const content = stack(), roles = view.apps.flatMap(a => a.roles.map(r => r.id));
  function open(entry, version, duplicate = false) {
    const source = { ...version, roles: duplicate ? [] : version.roles.filter(id => roles.includes(id)),
      start: duplicate || version.start < view.today ? view.today : version.start };
    if (duplicate) source.profile = { ...version.profile, name: version.profile.name.slice(0, 53) + ' copy' };
    content.replaceChildren(editor(view, submit, show, duplicate ? null : entry, source));
    content.closest('main')?.scrollTo(0, 0);
  }
  const add = preset => open(null, { roles: [], profile: example(view.currency, preset), start: view.today });
  async function confirm(entry, action) {
    const withdraw = action === 'withdraw', label = withdraw ? 'Withdraw profile' : 'Discard draft';
    const approved = await sheet(label + '?', close => stack(
      h('p', {}, withdraw ? 'Stop new calculations in all apps now. Scheduled versions also stop. Prior amounts and history stay in place.' :
        'Remove the saved draft. Published versions stay in place.'),
      row(button('Cancel', () => close(false)), button(label, () => close(true), main))));
    if (approved) await submit({ action, id: entry.id, confirmed: true }, withdraw ? 'Profile withdrawn.' : 'Draft discarded.');
  }
  function card(entry) {
    const { versions, active, draft, withdrawn } = entry;
    const current = versions[active - 1], saved = draft || current || versions.at(-1);
    const live = versions.length > withdrawn;
    const access = v => view.apps.flatMap(a => a.roles.filter(r => v.roles.includes(r.id)).map(r => a.name + ' · ' + r.name))
      .join(', ') || 'No available staff roles.';
    return panel(split(title(saved.profile.name), row(draft && indicator('Draft'), current && indicator('Live · v' + active),
      !live && versions.length > 0 && indicator('Withdrawn'))),
    current && help([current.profile.name, current.profile.currency, priceMode(current.profile.mode), 'From ' + current.start].join(' · ')),
    current && help(access(current)),
    entry.pending.map(n => {
      const v = versions[n - 1];
      return stack(help('Scheduled · v' + n + ' · ' + v.profile.name + ' · ' + v.start + ' · ' + v.zone), help(access(v)));
    }),
    row(button(draft ? 'Continue draft' : 'Edit profile', () => open(entry, saved)),
      button('Duplicate', () => open(entry, saved, true), quiet),
      draft && button('Discard draft', () => confirm(entry, 'discard'), quiet),
      live && button('Withdraw', () => confirm(entry, 'withdraw'), quiet)),
    versions.length > 0 && h('details', { class: 'price-options' }, h('summary', {}, 'Version history'),
      stack(help('Reuse an earlier version, then review its settings and staff roles before publishing.'),
        versions.map((v, i) => split(stack(h('strong', {}, 'v' + (i + 1) + ' · ' + v.profile.name),
          help(v.start + ' · ' + v.zone + ' · ' + v.profile.currency), help(access(v))), button('Use version ' + (i + 1),
          () => open(entry, { ...v, roles: [], start: view.today })))).reverse())));
  }
  function show() {
    content.replaceChildren(split(h('h2', {}, 'Pricing rules'), button('New profile', () => add('empty'), main)),
      help('Set prices once and share them with selected staff. Publishing leaves existing work and accounting settings unchanged.'),
      view.startingMenu && panel(title('Your setup menu'), help('Review these CAD services and rules in a new profile. Choose who can use them before publishing.'),
        view.startingMenu.services.map(s => help(s.name + ' · ' + s.minutes + ' min · CAD ' + s.price)),
        row(button('Review my service menu', () => open(null, { roles: [], profile: pricingProfile(view.startingMenu), start: view.today })))),
      h('div', { class: 'wm-apps' }, view.profiles.map(card)),
      panel(title('Start with an example'), help('Replace the sample rates with your own. Check the result before publishing.'),
        h('div', { class: 'wm-apps' },
          stack(title('Tax included'), help('Try a 10% member discount and a 10% service charge on an item with 20% tax already included.'),
            row(button('Try tax included', () => add('included')))),
          stack(title('Tax added'), help('Enter prices before tax. Choose the rate and add categories if some items have a different rate.'),
            row(button('Try tax added', () => add('added')))))));
    content.closest('main')?.scrollTo(0, 0);
  }
  show();
  return content;
}
