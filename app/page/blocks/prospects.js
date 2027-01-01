import { button, h, sheet } from '../ui.js';
import { evidenceDay, discovery, recorded, recordEvent, stages, currentStage, planAction, prospectAttention } from './prospect-model.js';
import { day as civilDay, move, iso, local, showDate, zone } from './register-clock.js';

const main = { kind: 'main' };
const row = (...kids) => h('div', { class: 'row' }, kids);
const stack = (...kids) => h('div', { class: 'au-content' }, kids);
const help = text => h('p', { class: 'help' }, text);
const field = (label, control) => h('label', { class: 'field' }, h('span', { class: 'label' }, label), control);
const date = ms => new Date(ms).toLocaleDateString(undefined, { timeZone: zone() });
const title = company => h('h3', { dir: 'auto' }, company.name + ' · ' + company.domain);

export function prospects(send, demo = false, openId, handoff, signal, app) {
  const content = stack(), message = h('div', { role: 'status' });
  let prepare, turn = 0, stop, code = '', people = [], needsOnly = false, term = '';
  const owner = id => people.find(p => p.id === id)?.name;
  const flags = item => {
    const plan = item.plan ?? {};
    const why = prospectAttention(item.track, { ...plan, assignee: owner(plan.assignee) });
    if (plan.bell && Date.parse(plan.bell) < Date.now()) why.unshift('Overdue follow-up');
    if (plan.awaiting) why.push('Awaiting reply');
    return why;
  };
  const tell = text => message.replaceChildren(...(text ? [h('p', { class: 'banner info' }, text)] : []));
  const release = () => {
    ++turn;
    content.replaceChildren();
    message.replaceChildren();
    code = '';
  };
  const closeView = () => {
    const dialogs = [...document.querySelectorAll('dialog[open]')], index = dialogs.indexOf(content.closest('dialog'));
    if (index >= 0) for (const dialog of dialogs.slice(index + 1).reverse()) dialog.close();
    release();
    stop();
  };
  const hide = () => { if (document.hidden) closeView(); };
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
  const inboxItem = entry => {
    const close = release => {
      if (!release && !confirm('Remove this handoff from the inbox? Existing records stay in Customer Desk.')) return;
      void request({ action: release ? 'release' : 'dismiss', code: entry.id, confirm: true }, () => list());
    };
    return h('div', { class: 'au-request' },
      stack(h('strong', { dir: 'auto' }, entry.name ? entry.name + ' · ' + entry.domain : 'Waiting for access'),
        help((entry.personal ? 'For you' : entry.reserved ? 'Reserved by you' : 'Manager inbox') +
          ' · Expires ' + showDate(entry.until)),
        !entry.name && help('Ask the reviewer to reopen Audience explorer. A changed or unshared sample needs a fresh handoff.')),
      row(entry.name && button(entry.reserved ? 'Resume review' : 'Review company', () => {
        code = entry.id; void preview();
      }, main), entry.reserved && !entry.personal && button('Release', () => close(true)),
      button('Remove', () => close(false), { kind: 'quiet' })));
  };
  const list = (info = '') => request({ action: 'list' }, result => {
    const { activities, requests = [], unfinished = [] } = result;
    people = result.people ?? [];
    prepare = result.prepare || 'Prepare proposal';
    if (handoff) {
      code = handoff;
      handoff = undefined;
      return preview();
    }
    if (openId) {
      const item = activities.find(a => a.id === openId);
      openId = undefined;
      if (item) { tell(info); return detail(item); }
      info = 'This history is unavailable. Check the contact and activity in the register.';
    }
    tell(info);
    const input = h('input', { autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', maxlength: 24,
      value: code.length === 24 ? code : '' });
    const search = h('input', { type: 'search', value: term, placeholder: 'Company, website or owner' });
    const results = stack(), attention = button('Needs attention', () => { needsOnly = !needsOnly; filter(); });
    const filter = () => {
      term = search.value;
      const found = activities.filter(({ track, plan }) =>
        [track.name, track.domain, owner(plan?.assignee)].join(' ').toLowerCase().includes(term.trim().toLowerCase()));
      const total = found.filter(item => flags(item).length).length;
      attention.textContent = 'Needs attention · ' + total;
      attention.setAttribute('aria-pressed', String(needsOnly));
      const rows = needsOnly ? found.filter(item => flags(item).length) : found;
      const counts = Object.entries(stages).map(([key, name]) => name + ' ' + rows.filter(r => recorded(r.track, key)).length);
      const board = h('div', { class: 'au-pipeline' }, Object.entries(stages).map(([key, name]) => {
        const group = rows.filter(item => currentStage(item.track) === key);
        return h('section', { class: 'au-lane', 'aria-label': name },
          h('h4', {}, name, h('span', {}, group.length)),
          group.map(item => {
            const plan = item.plan ?? {}, why = flags(item), end = recorded(item.track, 'trial')?.ends;
            return h('button', { type: 'button', class: 'au-prospect', onclick: () => detail(item) },
              h('strong', { dir: 'auto' }, item.track.name), help(item.track.domain),
              help(name + ' · ' + evidenceDay(recorded(item.track, key))),
              key === 'trial' && end && help('Trial ends ' + end),
              plan.action && h('span', {}, plan.action),
              plan.assignee && help(owner(plan.assignee) || 'Former staff'),
              plan.bell && help(showDate(plan.bell)),
              why.length > 0 && h('span', { class: 'au-flag' }, why.join(' · ')));
          }), !group.length && help('No companies'));
      }));
      results.replaceChildren(rows.length ? board : help('No matching prospects.'),
        help('Recorded milestones · ' + counts.join(' · ')));
    };
    search.oninput = filter;
    filter();
    content.append(stack(!demo && row(h('h3', {}, 'Manager inbox · ' + requests.length), button('Refresh inbox', () => list())),
      requests.map(inboxItem),
      unfinished.length > 0 && h('section', { class: 'au-company' }, h('strong', {}, 'Company saved · discovery unfinished'),
        help('Review the handoff and choose the existing company. Ask for a fresh handoff if the first one expired.'),
        unfinished.map(c => help(c.name + ' · ' + c.domain))),
      !demo && row(field('Private handoff code', input),
        button('Review handoff', () => { code = input.value.trim(); void preview(); })),
      row(h('h3', {}, 'Prospect pipeline'), field('Find a prospect', search), attention),
      help('Each company appears once at its furthest recorded milestone. Open it to plan a follow-up or add evidence.'),
      results, demo && !result.examples && row(button('Add practice examples', () =>
        request({ action: 'examples' }, () => { needsOnly = false; term = ''; list(); })))));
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
        result.reporting && help('Also saves an encrypted reference for the owner’s campaign, industry, location and team size totals.'),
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
  const plan = item => {
    const old = item.plan ?? {};
    const next = h('input', { type: 'text', maxlength: 400, value: old.action ?? '', placeholder: 'Discuss the trial feedback' });
    const person = h('select', {}, h('option', { value: '' }, 'Select a team member'),
      people.map(p => h('option', { value: p.id, selected: p.id === old.assignee }, p.name)));
    const due = h('input', { type: 'datetime-local', value: local(old.bell || '') });
    const save = complete => {
      if (complete && !confirm('Clear the next action, owner and reminder? The evidence stays in history.')) return;
      let bell;
      if (!complete) {
        if (!next.value.trim() || !person.value || !due.value) return tell('Enter the action, team member and due time.');
        try { bell = iso(due.value); } catch (error) { return tell(error.message); }
      }
      void request({ action: 'plan', id: item.id, seen: item.seen, next: next.value, assignee: person.value, bell, complete },
        () => { openId = item.id; list(complete ? 'Follow-up cleared.' : 'Follow-up saved.'); });
    };
    tell('');
    content.replaceChildren(stack(title(item.track), field('Next action', next),
      row(field('Follow-up owner', person), field('Due date and time', due)),
      help('Time in ' + zone() + '. This updates the discovery activity and its office reminder. No message is sent.'),
      row(button('Cancel', () => detail(item)), (old.action || old.bell || old.assignee) &&
        button('Clear follow-up', () => save(true)), button('Save follow-up', () => save(false), main))));
  };
  const edit = (item, stage, withdraw = false) => {
    const previous = recorded(item.track, stage);
    const day = h('input', { type: 'date', max: civilDay(), value: previous ? evidenceDay(previous) : civilDay() });
    const ends = h('input', { type: 'date', value: previous?.ends ?? '' });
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
      if (!withdraw && ends.value && ends.value < day.value) return tell('Choose an end date on or after the trial starts.');
      void request({ action: 'event', id: item.id, seen: item.seen, stage, withdraw, reason: reason.value,
        ...(!withdraw && { day: day.value, zone: zone(), ends: ends.value, fact: fact.value, source: source.value.trim() }) },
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
        [field('Date of evidence', day), stage === 'trial' && field('Trial ends (optional)', ends),
          field('What happened?', fact), field('Public HTTPS source (optional)', source)],
      previous && field('Reason for correction', reason),
      row(button('Cancel', () => detail(item)), save)));
  };
  function detail(item) {
    const { track, customer, plan: next = {} } = item;
    const documents = async action => {
      const at = turn;
      const { prospectDocuments } = await import('../document-staff.js');
      const active = () => at === turn && content.isConnected && !document.hidden;
      if (active()) await prospectDocuments(app, send, item, action, active, prepare);
    };
    content.replaceChildren(stack(row(title(track), button('All prospects', () => list())),
      help('Customer Desk · ' + customer.name),
      !demo && (app?.me.documents ? row(button(prepare, () => documents('list')),
        button('Linked documents', () => documents('history')), button('Approval requests', () => documents('reviewList'))) :
        help('Ask the owner to share a priced proposal with Issue access in Workshop Manager.')),
      h('section', { class: 'au-company' }, h('strong', {}, next.action || 'Next action'),
        next.assignee && help(owner(next.assignee) || 'Former staff'), next.bell && help(showDate(next.bell)),
        flags(item).length > 0 && h('span', { class: 'au-flag' }, flags(item).join(' · ')),
        row(button(next.bell ? 'Edit follow-up' : 'Plan follow-up', () => plan(item), main))),
      help('Record only what happened. A conversation never marks a trial or a conversion.'),
      Object.entries(stages).map(([stage, name]) => {
        const event = recorded(track, stage);
        return h('section', { class: 'au-company' }, h('strong', {}, name),
          event ? stack(help(evidenceDay(event) + ' · ' + event.by), event.ends && help('Trial ends ' + event.ends),
            h('p', { dir: 'auto' }, event.fact), event.source && help(event.source)) :
            help('No evidence recorded'),
          row(button((event ? 'Correct ' : 'Record ') + name.toLowerCase(), () => edit(item, stage)),
            event && stage !== 'discovery' && button('Withdraw ' + name.toLowerCase(), () => edit(item, stage, true))));
      }),
      h('details', {}, h('summary', {}, 'History and corrections'), [...track.events].reverse().map(e =>
        h('div', { class: 'au-citation' }, h('strong', {}, stages[e.stage] + ' · ' + (e.withdrawn ? 'Withdrawn' : evidenceDay(e))),
          e.fact && h('p', {}, e.fact), e.ends && help('Trial ends ' + e.ends), e.source && help(e.source), e.reason && help(e.reason),
          help(e.by + ' · ' + showDate(e.at)))))));
  }
  return sheet(demo ? 'Practice · Customer Desk' : 'Prospects', close => {
    stop = close;
    if (demo) void preview();
    else {
      signal?.addEventListener('abort', closeView);
      document.addEventListener('visibilitychange', hide);
      void list();
    }
    return stack(message, content);
  }, { wide: true }).finally(() => {
    release();
    signal?.removeEventListener('abort', closeView);
    document.removeEventListener('visibilitychange', hide);
  });
}

export function practiceHandoff(company, records) {
  const customer = { name: company.name, id: company.domain };
  const people = [{ id: 'manager', name: 'Manager' }, { id: 'office', name: 'Taylor' }];
  return prospects(async input => {
    const existing = records.get(company.domain);
    if (input.action === 'preview') return { ok: true, company, matches: [customer], other: [], existing };
    if (input.action === 'list') return { ok: true, activities: [...records.values()], people, examples: records.has('juniper.example') };
    if (input.action === 'examples') {
      const now = Date.now(), days = n => move(civilDay(now), n);
      for (const [name, id, step] of [['Juniper Studio', 'juniper.example', 1], ['Pine Works', 'pineworks.example', 2],
        ['East Yard', 'eastyard.example', 3]]) {
        if (records.has(id)) continue;
        let track = discovery({ name, domain: id, at: now - 16 * 86400_000, fit: 'match' }, 'Manager', now);
        for (const item of [
          { stage: 'conversation', day: days(-14), fact: 'The operations lead asked for a walkthrough.' },
          { stage: 'trial', day: days(-10), fact: 'The team started testing approvals.', ends: days(4) },
          { stage: 'conversion', day: days(-1), fact: 'The team confirmed a paid subscription.' },
        ].slice(0, step)) track = recordEvent(track, item, 'Taylor', now);
        const plan = step === 3 ? {} : { assignee: 'office', action: step === 1 ? 'Arrange a demo' : 'Discuss trial feedback',
          bell: new Date(now + (step === 1 ? -1 : 2) * 86400_000).toISOString() };
        records.set(id, { id, customer: { id, name }, track, plan });
      }
      return { ok: true };
    }
    if (input.action === 'accept') {
      if (!existing) records.set(company.domain, { customer, id: company.domain, track: discovery(company, 'Manager', Date.now()) });
      return { ok: true };
    }
    const prior = records.get(input.id);
    if (prior && input.action === 'plan') {
      const next = planAction(input, people);
      if (next) prior.plan = next;
      return { ok: !!next };
    }
    const next = prior && recordEvent(prior.track, input, 'Manager', Date.now());
    if (!next) return { ok: false, message: 'Check the evidence and date.' };
    prior.track = next;
    return { ok: true };
  }, true);
}
