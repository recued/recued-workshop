/** A kit can offer this short route through the same owner controls as the full setup page. */
import { button, h, icon, working } from './ui.js';
import { practice } from './practice.js';

const help = (text) => h('p', { class: 'help' }, text);
const action = (title, fn, kind = 'plain') => {
  const el = button(title, () => void working(el, fn), { kind });
  return el;
};
const issue = {
  download: 'The download stopped. Check the connection and try again.',
  integrity: 'A package did not match the expected file. Nothing was installed. Try a fresh download.',
  space: 'Free at least 1 GB on this computer and try again.',
  unpack: 'Could not unpack the scanner. Check available space and folder access.',
  test: 'The scanner could not run on this computer. You can still choose names by hand.',
};

const photoQuestions = [
  ['capture', 'How will you take photos?', [['camera', 'Professional camera'], ['phone', 'Staff phones'], ['both', 'Both']]],
  ['signup', 'How will you identify guests?', [['library', 'Use existing profile photos'], ['group', 'Name faces in photos'], ['selfie', 'Guests with a QR code and selfie'], ['staff', 'Staff by name']]],
  ['delivery', 'How will guests get their photos?', [['zip', 'ZIP per guest'], ['link', 'Private link'], ['email', 'Email a private link'], ['later', 'Decide later']]],
];
const presets = [
  ['Photographer', { capture: 'camera', signup: 'group', delivery: 'zip' }],
  ['Live event', { capture: 'both', signup: 'selfie', delivery: 'link' }],
  ['In-house', { capture: 'phone', signup: 'staff', delivery: 'later' }],
];
export const photoPlan = (saved) => Object.fromEntries(photoQuestions.map(([name, , options]) =>
  [name, options.some(([value]) => value === saved?.[name]) ? saved[name] : presets[0][1][name]]));
export const photoSummary = (plan) => photoQuestions.map(([name, , options]) => options.find(([value]) => value === plan[name])[1]);
export const photoFields = (values, changed = () => {}) => {
  const buttons = presets.map(([title, plan]) => button(title, () => { Object.assign(values, plan); refresh(); changed(values); }));
  const fields = photoQuestions.map(([name, title, options]) => h('fieldset', { class: 'plan-field' }, h('legend', {}, title),
    h('div', { class: 'plan-options' }, options.map(([value, text]) => h('label', {},
      h('input', { type: 'radio', name, value, onchange: () => { values[name] = value; refresh(); changed(values); } }), text)))));
  const refresh = () => {
    buttons.forEach((el, i) => el.setAttribute('aria-pressed', String(Object.entries(presets[i][1]).every(([k, v]) => values[k] === v))));
    for (const field of fields) for (const input of field.elements) input.checked = input.value === values[input.name];
  };
  refresh();
  return [h('div', { class: 'row plans' }, buttons), ...fields];
};

export const albumSetup = ({ state, ask, asked, refuse, load, address, people, phone, mailbox, permission, report, back }) => {
  const { guide, extras } = state, { choices, here } = guide;
  const scan = extras.find((one) => one.recipe === guide.scan), mail = extras.find((one) => one.recipe === guide.mail);
  const section = h('section', { class: 'plan', 'aria-label': 'Photo setup' });
  const call = async (path, data) => {
    const got = await asked(path, data);
    if (!got.ok) { refuse(got); return null; }
    return got;
  };
  const change = async (path, data) => { if (await call(path, data)) await load(); };
  const choose = () => {
    report({ dirty: true });
    const values = { capture: 'camera', signup: 'selfie', delivery: mail.on ? 'email' : 'link', ...choices };
    const next = action('Check my setup', () => change('/guide', values), 'main');
    section.replaceChildren(h('h2', {}, 'How will you run the event?'), help('Choose a starting point, then adjust any answer.'),
      ...photoFields(values),
      help('You’ll approve downloads, guest access and email separately. Your existing settings stay in place.'),
      h('div', { class: 'row' }, next, button('Try a practice event', practice), choices && button('Cancel', () => void load(), { kind: 'quiet' })));
  };
  if (!choices) { choose(); return { section, inspect: () => report({ dirty: true }) }; }

  const { capture, signup, delivery } = choices;
  const needsLink = signup === 'selfie' || ['link', 'email'].includes(delivery);
  const matching = signup !== 'staff' || scan.on || scan.half;
  const headline = h('strong', { role: 'status' }), rows = h('div', { class: 'plan-list' });
  const again = action('Check again', async () => {
    if (matching && !faces.stage && ['ready', 'broken'].includes(faces.result)) {
      if (!await call('/faces', { action: 'test' })) return;
    }
    await load();
  }, 'quiet');
  const title = h('div', { class: 'plan-title' }, h('h2', {}, 'Event checklist'), button('Change answers', choose, { kind: 'quiet' }));
  const summary = [({ camera: 'Camera', phone: 'Staff phones', both: 'Camera and phones' })[capture],
    ({ library: 'Existing profiles', group: 'Name faces', selfie: 'Selfie check-in', staff: 'Staff check-in' })[signup], ({ zip: 'Guest ZIPs', link: 'Private links', email: 'Email links', later: 'Delivery later' })[delivery]];
  section.replaceChildren(title, help(summary.join(' · ')), rows, h('div', { class: 'plan-title' }, headline, again));
  let status, faces = guide.faces, sender, waitingForScan = false;
  const enable = async (option) => {
    const got = await call('/extra', { recipe: option.recipe, on: true });
    if (got) await load();
    else if (rows.isConnected) permission(option.recipe);
  };
  const test = async (what, turnOn = false) => {
    if (waitingForScan) return;
    waitingForScan = true;
    let got = what ? await call('/faces', { action: what }) : { faces };
    while (got && rows.isConnected) {
      faces = got.faces;
      if (!faces.stage) break;
      draw();
      await new Promise((done) => setTimeout(done, 750));
      if (!rows.isConnected) return;
      got = await call('/faces?by_itself');
    }
    waitingForScan = false;
    if (!rows.isConnected) return;
    if (got && turnOn && !faces.error && faces.result === 'ready' && !scan.on) return enable(scan);
    if (!got) faces = { ...faces, stage: undefined, error: 'download' };
    draw();
  };
  const draw = () => {
    const items = [], checks = [];
    let todo = 0, busy = false;
    const row = (name, level, detail, ...buttons) => {
      if (level === 'need') todo++;
      if (level === 'wait') busy = true;
      const symbol = { ok: 'check', need: 'warn', wait: 'waiting', optional: 'more' }[level];
      const item = h('div', { class: `plan-line ${level}`, tabindex: '-1' }, icon(symbol), h('div', {}, h('strong', {}, name), help(detail)),
        buttons.some(Boolean) && h('div', { class: 'row' }, buttons));
      items.push(item);
      if (level !== 'optional') checks.push({ name, ready: level === 'ok', waiting: level === 'wait', help: detail, show: () => {
        section.after(back); item.focus({ preventScroll: true }); item.scrollIntoView({ block: 'center' });
      } });
    };
    const connected = status?.goes === 'ok';
    row('Recued', !status ? 'wait' : connected ? 'ok' : 'need', !status ? 'Checking the connection…' :
      connected ? 'Connected to your records.' : 'Open Recued on the event computer and check again.');
    if (capture !== 'phone') {
      const attaching = matching;
      const pick = attaching && !guide.fixed && here && action(guide.camera ? 'Change folder' : 'Choose folder', () => change('/camera', { action: 'pick' }));
      const clear = guide.camera && !guide.fixed && here && action('Disconnect', () => change('/camera', { action: 'remove' }), 'quiet');
      if (!attaching) row('Camera photos', 'ok', 'Use Import folder on the People tab. Choose names during review.', clear);
      else if (guide.camera) row('Camera folder', !status ? 'wait' : status.camera ? 'ok' : 'need',
        !status ? 'Checking the folder…' : status.camera ? `${guide.camera} · Once matching is on, use Attached folder under People.` : 'Reconnect the drive, or use Import folder on the People tab.', pick, clear);
      else row('Camera folder', 'optional', 'Optional. Choose an export folder here, or use Import folder at the event.', pick);
    }
    if (capture !== 'camera') {
      const safe = status?.away || (status?.staff === 'yes' && !state.moved);
      row('Staff phones', !status ? 'wait' : safe ? 'ok' : 'need', !status ? 'Checking the staff address…' :
        status.away ? 'Give each person a remote code and test a paired phone with Wi-Fi off.' :
        safe ? 'Test the address on a staff phone. Give each person their own sign-in code.' :
          status.staff === 'missing' ? 'Set a private HTTPS address for staff phones.' : 'We could not confirm the staff address. Check the network and try again.',
        safe ? button('Add staff', people) : button('Set up phones', phone));
    }
    if (matching) {
      const label = 'Local face matching', local = 'Matching runs here after guests agree. You approve each selection.';
      const access = `This lets everyone with the ${scan.jobs.map((id) => state.kit.jobs.find((job) => job.id === id).name).join(' or ')} role run local scans.`;
      if (faces.stage || waitingForScan) {
        const progress = faces.stage === 'download' ? `Preparing files · ${Math.floor(faces.received / faces.total * 100)}%`
          : faces.stage === 'unpack' ? 'Installing on this computer…' : 'Testing with a generated image…';
        row(label, 'wait', progress);
      } else if (faces.result === 'ready' && !faces.error) {
        row(label, scan.on ? 'ok' : 'need', scan.on ? `Test passed. ${local}` : `Test passed. ${access}`,
          !scan.on && action('Turn on matching', () => enable(scan), 'main'));
      } else {
        const size = Math.ceil(faces.total / 1_000_000);
        const source = faces.bundled ? 'Install the included scanner.' : `Download ${size} MB from GitHub and PyPI. Photos stay on this computer during matching.`;
        const why = issue[faces.error] ?? (faces.result === 'basic' ? 'The existing scanner only suggests names.' : '');
        const fallback = !here ? 'Open setup on the event computer to install.' : 'Use staff check-in and manual review on this computer.';
        row(label, 'need', [why, here && faces.supported ? source : fallback, !scan.on && here && faces.supported && access].filter(Boolean).join(' '),
          here && faces.supported && action(scan.on ? 'Install scanner' : 'Install and turn on', () => test('install', true), 'main'),
          faces.source && faces.result !== 'basic' && action('Test scanner', () => test('test')));
      }
    } else row('Staff check-in', 'ok', 'Use Add person to register a consenting guest and choose names by hand.');
    if (signup === 'group') row('Identify guests', 'ok', 'On People, add consenting guests, import photos, then choose Group faces. Review suggestions before sharing.');
    if (signup === 'library') row('People Library', 'ok', 'Open Staff Directory to prepare employees before an event. In the event, open People Library and choose who agreed to take part. To use Photo Attribution, turn on Import Recued roster under All settings.');
    if (delivery === 'zip') row('Guest ZIPs', 'ok', 'Open Delivery and preview one guest’s approved photos. You can export without a guest address.');
    if (needsLink) {
      const ok = status?.guest === 'yes' && !state.named?.on?.trouble;
      row('Guest access', !status ? 'wait' : ok ? 'ok' : 'need', !status ? 'Checking the guest address…' : ok ? 'This computer reached the guest page. Test it on mobile data before the event.'
        : !state.customer_url ? 'Set up an address for guest check-in or private links.' : 'We could not confirm this address. Try it on mobile data or check the settings.',
      button(ok ? 'View address' : 'Set up guest access', address));
    }
    if (delivery === 'email') {
      const ok = sender && mail.on;
      row('Email delivery', sender === undefined ? 'wait' : ok ? 'ok' : 'need',
        sender === undefined ? 'Checking the mailbox setting…' : !sender ? 'Choose the sending mailbox in Recued.' :
          mail.on ? 'Mailbox saved. You confirm every email.' : 'Allow organisers to send private links through your Recued mailbox. Every message needs confirmation.',
        sender !== undefined && (!sender || mail.on ? button(sender ? 'Edit mailbox' : 'Choose mailbox', mailbox) : action('Turn on email', () => enable(mail))));
    }
    rows.replaceChildren(...items);
    report({ items: checks, busy });
    headline.textContent = busy ? 'Checking your setup…' : todo ? `${todo} ${todo === 1 ? 'step' : 'steps'} left` : 'Ready for the event';
  };
  draw();
  // The section is attached by the caller. Stop following work if the owner leaves.
  const inspect = async () => {
    if (!rows.isConnected) { report({ dirty: true }); return; }
    if (faces.stage || (faces.result === 'untested' && matching)) void test(faces.stage ? null : 'test');
    if (delivery === 'email') void ask(`/ask?i=${guide.mailbox}`).then((got) => {
      if (!rows.isConnected) return;
      sender = Boolean(got.fields?.some((field) => String(field.value ?? '').trim()));
      draw();
    });
    status = await call('/readiness', {}) ?? { goes: 'unknown' };
    if (rows.isConnected) draw();
  };
  queueMicrotask(inspect);
  return { section, inspect };
};
