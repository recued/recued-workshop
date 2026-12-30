/** A filter selects groups. The person always sees every member of each
 * matching group, including the ones that did not match the filter. */
import { button, h, sheet } from '../ui.js';
import { audience, rehearsal } from './audience.js';

const sources = { hn: 'Hacker News', dev: 'DEV', forum: 'Discourse', github: 'GitHub issues',
  podcasts: 'Apple Podcasts', feed: 'Publication feed' };
const reasons = { answered: 'Already answered', audience: 'Wrong audience', commercial: 'Too commercial',
  nothing: 'Nothing useful to add', expertise: 'Outside our expertise' };
const sourceName = source => Object.hasOwn(sources, source) ? sources[source] : source;
const row = (...items) => h('div', { class: 'row' }, items);
const help = text => h('p', { class: 'help' }, text);
const primary = { kind: 'main' };
const option = (value, title) => h('option', { value }, title);
const label = (name, input) => h('label', { class: 'field' }, h('span', { class: 'label' }, name), input);
const count = n => n + (n === 1 ? ' find' : ' finds');
const when = date => date == null ? 'Date unknown' :
  new Date(date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

export function filteredGroups(groups, words, source) {
  const term = words.trim().toLocaleLowerCase();
  return groups.filter(group => group.some(f => (!source || source === f.source) &&
    [f.title, f.excerpt, sourceName(f.source)].some(v => v.toLocaleLowerCase().includes(term))));
}

function comparison(group, editable, act, sample) {
  const panel = h('section', { class: 'sr-review', 'aria-label': 'Compare finds' });
  const controls = h('div', { class: 'sr-action' });
  let lead = group[0];
  const choose = f => { lead = f; actions(); };
  const cards = group.map(f => {
    const link = f.url && !sample ? new URL(f.url) : null;
    return h('article', { class: 'sr-find' },
      row(h('strong', { class: 'sr-source' }, sourceName(f.source)), h('span', { class: 'help' }, when(f.published))),
      h('h3', { dir: 'auto' }, f.title), f.excerpt && h('p', { dir: 'auto' }, f.excerpt),
      link ? h('a', { href: link.href, target: '_blank', rel: 'noopener noreferrer nofollow', referrerpolicy: 'no-referrer' },
        'Open original · ' + link.hostname + ' ↗') : help(sample ? 'Sample question' : 'Original unavailable'),
      editable && group.length > 1 && h('label', { class: 'sr-lead' },
        h('input', { type: 'radio', name: 'review-lead', checked: f === lead, onchange: () => choose(f),
          'aria-label': 'Choose lead · ' + f.title }), 'Use as lead'));
  });
  const keep = () => controls.replaceChildren(
    h('strong', {}, group.length === 1 ? 'Keep this find?' : 'Keep all ' + count(group.length) + '?'),
    h('p', {}, 'Lead · ', h('bdi', {}, lead.title)),
    help('This uses weekly capacity in the campaign. Nothing will be posted or sent.'),
    row(button('Cancel', actions), button('Confirm keep', () => act(lead, 'keep'), primary)));
  const pass = () => {
    const reason = h('select', { 'aria-label': 'Reason' }, option('', 'Choose a reason'),
      Object.entries(reasons).map(([key, name]) => option(key, name)));
    const submit = button('Confirm pass', () => act(lead, reason.value), { ...primary, disabled: true });
    reason.onchange = () => { submit.disabled = !reason.value; };
    controls.replaceChildren(h('strong', {}, 'Pass on this find only?'), h('p', { dir: 'auto' }, lead.title),
      label('Reason', reason), row(button('Cancel', actions), submit));
    reason.focus();
  };
  function actions() {
    controls.replaceChildren(group.length > 1 && h('p', {}, 'Lead · ', h('bdi', {}, lead.title)) || '',
      row(button(group.length === 1 ? 'Keep find' : 'Keep all ' + count(group.length), keep, primary),
        button('Pass on this find', pass)));
  }
  panel.append(h('div', { class: 'sr-compare' }, cards));
  if (editable) {
    actions();
    panel.append(controls);
  }
  return panel;
}

function reviewPage(send, { sample = false, connection, requirement } = {}) {
  const el = h('div', { class: 'sr' });
  const live = h('div', { role: 'status', 'aria-live': 'polite' });
  const list = h('div', { class: 'sr-body' });
  const selector = h('select', { 'aria-label': 'Shared campaign', onchange: () => {
    resetFilters();
    void open(selector.value);
  } });
  const reload = button('Refresh', () => void start(selected), { kind: 'quiet' });
  const search = h('input', { type: 'search', placeholder: 'Search titles and excerpts', 'aria-label': 'Search groups' });
  const source = h('select', { 'aria-label': 'Source' });
  const results = h('div');
  const filters = h('div', { class: 'sr-filters' }, label('Search groups', search), label('Source', source),
    button('Clear filters', () => { resetFilters(); show(); }, { kind: 'quiet' }));
  const header = h('div', { class: 'sr-head' }, h('div', {},
    h('h2', {}, 'Morning review'), help(sample ? 'Practice only · No real records or links' : 'Shared public questions · Nothing is posted or sent')),
    label('Shared campaign', selector), reload);
  el.append(header, live, list);
  let turn = 0, selected = '', review, index = 0, expiry;
  const resetFilters = () => { search.value = ''; source.value = ''; index = 0; };
  const clear = () => {
    clearTimeout(expiry);
    turn++;
    review = undefined;
    list.replaceChildren();
    results.replaceChildren();
    live.replaceChildren();
  };
  const forget = () => {
    clear();
    selector.replaceChildren();
    selector.disabled = true;
    source.replaceChildren();
    resetFilters();
  };
  function notice(message, warning = false) {
    live.replaceChildren(...(message ? [h('p', { class: warning ? 'banner warning' : 'banner info' }, message)] : []));
  }
  function expire() {
    if (!sample) expiry = setTimeout(() => {
      forget();
      notice('Refresh to check your access and see the latest questions.');
    }, 5 * 60_000);
  }
  function unavailable(message) {
    forget();
    selected = '';
    reload.disabled = false;
    notice(message, true);
    list.append(h('div', { class: 'sr-empty' }, h('h3', {}, 'Connect a review'),
      h('p', {}, connection || 'Ask the owner to check sharing and permissions in Recued.'),
      requirement && help(requirement),
      button('Check again', () => void start(), primary)));
  }
  function pending(campaign, after) {
    forget();
    reload.disabled = true;
    notice('Waiting for approval in Recued. No decision has been confirmed.');
    const check = button('Check approval', async () => {
      check.disabled = true;
      const at = ++turn;
      const answer = await send({ action: 'status' });
      if (turn !== at) return;
      if (answer.asked) return pending(campaign, after);
      if (answer.refresh) return start(campaign);
      return resultOf(answer, campaign, after);
    }, primary);
    list.append(row(check));
  }
  function resultOf(answer, campaign, after) {
    if (answer.asked) return pending(campaign, after);
    if (answer.ok && answer.accepted) return start(campaign,
      after?.message || 'Decision confirmed. Review the current groups.', after);
    const message = answer.why === 'no' ? 'Approval declined. No choice was made.' :
      answer.why === 'changed' ? 'The review changed or this choice was refused. Check the current group and choose again.' :
        'The result is unconfirmed. Check the current review and any approvals in Recued before deciding again.';
    return start(campaign, message, { warning: true, focus: after?.original });
  }
  async function decide(f, decision) {
    if (!review || review.access !== 'decide') return;
    const { campaign, revision } = review;
    const groups = filteredGroups(review.groups, search.value, source.value);
    const group = groups[index];
    if (!group?.includes(f)) return;
    const next = groups[index + 1] ?? groups[index - 1];
    const kept = decision === 'keep';
    const after = { original: f.id, focus: (!kept && group.find(item => item !== f)?.id) || next?.[0].id,
      message: kept ? (group.length === 1 ? 'Find kept.' : 'Group kept · ' + count(group.length) + '.') :
        'Passed on one find · ' + reasons[decision] + '.' };
    clear();
    selector.disabled = reload.disabled = true;
    notice('Checking your decision…');
    const at = turn;
    const answer = await send({ action: 'decide', campaign, revision, id: f.id, decision });
    if (at === turn) return resultOf(answer, campaign, after);
  }
  function show(focus) {
    const groups = filteredGroups(review.groups, search.value, source.value);
    const found = groups.findIndex(g => g.some(f => f.id === focus));
    index = found !== -1 ? found : Math.min(index, Math.max(0, groups.length - 1));
    if (!groups.length) {
      results.replaceChildren(h('div', { class: 'sr-empty' }, h('h3', {}, review.groups.length ?
        'No matching groups' : 'You’re caught up'), help(review.groups.length ?
        'Try another source or clear the filters to see all shared questions.' : 'Refresh after the next search in Recued.')));
      return;
    }
    const group = groups[index];
    const move = i => {
      index = i;
      show();
      results.querySelector('h3')?.scrollIntoView({ block: 'nearest' });
    };
    const matches = groups.map((g, i) => button('', () => move(i), { class: 'sr-pick',
      'aria-current': i === index ? 'true' : undefined,
      'aria-label': 'Group ' + (i + 1) + ' · ' + g[0].title }));
    matches.forEach((b, i) => {
      const g = groups[i];
      b.replaceChildren(h('strong', { dir: 'auto' }, g[0].title),
        help(count(g.length) + ' · ' + [...new Set(g.map(f => sourceName(f.source)))].join(', ')));
    });
    const picker = h('select', { 'aria-label': 'Go to group', onchange: e => move(Number(e.target.value)) },
      groups.map((g, i) => option(i, (i + 1) + ' · ' + g[0].title)));
    picker.value = String(index);
    const controls = row(button('Previous', () => move(index - 1), { disabled: !index, kind: 'quiet' }),
      button('Next group', () => move(index + 1), { disabled: index === groups.length - 1 }));
    const status = h('div', { class: 'sr-progress' },
      h('strong', {}, 'Group ' + (index + 1) + ' of ' + groups.length), controls);
    results.replaceChildren(h('div', { class: 'sr-mobile' }, picker),
      h('div', { class: 'sr-split' }, h('nav', { 'aria-label': 'Matching groups' }, matches),
        h('div', { class: 'sr-body' }, status,
          help(group.length === 1 ? 'One find in this group.' : review.access === 'decide' ?
            'Choose a lead below. Keep takes all ' + count(group.length) + ', even with filters on. Pass affects only the lead.' :
            'All ' + count(group.length) + ' are shown together, even with filters on.'),
          comparison(group, review.access === 'decide', decide, sample))));
  }
  source.onchange = search.oninput = () => { index = 0; show(); };
  async function open(campaign, message, after) {
    const previousSource = source.value;
    clear();
    selected = campaign;
    if (!campaign) { notice('Choose a shared campaign to begin.'); expire(); return; }
    const at = turn;
    notice('Loading public questions…');
    const answer = await send({ action: 'review', campaign });
    if (at !== turn) return;
    if (answer.asked) return pending(campaign);
    if (!answer.ok || answer.campaign !== campaign) return unavailable('This review is unavailable. Refresh to check your access.');
    review = answer;
    selector.querySelectorAll('option').forEach(o => { if (o.value === campaign) o.textContent = review.name; });
    const all = [...new Set(review.groups.flat().map(f => f.source))];
    source.replaceChildren(option('', 'All sources'), ...all.map(key => option(key, sourceName(key))));
    if (all.includes(previousSource)) source.value = previousSource;
    notice(message, after?.warning);
    const readOnly = review.access !== 'decide';
    list.append(row(h('strong', { class: 'sr-source' }, readOnly ? 'Read only' : 'Review and decide'),
      help(review.groups.length + (review.groups.length === 1 ? ' shared group' : ' shared groups') + ' · ' + count(review.groups.flat().length))),
      ...(review.groups.length ? [filters] : []), results);
    if (after) {
      // Passing on the matching find or splitting a group can leave its
      // remaining questions outside the filter, even with other matches.
      const matches = filteredGroups(review.groups, search.value, source.value);
      const includesFocus = groups => groups.some(group => group.some(f => f.id === after.focus));
      if (!matches.length || (after.focus && includesFocus(review.groups) && !includesFocus(matches))) resetFilters();
    }
    show(after?.focus);
    expire();
  }
  async function start(campaign = '', message, after) {
    clear();
    selector.replaceChildren();
    selector.disabled = reload.disabled = true;
    const at = turn;
    notice('Checking shared campaigns…');
    const response = await send({ action: 'list' });
    if (turn !== at) return;
    if (response.asked) return pending(campaign, after);
    if (!response.ok) return unavailable('Could not check shared campaigns. Reconnect to Recued or ask the owner to check access.');
    const { campaigns } = response;
    if (!campaigns.length) return unavailable('No active campaigns are shared with you.');
    let current = campaigns.find(c => c.id === campaign);
    if (!campaign) current = campaigns.length === 1 || sample ? campaigns[0] : undefined;
    selector.replaceChildren(option('', 'Choose a campaign'), ...campaigns.map(c => option(c.id, c.name)));
    selector.value = current?.id ?? '';
    selector.disabled = reload.disabled = false;
    if (campaign && !current) { selected = ''; resetFilters(); expire(); notice('The previous campaign is no longer shared. Choose another.', true); return; }
    return open(selector.value, message, after);
  }
  const hide = () => { forget(); reload.disabled = false; };
  const resume = () => { if (document.hidden) hide(); else void start(selected); };
  const online = () => { if (!document.hidden) void start(selected); };
  const offline = () => { hide(); notice('Reconnect and refresh to read the current review.', true); };
  const accessChanged = () => { hide(); notice('Access changed. Refresh to check the current review.'); };
  const events = { pagehide: hide, pageshow: e => { if (e.persisted) online(); }, offline, online };
  if (!sample) {
    document.addEventListener('visibilitychange', resume);
    for (const [name, handler] of Object.entries(events)) window.addEventListener(name, handler);
  }
  if (sample || !document.hidden) void start();
  return { el, refresh: online, accessChanged, leave() {
    forget();
    document.removeEventListener('visibilitychange', resume);
    for (const [name, handler] of Object.entries(events)) window.removeEventListener(name, handler);
  } };
}

function views(questions, companies) {
  if (!companies) return questions();
  const el = h('div', { class: 'au' });
  let page;
  const tabs = ['Public questions', 'Audience explorer'].map((title, i) => button(title, () => open(i)));
  const strip = row(tabs);
  function open(index) {
    page?.leave();
    page = index ? companies() : questions();
    tabs.forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
    el.replaceChildren(strip, page.el);
  }
  open(0);
  return { el, leave: () => page.leave(), accessChanged: () => page.accessChanged(), refresh: () => page.refresh() };
}

export function shortlist({ app, screen, layoutId, preview }) {
  if (preview) return { el: help('Try a morning review in Workshop setup to compare sample questions. This preview stays offline.') };
  const enabled = app.me.layouts.find(l => l.id === layoutId)?.companies;
  return views(() => reviewPage(body => app.post('/api/shortlist', body),
    { connection: screen.connection, requirement: screen.requirement }),
    enabled && (() => audience(body => app.post('/api/companies', body))));
}

// The practice screen uses the same filters, selection and confirmation.
// Its private copy disappears when the sheet closes. No real URLs or calls.
export function practiceReview(title, samples, setup, companies) {
  const campaigns = samples.map(({ name, access, groups }, c) => ({
    name, access, id: String(c + 1), revision: 1,
    groups: groups.map((group, g) => group.map(([source, title, excerpt, hours], n) => ({
      id: g + '-' + n, source, title, excerpt, published: Date.now() - hours * 3600000,
    }))),
  }));
  const practice = async ({ action, campaign, id, decision }) => {
    if (action === 'list') return { ok: true, campaigns };
    const current = campaigns.find(one => one.id === campaign);
    if (action === 'review') return { ok: true, ...current, campaign };
    current.groups = current.groups.map(g => decision === 'keep' && g.some(f => f.id === id) ?
      [] : g.filter(f => f.id !== id)).filter(g => g.length);
    return { ok: true, accepted: true, revision: ++current.revision };
  };
  const demo = companies && rehearsal(companies);
  const page = views(() => reviewPage(practice, { sample: true }), demo && (() => audience(demo, true)));
  return sheet(title, close => h('div', {}, page.el, row(
    button('Finish practice', () => close()), setup && button('Set up my own business', () => close('setup'), primary))),
  { wide: true }).finally(page.leave);
}
