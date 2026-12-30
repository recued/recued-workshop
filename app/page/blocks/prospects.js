import { button, h, sheet } from '../ui.js';
import { dayOf, discovery, recorded, recordEvent, stages, currentStage } from './prospect-model.js';

const main = { kind: 'main' };
const row = (...kids) => h('div', { class: 'row' }, kids);
const stack = (...kids) => h('div', { class: 'au-content' }, kids);
const help = text => h('p', { class: 'help' }, text);
const field = (label, control) => h('label', { class: 'field' }, h('span', { class: 'label' }, label), control);
const date = ms => new Date(ms).toLocaleDateString();
const title = company => h('h3', { dir: 'auto' }, company.name + ' · ' + company.domain);

export function prospects(send, demo = false, openId) {
  const content = stack(), message = h('div', { role: 'status' });
  let turn = 0, stop, code = '';
  const tell = text => message.replaceChildren(...(text ? [h('p', { class: 'banner info' }, text)] : []));
  const release = () => {
    ++turn;
    content.replaceChildren();
    message.replaceChildren();
    code = '';
  };
  const hide = () => { if (document.hidden) { release(); stop(); } };
  const request = async (body, show) => {
    const at = ++turn;
    tell('Checking Customer Desk…');
    content.replaceChildren();
    const reply = await send(body);
    if (at !== turn) return;
    if (reply.asked) {
      tell('Waiting for approval in Recued. No further steps will run automatically.');
      content.append(button('Check approval', () => request({ action: 'status' }, result => list(result.message)), main));
      return;
    }
    if (!reply.ok) {
      tell(reply.message || 'Cannot confirm this request. Check access and the latest records in Recued.');
      content.append(row(button('Refresh prospects', () => list()), code && button('Review handoff again', () => preview())));
      return;
    }
    tell('');
    show(reply);
  };
  const list = (info = '') => request({ action: 'list' }, ({ activities }) => {
    if (openId) {
      const item = activities.find(a => a.id === openId);
      openId = undefined;
      if (item) return detail(item);
      info = 'This history is unavailable. Check the contact and activity in the register.';
    }
    tell(info);
    const input = h('input', { autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', maxlength: 32, value: code });
    const search = h('input', { type: 'search', placeholder: 'Company or domain' });
    const results = stack();
    const filter = () => {
      const rows = activities.filter(({ track }) => (track.name + ' ' + track.domain).toLowerCase().includes(search.value.toLowerCase()));
      const counts = Object.entries(stages).map(([key, name]) => name + ' ' + rows.filter(r => recorded(r.track, key)).length);
      results.replaceChildren(help('Recorded milestones · ' + counts.join(' · ')), ...rows.map(item => {
        const current = currentStage(item.track);
        return h('button', { type: 'button', class: 'au-prospect', onclick: () => detail(item) },
          h('strong', {}, item.track.name), help(item.track.domain),
          h('span', {}, stages[current] + ' · ' + recorded(item.track, current).day));
      }));
      if (!rows.length) results.append(help('No matching prospects.'));
    };
    search.oninput = filter;
    filter();
    content.append(stack(!demo && row(field('Private handoff code', input),
      button('Review handoff', () => { code = input.value.trim(); void preview(); }, main)),
    help('Only a confirmed handoff creates a discovery log. Record each later milestone separately.'),
    field('Find a prospect', search), results));
  });
  const preview = (search = '') => request({ action: 'preview', code, search }, result => {
    if (result.existing) {
      tell('Already linked to this company. No new record was created.');
      code = '';
      return detail(result.existing);
    }
    const { company, matches, other } = result;
    const lookup = h('input', { type: 'search', value: search, placeholder: 'Existing company or contact' });
    const identity = customer => [customer.company, customer.email].filter(s => s && s !== customer.name).join(' · ');
    const choose = customer => {
      content.replaceChildren(stack(title(company),
        h('strong', {}, customer ? 'Link to ' + customer.name + '?' : 'Create a company named ' + company.name + '?'),
        customer && help(identity(customer)),
        help('Saves the company name, domain, sample date, fit and available source link in a discovery activity. Office staff can read it. No email, trial or sale.'),
        row(button('Back', () => preview(search)), button('Confirm handoff', () =>
          request({ action: 'accept', code, confirm: true, ...(customer ? { client: customer.id, seen: customer.seen } : { create: true }) },
            answer => {
              code = '';
              if (answer.existing) { tell('Already linked. No new record was created.'); detail(answer.existing); }
              else list('Discovery recorded. No other milestone has been recorded.');
            }), main))));
    };
    const candidate = customer => row(h('strong', {}, customer.name), help(identity(customer)),
      customer.inactive ? help('Archived or merged. Check the register first.') : button('Use existing company', () => choose(customer)));
    content.append(stack(title(company), help('Saved sample · ' + date(company.at) + ' · Fit · ' + company.fit),
      company.url && help(company.url),
      h('strong', {}, matches.length ? 'Possible matches' : 'No exact name or domain match'),
      matches.map(candidate),
      row(field('Search Customer Desk', lookup), button('Find existing', () => preview(lookup.value))),
      other.map(candidate), search && !other.length && help('No additional matches.'),
      row(button('Cancel', () => { code = ''; list(); }), !matches.length && button('Create a company', () => choose(), main))));
  });
  const edit = (item, stage, withdraw = false) => {
    const previous = recorded(item.track, stage);
    const day = h('input', { type: 'date', max: dayOf(Date.now()), value: previous?.day ?? dayOf(Date.now()) });
    const fact = h('textarea', { maxlength: 800, rows: 3, value: previous?.fact ?? '' });
    const source = h('input', { type: 'url', maxlength: 500, value: previous?.source ?? '' });
    const reason = h('input', { maxlength: 400 });
    const save = button(withdraw ? 'Confirm withdrawal' : 'Save evidence', () => {
      if ((!withdraw && (!fact.value.trim() || !day.value || !day.checkValidity())) || (previous && !reason.value.trim())) {
        tell('Enter dated evidence and give a reason for any correction.'); return;
      }
      if (!withdraw && source.value && (!source.checkValidity() || !/^https:\/\//i.test(source.value))) {
        tell('Use a public HTTPS address or leave the link empty.'); return;
      }
      void request({ action: 'event', id: item.id, seen: item.seen, stage, withdraw, reason: reason.value,
        ...(!withdraw && { day: day.value, fact: fact.value, source: source.value.trim() }) },
      () => request({ action: 'list' }, result => {
        const fresh = result.activities.find(a => a.id === item.id);
        if (!fresh) return list();
        tell('History updated.');
        detail(fresh);
      }));
    }, main);
    tell('');
    content.replaceChildren(stack(title(item.track), h('strong', {}, stages[stage]),
      withdraw ? help('The prior record will remain in correction history.') :
        [field('Date of evidence', day), field('What happened?', fact), field('Public HTTPS source (optional)', source)],
      previous && field('Reason for correction', reason),
      row(button('Cancel', () => detail(item)), save)));
  };
  function detail(item) {
    const { track, customer } = item;
    content.replaceChildren(stack(title(track), help('Customer Desk · ' + customer.name),
      help('Record only what happened. A conversation never marks a trial or a conversion.'),
      Object.entries(stages).map(([stage, name]) => {
        const event = recorded(track, stage);
        return h('section', { class: 'au-company' }, h('strong', {}, name),
          event ? stack(help(event.day + ' · ' + event.by), h('p', { dir: 'auto' }, event.fact), event.source && help(event.source)) :
            help('No evidence recorded'),
          row(button((event ? 'Correct ' : 'Record ') + name.toLowerCase(), () => edit(item, stage)),
            event && stage !== 'discovery' && button('Withdraw ' + name.toLowerCase(), () => edit(item, stage, true))));
      }),
      h('details', {}, h('summary', {}, 'History and corrections'), [...track.events].reverse().map(e =>
        h('div', { class: 'au-citation' }, h('strong', {}, stages[e.stage] + ' · ' + (e.withdrawn ? 'Withdrawn' : e.day)),
          e.fact && h('p', {}, e.fact), e.source && help(e.source), e.reason && help(e.reason),
          help(e.by + ' · ' + new Date(e.at).toLocaleString())))),
      button('All prospects', () => list())));
  }
  return sheet(demo ? 'Practice · Customer Desk' : 'Prospects', close => {
    stop = close;
    if (demo) void preview();
    else { document.addEventListener('visibilitychange', hide); void list(); }
    return stack(message, content);
  }).finally(() => { release(); document.removeEventListener('visibilitychange', hide); });
}

export function practiceHandoff(company, records) {
  const customer = { name: company.name, id: company.domain };
  return prospects(async input => {
    const existing = records.get(company.domain);
    if (input.action === 'preview') return { ok: true, company, matches: [customer], other: [], existing };
    if (input.action === 'list') return { ok: true, activities: [...records.values()] };
    if (input.action === 'accept') {
      if (!existing) records.set(company.domain, { customer, id: company.domain, track: discovery(company, 'Manager', Date.now()) });
      return { ok: true };
    }
    const prior = records.get(input.id);
    const next = prior && recordEvent(prior.track, input, 'Manager', Date.now());
    if (!next) return { ok: false, message: 'Check the evidence and date.' };
    prior.track = next;
    return { ok: true };
  }, true);
}
