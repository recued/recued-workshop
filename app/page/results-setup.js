/** Workshop Manager receives one tally per group. No customer list or
 * cross-tabulation of individual companies is needed by this screen. */
import { button, h, sheet } from './ui.js';

const groups = { campaign: 'Campaign', industry: 'Industry', location: 'Location', size: 'Team size' };
const goals = { conversation: 'Conversations', trial: 'Trials', conversion: 'Conversions' };
const columns = { accepted: 'Prospects', ...goals };
const main = { kind: 'main' };
const stack = (...kids) => h('div', { class: 'wm-stack' }, kids);
const split = (...kids) => h('div', { class: 'wm-split' }, kids);
const row = (...kids) => h('div', { class: 'row' }, kids);
const help = text => h('p', { class: 'help' }, text);
const field = (label, input) => h('label', { class: 'field' }, h('span', { class: 'label' }, label), input);
const select = choices => h('select', {}, Object.entries(choices).map(([key, name]) => h('option', { value: key }, name)));
const rate = (n, d) => d ? (n / d).toLocaleString(undefined, { style: 'percent', maximumFractionDigits: 1 }) : '—';
const metric = (name, value) => h('div', {}, h('dt', {}, name), h('dd', {}, value));
const sum = (list, key) => list.reduce((total, g) => total + g[key], 0);

// Compare a known group with the remaining known groups on that same
// dimension. A lead for a search, never a prediction or combined profile.
export function nextSearch(data, goal) {
  const ideas = [];
  for (const key of ['industry', 'location', 'size']) {
    const known = data[key].filter(g => !g.missing);
    const count = sum(known, 'accepted'), wins = sum(known, goal);
    const eligible = known.filter(g => g.accepted >= 5 && count - g.accepted >= 5 &&
      g[goal] >= 2 && g[goal] * count > wins * g.accepted);
    const best = eligible.sort((a, b) => b[goal] / b.accepted - a[goal] / a.accepted || b.accepted - a.accepted)[0];
    if (best) ideas.push({ key, label: best.label, hits: best[goal], total: best.accepted,
      otherHits: wins - best[goal], others: count - best.accepted });
  }
  return ideas;
}

function ideas(data, goal) {
  const list = nextSearch(data, goal);
  return h('section', { class: 'wm-stack mr-ideas' }, h('h3', {}, 'Ideas for the next search'),
    list.length ? h('div', { class: 'wm-card-share' }, list.map(item =>
      stack(help(groups[item.key]), h('strong', { dir: 'auto' }, item.label),
        h('p', {}, item.hits + ' of ' + item.total + ' · ' + rate(item.hits, item.total) + ' ' + goals[goal].toLowerCase()),
        help('Other known groups · ' + item.otherHits + ' of ' + item.others + ' · ' + rate(item.otherHits, item.others))))) :
      help('No clear comparison yet. Keep recording outcomes as they happen.'),
    help('Try one characteristic at a time in Recued. Each suggestion needs five prospects on each side, two confirmed outcomes in the suggested group and a higher rate than the other known groups together. Small samples can mislead.'));
}

function spend(row) {
  if (!row.cost) return help('Spend not entered');
  const { currency, amount } = row.cost;
  const format = new Intl.NumberFormat(undefined, { style: 'currency', currency, currencyDisplay: 'code' });
  const money = n => format.format(n);
  return stack(h('strong', {}, 'Spend · ' + money(Number(amount))),
    h('div', { class: 'wm-checks' }, Object.keys(goals).map(key =>
      help('Per ' + key + ' · ' + (row[key] ? money(Number(amount) / row[key]) : '—')))));
}

async function editSpend(item, submit) {
  const change = await sheet('Campaign spend', close => {
    const amount = h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', maxlength: 16,
      value: item.cost?.amount ?? '', placeholder: '480.00' });
    const currency = h('select', { 'aria-label': 'Currency' }, h('option', { value: '' }, 'Choose currency'),
      Intl.supportedValuesOf('currency').map(code => h('option', { value: code }, code)));
    currency.value = item.cost?.currency ?? '';
    const error = h('p', { role: 'alert', class: 'help' });
    const save = () => {
      const value = amount.value.trim().replace(',', '.');
      const digits = currency.value && new Intl.NumberFormat('en', { style: 'currency', currency: currency.value })
        .resolvedOptions().maximumFractionDigits;
      if (!currency.value || !/^\d{1,12}(\.\d{1,3})?$/.test(value) || (value.split('.')[1]?.length ?? 0) > digits) {
        error.textContent = 'Enter a total without thousands separators and choose the currency. Check the number of decimal places.';
        return;
      }
      close({ amount: value, currency: currency.value });
    };
    return stack(h('h3', { class: 'mr-cost', dir: 'auto' }, item.label),
      help('Enter total acquisition spend for all tracked prospects in this campaign. Updating replaces the previous total. Use zero for known free acquisition.'),
      field('Total spend', amount), field('Currency', currency), error,
      row(button('Cancel', () => close()), item.cost && button('Clear spend', () => close({ clear: true })),
        button('Save total', save, main)));
  });
  if (change) submit({ action: 'cost', campaign: item.id, confirmed: true, ...change });
}

function comparison(view, submit, state) {
  const { groups: data } = view.report;
  const group = select(groups), goal = select(goals), detail = stack();
  group.value = state.group ?? 'campaign';
  goal.value = state.goal ?? 'conversion';
  const paint = () => {
    state.group = group.value;
    state.goal = goal.value;
    const key = group.value, by = goal.value;
    const ordered = [...data[key]].sort((a, b) => Number(!!a.missing) - Number(!!b.missing) ||
      b[by] / b.accepted - a[by] / a.accepted || b.accepted - a.accepted || a.label.localeCompare(b.label));
    const page = stack();
    let index = 0;
    const more = button('Show more groups', () => show());
    function show() {
      for (const item of ordered.slice(index, index + 12)) {
        const text = rate(item[by], item.accepted);
        page.append(h('article', { class: 'mr-group', 'aria-label': item.label },
          h('div', { class: 'mr-bar' }, split(h('strong', { dir: 'auto' }, item.label), h('strong', {}, text)),
            h('progress', { value: item[by], max: item.accepted, 'aria-label': goals[by] + ' · ' + item.label })),
          h('dl', {}, Object.entries(columns).map(([k, title]) => metric(title, item[k].toLocaleString()))),
          key === 'campaign' && h('div', { class: 'wm-split mr-spend' }, spend(item),
            !view.example && button(item.cost ? 'Edit spend' : 'Add spend', () => editSpend(item, submit)))));
      }
      index += 12;
      more.hidden = index >= ordered.length;
    }
    show();
    detail.replaceChildren(page, more, key === 'campaign' ?
      help('Spend is an optional total for each campaign. Cost per outcome uses that campaign’s recorded count. A dash means no recorded outcome. Currencies stay separate.') :
      help('Unknown includes missing or uncited information. Costs stay with the campaign.'),
    ideas(data, by));
  };
  group.onchange = goal.onchange = paint;
  paint();
  return stack(split(h('h3', {}, 'Compare audiences'), row(field('Group by', group), field('Compare rates for', goal))),
    help('Each bar shows the selected outcome as a share of that group’s accepted prospects. Groups with the highest rate appear first.'),
    detail);
}

export const practiceResults = report => sheet('Marketing results · Example',
  close => resultsPanel({ report, example: true, practice: true }, () => close()), { wide: true });

export function resultsPanel(view, submit, state = {}) {
  const { enabled, ready, example, report } = view;
  const status = button(view.practice ? 'Finish practice' : 'Back to settings', () => submit({ action: 'status' }));
  const demo = button('See example', () => submit({ action: 'example' }));
  const change = () => {
    if (!confirm(enabled ? 'Turn off reporting? Future handoffs will have no campaign reference. Existing references and spend stay saved.' :
      'Include encrypted campaign and audience details on new handoffs for owner reporting?')) return;
    submit({ action: 'set', enabled: !enabled, confirmed: true });
  };
  const title = h('h2', {}, example ? 'Marketing results · Example' : 'Marketing results');
  if (!report) return stack(split(title, h('strong', {}, enabled ? 'Reporting on' : 'Reporting off')),
    h('section', { class: 'wm-panel wm-app' }, h('h3', {}, 'Which audiences lead to business?'),
      help('Compare accepted prospects with recorded conversations, trials and conversions. Enter campaign spend if you know it.'),
      help('Only the owner can open the report on this computer. It shows group totals. Staff cannot open it or see campaign costs.'),
      help('When enabled, new handoffs include an encrypted reference to the campaign, industry, location and team size. Earlier handoffs stay unattributed. Turning reporting off keeps saved references and costs.'),
      !ready && help('Run Marketing Desk and Customer Desk in this Workshop. In Customer Desk setup, turn on Prospects from Marketing Desk. Then refresh here.'),
      row(ready && enabled && button('View results', () => submit({ action: 'report' }), main),
        demo, (enabled || ready) && button(enabled ? 'Turn off reporting' : 'Turn on reporting', change, enabled ? {} : main))));
  const { totals, unknown, excluded } = report;
  const caption = example ? h('strong', {}, 'Fictional data') : help('Owner only · ' + new Date(view.at).toLocaleString());
  return stack(view.practice ? split(caption, status) : split(title, row(caption, status)),
    help('All active, attributed prospects since reporting began. Each company counts once under its first accepted campaign. Each outcome needs its own evidence.'),
    h('dl', { class: 'wm-totals' }, Object.entries(columns).map(([key, title]) => metric(title, totals[key].toLocaleString()))),
    unknown.accepted > 0 && help('Without attribution · ' + Object.keys(columns).map(key => columns[key] + ' ' + unknown[key]).join(' · ') +
      '. Kept separate from comparisons and costs.'),
    excluded > 0 && help('Skipped ' + excluded + ' activities with invalid history or an inactive or missing contact.'),
    totals.accepted ? comparison(view, submit, state) :
      stack(help('No attributed prospects yet. Refresh Audience explorer in Marketing Desk, hand off a kept company and confirm its discovery in Customer Desk.'), demo),
    help('Counts reflect current evidence, including corrections. A conversion records an outcome and does not create a sale. Results describe this group only.'));
}
