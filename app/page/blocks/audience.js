import { practiceHandoff } from './prospects.js';
import { button, copyText, h } from '../ui.js';
import { decideSelection, dimensions, distribution, fits, segment, states } from './audience-model.js';

const box = (cls, ...children) => h('div', { class: 'au-' + cls }, children);
const row = (...children) => h('div', { class: 'row' }, children);
const hint = text => h('p', { class: 'help' }, text);
const option = (key, title) => h('option', { value: key }, title);
const primary = { kind: 'main' };
const date = ms => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const tag = item => h('strong', { class: 'au-fit ' + item.fit }, fits[item.fit]);
const field = (title, control) => h('label', { class: 'field' }, h('span', { class: 'label' }, title), control);
const names = { identity: 'Identity', signal: 'Signal', ...dimensions };

function evidence(item, practice) {
  return h('article', { class: 'au-company' },
    row(tag(item), states[item.decision ?? 'open']), h('h3', { dir: 'auto' }, item.name), hint(item.domain),
    h('dl', {}, ['industry', 'location', 'employees', 'technology'].map(key => [
      h('dt', {}, dimensions[key]), h('dd', {}, item[key] == null ? 'Unknown' :
        key === 'employees' ? 'About ' + item[key] : item[key])])),
    item.reasons.map(r => h('p', { dir: 'auto' }, r)),
    h('strong', {}, 'Evidence and gaps'),
    !item.evidence.length && hint('No cited facts.'),
    item.evidence.map(e => box('citation', h('strong', {}, names[e.field]),
      h('p', { dir: 'auto' }, e.value),
      hint((e.published ? 'Published ' + date(e.published) + ' · ' : '') + 'Seen ' + date(e.observed)),
      practice ? hint('Practice source · ' + item.domain) : e.url ?
        h('a', { href: e.url, target: '_blank', rel: 'noopener noreferrer nofollow', referrerpolicy: 'no-referrer' },
          new URL(e.url).hostname + ' ↗') : hint('Source link unavailable'))));
}

function explore(sample, practice, preview, offer) {
  const rows = sample.companies, decide = sample.access === 'decide';
  const selected = new Set(), compared = new Set(rows.slice(0, 2).map(r => r.id));
  const chart = box('chart'), cards = box('cards'), list = box('list'), tools = box('tools');
  const dimension = h('select', { onchange: () => { filter = ''; draw(); } },
    Object.entries(dimensions).map(([k, label]) => option(k, label)));
  const search = h('input', { type: 'search', placeholder: 'Name, domain or evidence', oninput: () => draw() });
  let filter = '';
  const draw = () => {
    const key = dimension.value, terms = search.value.trim().toLowerCase();
    const matches = rows.filter(r => !terms ||
      [r.name, r.domain, ...r.reasons, ...r.evidence.map(e => e.value)].some(s => s.toLowerCase().includes(terms)));
    const shown = matches.filter(r => !filter || segment(r, key) === filter);
    const segments = distribution(matches, key);
    chart.replaceChildren(...segments.map(g => {
      const bar = button('', () => { filter = filter === g.label ? '' : g.label; draw(); },
        { class: 'au-bar', 'aria-pressed': String(filter === g.label) });
      bar.replaceChildren(h('strong', { dir: 'auto' }, g.label),
        h('progress', { value: g.total, max: matches.length, 'aria-label': g.label }),
        h('strong', {}, g.total + ' of ' + matches.length),
        hint(g.match + ' match · ' + g.unknown + ' unknown · ' + g.mismatch + ' mismatch · ' + g.signals + ' with signals'));
      return bar;
    }));
    const compare = rows.filter(r => compared.has(r.id));
    cards.replaceChildren(...compare.map(r => evidence(r, practice)));
    cards.hidden = !compare.length;
    const open = shown.filter(r => !r.decision);
    const choosing = rows.filter(r => selected.has(r.id));
    const toggle = (set, id) => { if (set.has(id)) set.delete(id); else set.add(id); draw(); };
    tools.replaceChildren(row(h('strong', {}, shown.length + ' of ' + rows.length + ' companies'),
      button('Show all', () => { filter = ''; search.value = ''; draw(); }),
      button('Clear comparison', () => { compared.clear(); draw(); }, { disabled: !compare.length })),
    ...(decide ? [row(button('Select undecided shown', () => { for (const r of open) selected.add(r.id); draw(); }, { disabled: !open.length }),
      button('Clear selection', () => { selected.clear(); draw(); }, { disabled: !selected.size })),
    row(h('strong', {}, selected.size + ' selected · ' + choosing.filter(r => !shown.includes(r)).length + ' outside filters'),
      button('Review keep', () => preview(choosing, 'keep'), { ...primary, disabled: !selected.size }),
      button('Review dismiss', () => preview(choosing, 'dismiss'), { disabled: !selected.size }))] : []));
    list.replaceChildren(...shown.map(r => box('result',
      decide && !r.decision && h('input', { type: 'checkbox', checked: selected.has(r.id), 'aria-label': 'Select ' + r.name,
        onchange: () => toggle(selected, r.id) }),
      box('identity', h('strong', { dir: 'auto' }, r.name), hint(r.domain)), tag(r), hint(states[r.decision ?? 'open']),
      decide && sample.direct && r.decision === 'keep' &&
        button('Open in Customer Desk', () => offer(r, true), { ...primary, 'aria-label': 'Open in Customer Desk · ' + r.name }),
      decide && (sample.handoff || practice) && r.decision === 'keep' &&
        button('Hand off', () => offer(r), { 'aria-label': 'Hand off · ' + r.name }),
      button(compared.has(r.id) ? 'Comparing ✓' : 'Compare', () => toggle(compared, r.id),
        { 'aria-pressed': String(compared.has(r.id)), 'aria-label': (compared.has(r.id) ? 'Remove from comparison · ' : 'Compare · ') + r.name,
          disabled: !compared.has(r.id) && compared.size >= 3 }))));
    if (!shown.length) list.append(hint(rows.length ? 'No matching companies. Choose Show all.' : 'The saved sample has no visible companies.'));
  };
  draw();
  return box('explore', row(h('strong', {}, date(sample.at) + ' · ' + rows.length + ' in this sample'),
    tagAccess(decide)), hint('These are the shared results only, not the whole market. Signals can justify a closer look. They do not prove buying intent.'),
    sample.reporting && hint('For new handoffs, the owner can compare results by campaign, industry, location and team size.'),
    box('filters', field('Group by', dimension), field('Search sample', search)), chart, tools, list,
    h('h3', {}, 'Compare evidence'), hint('Compare up to three companies. Your comparison stays in view when filters change. Missing or disputed facts appear as Unknown.'), cards);
}
const tagAccess = decide => h('strong', { class: 'sr-source' }, decide ? 'Review and decide' : 'Read only');

export function audience(send, practice = false) {
  const el = box('page'), body = box('content'), feedback = h('div', { role: 'status', 'aria-live': 'polite' });
  const practiceRecords = new Map();
  let turn = 0, campaign = '', expiry;
  const select = h('select', { onchange: () => { campaign = select.value; void read(); } });
  const refresh = button('Refresh', () => void start());
  const tell = msg => feedback.replaceChildren(...(msg ? [h('p', { class: 'banner info' }, msg)] : []));
  const clear = (all = true) => {
    clearTimeout(expiry);
    turn++;
    body.replaceChildren();
    if (all) { select.replaceChildren(); select.disabled = true; }
    refresh.disabled = false;
    tell('');
    return turn;
  };
  const expire = () => {
    if (!practice) expiry = setTimeout(() => { clear(); tell('Refresh to check access again.'); }, 300000);
  };
  function blocked(message) {
    clear();
    campaign = '';
    tell(message);
    body.append(hint('Ask the owner to check Marketing & Audience Growth v6, the account permissions and the saved sample share in Companies. A new sample needs a new share.'));
  }
  function pending(message = '') {
    const at = clear();
    refresh.disabled = true;
    tell(message + ' Waiting for Recued approval. This batch has stopped.');
    const check = button('Check approval', async () => {
      check.disabled = true;
      const reply = await send({ action: 'status' });
      if (turn !== at) return;
      if (reply.asked) return pending(message);
      void start(reply.accepted ? 'Decision confirmed. Review the remaining companies before choosing again.' :
        reply.refresh ? '' : 'Approval declined or outcome unclear. Check Recued before deciding again.');
    }, primary);
    body.append(row(check));
  }
  function show(sample, message) {
    clear(false);
    select.disabled = false;
    tell(message);
    const preview = (selection, decision) => {
      const action = decision === 'keep' ? 'Keep' : 'Dismiss';
      const run = button('Confirm ' + decision + ' · ' + selection.length, async () => {
        const at = clear();
        refresh.disabled = true;
        const outcome = await decideSelection(sample, selection.map(c => c.id), decision, send,
          () => at === turn, done => tell('Confirmed ' + done + ' of ' + selection.length + '. Checking the next company…'));
        if (turn !== at) return;
        const count = outcome.accepted + ' of ' + selection.length + ' confirmed.';
        if (outcome.asked) return pending(count);
        const result = outcome.review ? count : count + ' Stopped. The sample changed or a decision was not confirmed. Check Recued before choosing again.';
        void start(result);
      }, primary);
      body.replaceChildren(box('confirm', h('h3', {}, action + ' exactly ' + selection.length + ' companies?'),
        h('strong', { dir: 'auto' }, sample.name + ' · ' + date(sample.at)),
        hint('This includes selected companies outside your filters. Only the owner can undo decisions in Recued. No contact is created.'),
        h('ol', {}, selection.map(c => h('li', { dir: 'auto' }, c.name + ' · ' + c.domain + ' · ' + fits[c.fit]))),
        row(button('Cancel', () => show(sample)), run)));
    };
    const offer = (company, direct = false) => {
      if (practice) return practiceHandoff({ ...company, at: sample.at }, practiceRecords);
      const create = async mode => {
        const at = clear();
        refresh.disabled = true;
        tell('Checking the company and sharing permissions…');
        const reply = await send({ action: 'offer', id: company.id, campaign, revision: sample.revision, confirm: true, mode,
          ...(sample.reporting && { reporting: true }) });
        if (turn !== at) return;
        if (!reply.ok) return start(reply.message || 'Cannot confirm this handoff. Check the saved sample and both accounts.');
        tell('');
        refresh.disabled = false;
        if (mode === 'direct') {
          location.assign(reply.link);
          return;
        }
        if (mode === 'inbox') return start('Sent to the manager inbox until ' + new Date(reply.until).toLocaleString() +
          '. The manager must confirm before a customer record changes.');
        body.append(box('confirm', h('h3', { dir: 'auto' }, company.name),
          hint('Give this private code to a Customer Desk manager. Open More → Prospects in this Workshop to review it.'),
          h('code', {}, reply.code), row(button('Copy code', () => copyText(reply.code)), button('Done', () => start())),
          hint('Expires at ' + new Date(reply.until).toLocaleTimeString() + '. No customer record has been written.')));
        expiry = setTimeout(hide, Math.max(0, reply.until - Date.now()));
      };
      if (direct) return create('direct');
      body.replaceChildren(box('confirm', h('h3', {}, 'Offer one company to Customer Desk?'),
        h('strong', { dir: 'auto' }, company.name + ' · ' + company.domain),
        hint('A manager can review the name, domain, sample date, fit and source link. Only their confirmation saves a discovery activity.'),
        sample.inbox && hint('The inbox gives managers up to 24 hours while this sample stays shared and unchanged. For one manager, use a private code valid for five minutes.'),
        row(sample.inbox && button('Send to manager inbox', () => create('inbox'), primary),
          button('Create private code', () => create()), button('Cancel', () => show(sample)))));
    };
    body.append(explore(sample, practice, preview, offer));
    expire();
  }
  async function read(message) {
    const at = clear(false);
    if (!campaign) { tell(message || 'Choose a shared sample.'); expire(); return; }
    tell('Checking the saved sample…');
    const sample = await send({ action: 'review', campaign });
    if (at !== turn) return;
    if (sample.asked) return pending(message);
    if (!sample.ok || sample.campaign !== campaign) return blocked('This sample is unavailable. Refresh to check sharing.');
    show(sample, message);
  }
  async function start(message) {
    const at = clear();
    if (!practice && document.hidden) return;
    refresh.disabled = true;
    tell('Checking shared samples…');
    const response = await send({ action: 'list' });
    if (at !== turn) return;
    if (response.asked) return pending(message);
    if (!response.ok || !response.campaigns.length) return blocked((message ? message + ' ' : '') +
      (response.ok ? 'No active company samples are shared.' : 'Cannot check company access.'));
    const { campaigns } = response;
    if (campaign && !campaigns.some(c => c.id === campaign)) { campaign = ''; message = 'The previous sample is no longer available.'; }
    if (!campaign && !message && campaigns.length === 1) campaign = campaigns[0].id;
    select.replaceChildren(option('', 'Choose a sample'), ...campaigns.map(c => option(c.id, c.name)));
    select.value = campaign;
    refresh.disabled = select.disabled = false;
    await read(message);
  }
  const hide = () => { clear(); tell('Refresh to check access again.'); };
  const resume = () => { if (document.hidden) hide(); else void start(); };
  const events = { offline: hide, pagehide: hide, pageshow: e => { if (e.persisted) resume(); } };
  if (!practice) {
    document.addEventListener('visibilitychange', resume);
    for (const [name, fn] of Object.entries(events)) window.addEventListener(name, fn);
  }
  el.append(box('filters', h('div', {}, h('h2', {}, 'Audience explorer'), hint(practice ? 'Practice only · Fictional agencies' : 'Saved company samples')),
    row(field('Shared sample', select), refresh)), feedback, body);
  void start();
  return { el, refresh: resume, accessChanged: hide, leave() {
    clear();
    document.removeEventListener('visibilitychange', resume);
    for (const [name, fn] of Object.entries(events)) window.removeEventListener(name, fn);
  } };
}

export function rehearsal(items) {
  const at = Date.now();
  const sample = { ok: true, campaign: 'demo', revision: 1, access: 'decide', name: 'CRM implementation agencies', at,
    companies: items.map(r => ({ ...r, evidence: r.evidence.map(e => ({ ...e, observed: at,
      ...(e.field === 'signal' && { published: at - e.days * 86400000 }) })) })) };
  return async ({ action, id, revision, decision }) => {
    if (action === 'list') return { ok: true, campaigns: [{ id: sample.campaign, name: sample.name, access: sample.access }] };
    if (action === 'review') return structuredClone(sample);
    const company = sample.companies.find(c => c.id === id);
    if (!company || company.decision || sample.revision !== revision) return { ok: false, why: 'changed' };
    company.decision = decision;
    return { ok: true, accepted: true, revision: ++sample.revision };
  };
}
