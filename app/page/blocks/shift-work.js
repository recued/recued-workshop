import { button, group, h, note, sheet, working } from '../ui.js';
import { choose, field, line } from './register-editor.js';
import { local, move, iso, day, showDate } from './register-clock.js';

const main = { kind: 'main' }, quiet = { kind: 'quiet' };
const help = (...children) => h('p', { class: 'help' }, children);
const stack = (...parts) => h('div', { class: 'rg-form rg-stack' }, parts);
const grid = (...parts) => h('div', { class: 'rg-grid' }, parts);
const submit = (label, fn, style) => button(label, (e) => working(e.currentTarget, fn), style);
const nameOf = (s, id) => s.staff.find((p) => p.id === id)?.name || (id ? 'Former staff' : 'Whole team');
const input = (type, value, attributes) => h('input', { type, value, ...attributes });
const reference = (r) => ({ item: r.id, ref: r.ref, revision: r.revision });

export function shiftTools(s, send, details, dispatch) {
  const responsible = (t) => (t.native && dispatch?.people.find(([id]) => id === t.assigned)?.[1]) || nameOf(s, t.assigned);
  const mine = s.tasks.filter((t) => t.assigned === s.me || (s.manager && t.escalated));
  const available = (t) => !t.assigned || (!t.native && !s.staff.some((p) => p.id === t.assigned));
  const open = (t) => sheet(t.title, (close) => {
    const change = async (op, extra) => {
      if (t.native && ['take', 'assign'].includes(op)) {
        const person = op === 'take' ? s.me : extra.to;
        if (person !== t.assigned && await dispatch.assign(row, person)) { close(); await send('list'); }
        return;
      }
      if (await send('task', { key: t.key, token: t.token, op, ...extra })) close();
    };
    const control = t.assigned === s.me || s.manager;
    const options = t.native && dispatch ? dispatch.people : s.staff.map((p) => [p.id, p.name]);
    const staff = choose([['', 'Whole team'], ...options], t.assigned);
    const time = input('datetime-local', local(Date.now() + 3600000));
    const row = s.rows.find((r) => r.id === t.item);
    return stack(help(t.reason), h('strong', {}, responsible(t)),
      !!t.until && help('Review ' + showDate(t.until)), t.escalated && help('Escalated to a manager'),
      row && button('View details', () => { close(); details(row); }, main),
      t.native && (!dispatch || row.closed) ? help('Use the original record for assignment and completion.') :
        line(available(t) && submit('Take this', () => change('take'), main),
          control && field('Hand over to', staff), control && submit('Delegate', () => change('assign', { to: staff.value }))),
      control && !t.escalated && line(field('Follow up at', time), submit('Snooze', () => {
        try { return change('snooze', { until: Date.parse(iso(time.value)) }); }
        catch { note('Check the follow-up time.', 'danger'); }
      })),
      control && line((t.until || t.escalated && !t.automatic && s.manager) && submit('Resume now', () => change('resume')),
        !t.escalated && submit('Escalate', () => change('escalate')),
        (t.kind === 'note' || t.daily) && submit('Mark done', () => change('complete'), main)),
      row && help('An alert stays open until its condition clears.'));
  });
  const card = (t) => button(stack(h('strong', {}, t.title), help([t.escalated && 'Escalated', t.reason, responsible(t),
    t.when && showDate(t.when), t.until && 'Snoozed until ' + showDate(t.until)].filter(Boolean).join(' · '))), () => open(t), quiet);
  const section = (label, tasks) => tasks.length ? group(label + ' · ' + tasks.length, stack(tasks.map(card))) : null;
  const dayEnd = () => {
    const tomorrow = move(day(), 1);
    const open = s.tasks.filter((t) => !t.when || day(t.when) <= tomorrow || t.flagged || t.escalated || t.until);
    const scheduled = open.filter((t) => !t.escalated && (t.until || t.when && day(t.when) === tomorrow));
    const rest = open.filter((t) => !t.escalated && !scheduled.includes(t));
    return stack(help('Prepared from the live list for ' + tomorrow + '. Unfinished work stays with its owner across shifts.'),
      section('Escalated', open.filter((t) => t.escalated)), section('Needs an owner', rest.filter(available)),
      section('Still in progress', rest.filter((t) => !available(t))), section('Scheduled follow-ups', scheduled),
      !open.length && help('Nothing to carry over.'), open.length > 0 && submit('Leave a closing summary', () =>
        send('handover', { assigned: '', tap: 'closing-' + tomorrow, note: 'For ' + tomorrow + ' · ' + open.length +
          ' open · ' + open.filter(available).length + ' without an owner · ' + open.filter((t) => t.escalated).length +
          ' escalated. Check End of day for the latest status.' }), quiet));
  };
  return { open, tabs: {
    'My work': () => stack(section('Assigned to me or escalated', mine.filter((t) => !t.until)), section('Snoozed', mine.filter((t) => t.until)),
      !mine.length && help('No work assigned to you.'), section('Available to take', s.tasks.filter(available))),
    'Team work': () => stack(help('Choose an item to take, delegate or follow up.'), s.tasks.map(card)),
    'End of day': dayEnd,
    ...s.tools?.load && { [s.tools.load]: () => workload(s, details) },
    ...s.tools?.waiting && { 'Waiting room': () => waiting(s, details) },
    ...s.tools?.shots && { 'Event checklist': () => checklist(s, details) },
    ...s.communication.length && { Messages: () => messages(s, send, details) },
  } };
}

function editTemplate(t, send) {
  return sheet('Message template', (close) => {
    const name = input('text', t.name || '', { maxlength: 70 });
    const text = h('textarea', { rows: 5, maxlength: 1500, value: t.text || '' });
    return stack(field('Template name', name), field('Message', text), help('Use {item} and {stage}. Check the final words and recipient each time.'),
      submit('Save template', async () => {
        if (await send('template', { id: t.version ? t.id : '', version: t.version, name: name.value, text: text.value })) close();
      }, main));
  });
}
function messages(s, send, details) {
  return stack(help('Staff approve drafts here and confirm delivery themselves. No message goes out automatically.'),
    s.manager && line(button('New template', () => editTemplate({}, send)), s.communication.map((t) =>
      button((t.version ? 'Edit ' : 'Copy ') + t.name, () => editTemplate(t, send), quiet))),
    help('Open an item under All records to prepare a message.'),
    s.messages.map((m) => {
      const r = s.rows.find((r) => r.id === m.item);
      const options = { Approved: ['Sent', 'Failed', 'Cancelled'], Sent: ['Confirmed delivered', 'Failed'] }[m.status] || [];
      return group(m.name + ' · ' + m.status, help([m.channel, showDate(m.at), m.actor, m.by, showDate(m.checked)].filter(Boolean).join(' · ')),
        line(r ? button(r.title, () => details(r)) : help('Record no longer on this list'), options.map((result) => submit(result === 'Confirmed delivered' ? 'Confirm delivery' : 'Mark ' + result.toLowerCase(), () =>
          send('receipt', { item: m.item, id: m.id, status: m.status, result }), quiet))));
    }));
}
function compose(s, r, send, end) {
  return sheet('Prepare message', (close) => {
    const channel = choose(['Email', 'SMS', 'Manual'], 'Email');
    const recipient = input('text', '', { maxlength: 254, autocomplete: 'off' });
    const template = choose(s.communication.map((t) => [t.id, t.name]), s.communication[0].id);
    const body = h('textarea', { rows: 6, maxlength: 2000 });
    const selected = () => s.communication.find((t) => t.id === template.value);
    const fill = () => { body.value = selected().text.replace(/\{(item|stage)\}/g, (_, key) =>
      key === 'item' ? r.title : s.stages[r.stage] || r.stage); };
    template.onchange = fill; fill();
    const review = () => {
      const data = { ...reference(r), channel: channel.value, recipient: recipient.value.trim(), text: body.value,
        confirmed: true, template: template.value, revisionOfTemplate: selected().version || 0 };
      if (!data.recipient || !data.text.trim()) return note('Check the message and recipient.', 'danger');
      sheet('Approve this draft?', (done) => {
        const panel = stack(h('strong', {}, data.channel + ' · ' + data.recipient), h('p', { class: 'message-preview' }, data.text),
          help('Confirm the recipient has agreed to receive this. Send it from your own app.'),
          submit('Approve draft', async () => {
            if (!await send('approve', data)) return;
            const scheme = data.channel === 'Email' ? 'mailto:' : 'sms:';
            panel.replaceChildren(h('p', {}, data.text), data.channel !== 'Manual' ?
              h('a', { class: 'button main', href: scheme + encodeURIComponent(data.recipient) + '?body=' + encodeURIComponent(data.text) }, 'Open ' + data.channel + ' app') :
              h('textarea', { readonly: true, rows: 5, value: data.text }),
            help('Confirm the outcome in Messages after sending.'), button('Done', () => { done(); close(); end(); }));
          }, main));
        return panel;
      });
    };
    return stack(field('Template', template), field('Channel', channel), field('Recipient', recipient), field('Message', body), button('Review message', review, main));
  });
}

function workload(s, details) {
  const rows = s.rows.filter((r) => s.tools.parts || r.guest);
  const ids = [...new Set(['', ...s.staff.map((p) => p.id), ...rows.map((r) => r.assigned)])];
  return stack(ids.map((id) => {
    const jobs = rows.filter((r) => r.assigned === id), minutes = jobs.reduce((n, r) => n + (r.plan?.minutes || 0), 0);
    return group((id ? nameOf(s, id) : 'Unassigned') + ' · ' + jobs.length + (s.tools.parts ? ' · ' + minutes + ' min' : ''),
      stack(jobs.map((r) => button([r.title, r.plan?.minutes && r.plan.minutes + ' min', r.plan?.required,
        r.plan?.checked && 'Checked', ...(r.plan?.parts || []).map((p) => p.quantity + ' × ' + p.name + ' · ' + p.state +
        (p.due && !p.received ? (p.due < day() ? ' · Late ' : ' · Due ') + p.due : ''))].filter(Boolean).join(' · '), () => details(r), quiet))));
  }));
}

function checklist(s, details) {
  const guests = s.rows.filter((r) => r.guest);
  const authorised = guests.some((r) => r.delivery);
  const sections = [['Unmet requests', guests.filter((r) => r.plan?.required && !r.plan.checked)],
    ['Needs a picture or retake', guests.filter((r) => r.stage !== 'covered')],
    ['Awaiting review', s.rows.filter((r) => r.stage === 'new')]];
  if (authorised) sections.push(['Delivery to check', guests.filter((r) => r.stage === 'covered' && r.delivery !== 'sent' && !r.plan?.delivered)]);
  return stack(help('The checklist updates from this event. Confirm any hand deliveries separately.'),
    sections.map(([name, rows]) => group((rows.length ? rows.length + ' · ' : '✓ ') + name,
      line(rows.map((r) => button(r.title, () => details(r), quiet))))),
    authorised ? group('Delivery tracking', stack(guests.map((r) =>
      button(r.title + ' · ' + (r.plan?.delivered ? 'Delivered by ' + r.plan.delivered.by + ' · ' + showDate(r.plan.delivered.at) : r.delivery), () => details(r), quiet)))) : help('Organisers can check delivery status in Delivery.'));
}
function planEditor(s, r, send, end) {
  return sheet(s.tools.parts ? 'Parts and time' : 'Shot requirements', (close) => {
    const p = structuredClone(r.plan || {}), items = stack();
    const minutes = input('number', p.minutes || 0, { min: 0, max: 60000 });
    const required = h('textarea', { rows: 3, maxlength: 300, value: p.required || '' });
    const checked = h('input', { type: 'checkbox', checked: p.checked });
    const delivered = r.delivery && r.stage === 'covered' && h('input', { type: 'checkbox', checked: !!p.delivered });
    const rows = [];
    const add = (part = {}) => {
      const name = input('text', part.name || '', { maxlength: 100 }), supplier = input('text', part.supplier || '', { maxlength: 100 });
      const quantity = input('number', part.quantity || 1, { min: 1 }), due = input('date', part.due || '');
      const state = choose(['needed', 'ordered', 'received'], part.state || 'needed');
      const read = () => ({ id: part.id, name: name.value, quantity: quantity.valueAsNumber, supplier: supplier.value, state: state.value, due: due.value });
      const item = group('Part', grid(field('Part name', name), field('Quantity', quantity), field('Supplier', supplier), field('Expected by', due), field('Status', state)),
        help([part.ordered && 'Ordered ' + showDate(part.ordered), part.received && 'Received ' + showDate(part.received)].filter(Boolean).join(' · ')),
        button('Remove part', () => { rows.splice(rows.indexOf(read), 1); item.remove(); }, quiet));
      rows.push(read); items.append(item);
    };
    for (const part of p.parts || []) add(part);
    return stack(s.tools.parts ? stack(field(s.tools.time, minutes), items, button('Add part', () => add()), help('Orders are recorded here. Contact suppliers directly.')) :
      stack(field('Required shots', required), field('Requirement met', checked), delivered && field('Hand delivery confirmed', delivered)),
      submit('Save plan', async () => {
        const plan = s.tools.parts ? { minutes: minutes.valueAsNumber, parts: rows.map((read) => read()) } : { required: required.value, checked: checked.checked, ...delivered && { delivered: delivered.checked } };
        if (await send('plan', { ...reference(r), plan })) { close(); end(); }
      }, main));
  });
}
function waiting(s, details) {
  const hours = new Map();
  for (const at of s.traffic.arrivals) {
    const hour = local(at).slice(11, 13) + ':00';
    hours.set(hour, (hours.get(hour) || 0) + 1);
  }
  return stack(group('Peak hours · last 7 days', help('Arrivals observed by Workshop, grouped by local hour.'),
    [...hours].sort((a, b) => b[1] - a[1]).map(([hour, count]) => line(h('strong', {}, hour), count + ' arrivals'))),
    help('Remaining times use recent calls and first waits. Low traffic can make predictions unreliable.'),
    s.traffic.status.map((p) => {
      const r = s.rows.find((r) => r.id === p.id);
      return button([r.title, r.group, r.stage === 'waiting' ? p.ahead + ' ahead' : s.stages[r.stage],
        p.minutes && 'About ' + p.minutes + ' min'].filter(Boolean).join(' · '), () => details(r));
    }));
}
function access(s, r, send, end) {
  const p = s.traffic.status.find((p) => p.id === r.id);
  if (!s.online) return help('Set a customer address in setup to share live status.');
  const data = { ...reference(r), since: r.since };
  return line(submit(p.expires ? 'Replace status QR' : 'Create status QR', async () => {
    if (p.expires && !confirm('Close the existing link and replace it?')) return;
    const result = await send('pass', data);
    if (!result) return;
    end();
    const pass = result.pass;
    sheet(r.title, () => stack(h('img', { src: pass.image, alt: 'Live status QR', class: 'qr' }),
      h('a', { href: pass.url, target: '_blank', rel: 'noreferrer' }, 'Open live status'), h('input', { value: pass.url, readonly: true }),
      help('Private to the holder. Ends when the item leaves the list or after 24 hours.')));
  }), !!p.expires && submit('Stop status link', async () => { if (await send('revokePass', data)) end(); }, quiet));
}
export function rowTools(s, r, send, end) {
  return line(s.communication.length > 0 && button('Prepare message', () => compose(s, r, send, end)),
    (s.tools?.parts || r.guest) && button(s.tools.parts ? 'Parts and time' : 'Shot requirements', () => planEditor(s, r, send, end)),
    s.tools?.waiting && access(s, r, send, end));
}
