/** The first run uses the same plans as the owner's settings. The guide
 *  waits for an explicit connection before asking Recued for anything. */
import { button, group, h, icon, working } from './ui.js';
import { practice, rehearse } from './practice.js';
import { businessFields } from './onboarding.js';
import { photoFields, photoPlan, photoSummary } from './album-setup.js';

const stages = ['App', 'Recued', 'Preferences', 'Install', 'Open'];
export const setupSteps = (current) => h('ol', { class: 'setup-steps', 'aria-label': 'Workshop setup' },
  stages.map((label, index) => h('li', { class: index < current ? 'done' : '', 'aria-current': index === current ? 'step' : undefined },
    h('span', {}, index < current ? icon('check') : String(index + 1)), label)));

// A reload can recover non-secret choices while the original setup session is live.
// Never keep a Recued address, a code, or anything typed in the connection form.
const saved = 'workshop.install';
export const forgetGuide = () => { try { sessionStorage.removeItem(saved); } catch { /* optional */ } };
const read = () => { try { return JSON.parse(sessionStorage.getItem(saved)) ?? {}; } catch { return {}; } };
const planOf = (kit, plan) => {
  if (kit.practice) return photoPlan(plan);
  if (!kit.intro) return null;
  const { presets, options } = kit.intro;
  return { preset: (presets.find((p) => p.id === plan?.preset) ?? presets[0]).id,
    options: options.filter((o) => Array.isArray(plan?.options) && plan.options.includes(o.id)).map((o) => o.id) };
};
const summary = (kit, plan) => kit.practice ? photoSummary(plan) : !kit.intro ? [kit.name] : [
  kit.intro.presets.find((p) => p.id === plan.preset).name, ...kit.intro.options.filter((o) => plan.options.includes(o.id)).map((o) => o.name),
];
const help = (...text) => h('p', { class: 'help' }, text);
const row = (...inside) => h('div', { class: 'row' }, inside);
const primary = (title, action) => button(title, action, { kind: 'main' });

export const installGuide = ({ state, show, fold, maintenance, ask, codeForm, reason, refuse, review, install, retry }) => {
  const { kits } = state, savedDraft = read();
  const draft = kits.some((k) => k.id === savedDraft.id) ? savedDraft : {};
  let kit = kits.find((k) => k.id === (retry?.kit ?? draft.id)) ?? kits[0];
  const previous = retry?.setup;
  let plan = planOf(kit, previous?.plan ?? draft.plan);
  let phones = previous ? !!previous.network : draft.phones === true;
  let start = previous?.start ?? (draft.start !== false);
  let stage = retry ? 1 : [1, 2, 3].includes(draft.stage) ? draft.stage : 0;
  const remember = () => {
    try { sessionStorage.setItem(saved, JSON.stringify({ id: kit.id, stage, plan, phones, start })); } catch { /* in memory until reload */ }
  };
  const render = (at, title, subtitle, ...inside) => {
    stage = at;
    remember();
    const heading = h('h1', { tabindex: '-1' }, title);
    show(setupSteps(stage), heading, h('p', { class: 'lead' }, subtitle), ...inside);
    heading.parentElement.scrollTop = 0;
    heading.focus({ preventScroll: true });
  };
  const first = () => {
    const actions = h('div', { class: 'part' });
    const draw = () => {
      const demo = kit.intro?.practice;
      const tryNow = async () => {
        const result = await (demo ? rehearse(demo, true) : practice(true));
        if (result?.preset) plan = planOf(kit, { ...plan, preset: result.preset });
        if (result === 'setup' || result?.preset) connect();
      };
      actions.replaceChildren(row(primary(`Set up ${kit.name}`, connect),
        (demo || kit.practice) && button(demo?.label ?? 'Try a practice event', tryNow, { icon: demo ? 'play' : 'camera' })),
      (demo || kit.practice) ? help('Practice uses sample data. You can try it without Recued, and nothing is saved or sent.') : '');
    };
    const cards = kits.map((item) => h('label', { class: 'pick-kit' },
      h('input', { type: 'radio', name: 'kit', value: item.id, checked: item.id === kit.id, onchange: () => {
        kit = item; plan = planOf(kit); remember(); draw();
      } }), h('span', {}, h('strong', {}, item.name), h('span', { class: 'help' }, item.for))));
    draw();
    render(0, 'Choose your app', 'Try a practice session or set up your own business.', group('Available apps', h('div', { class: 'kits' }, cards)), actions, maintenance());
  };
  const connect = () => {
    const { here, connected, url } = state.recued;
    const message = h('div', { class: 'slot' });
    const checked = (got) => { Object.assign(state, got); preferences(); };
    const failed = (got) => {
      if (got.why === 'closed') { refuse(got); return; }
      message.replaceChildren(h('p', { class: 'banner danger', role: 'alert' }, icon('warn'), h('span', {}, reason(got))));
      message.scrollIntoView({ block: 'nearest' });
    };
    const check = primary(connected ? 'Continue' : here ? 'Check Recued' : 'Check again', () => working(check, async () => {
      message.replaceChildren(h('p', { role: 'status' }, 'Checking Recued…'));
      const got = await ask('/check-recued', {});
      if (got.ok) checked(got); else failed(got);
    }));
    const other = fold('Recued runs on another computer', 'Or use a pairing code from this computer.',
      () => codeForm('Connect', '/check-recued', checked, { failed, request: ask }));
    const reconnect = url && !connected && !url.startsWith('http://127.0.0.1:');
    if (reconnect) other.open = true;
    render(1, 'Connect to Recued', `${kit.name} keeps your business records in your own Recued.`,
      h('section', { class: 'plan' },
        h('h2', {}, connected ? 'Connected to your Recued' : reconnect ? 'Reconnect to your Recued' : here ? 'Recued found on this computer' : 'Get Recued for this computer'),
        connected || reconnect ? h('p', {}, url) : !here ? h('p', {}, 'Open ', h('a', { href: 'https://recued.com', target: '_blank', rel: 'noopener noreferrer' }, 'recued.com'),
          ', install Recued, then return to this tab. Workshop will look again when you’re ready.') : null,
        !connected && !reconnect && help('Start Recued 26.12.26 or newer. If this is your first time, finish setup in Recued and keep your 24 recovery words safe. Never enter them here.'),
        help('Checking connects Workshop temporarily as the owner. You’ll review the app and its permissions before installing.'),
        row(button('Back', first), !reconnect && check)),
      other, message);
  };
  const preferences = () => {
    const update = (value) => { plan = value; remember(); };
    if (!state.network) phones = false;
    const access = (label, allow) => h('label', {}, h('input', { type: 'radio', name: 'access', checked: phones === allow,
      onchange: () => { phones = allow; remember(); } }), label);
    render(2, 'Choose how you work', `Connected to your Recued. These choices shape your ${kit.name} checklist. You can change them later.`,
      (kit.practice || kit.intro) && h('section', { class: 'plan' }, h('h2', {}, kit.practice ? 'How will you run the event?' : kit.name),
        kit.practice ? photoFields(plan, update) : businessFields(kit.intro, plan, update).fields,
        help('You’ll approve optional features and staff access separately.')),
      h('section', { class: 'plan' }, h('h2', {}, 'Where will you use the app?'),
        state.network ? h('div', { class: 'plan-options' }, access('This computer only', false), access('Staff phones on this network', true)) :
          h('p', {}, 'Only this computer is available. You can connect phones later.'),
        state.network && help('Use phones only on a trusted staff network. Traffic on this connection is unencrypted. You can add a secure address later.'),
        state.by_itself && h('label', { class: 'field check' }, h('input', { type: 'checkbox', checked: start, onchange: (e) => {
          start = e.target.checked; remember();
        } }), h('span', {}, 'Start Workshop when I sign in'))),
      row(button('Back', connect), primary('Review installation', confirm)));
  };
  const confirm = () => {
    const setup = { recued: state.recued.url, plan, network: phones ? state.network : null, start: !!state.by_itself && start };
    const go = primary(`Install ${kit.name}`, () => install(go, { kit: kit.id, setup }));
    render(3, `Review ${kit.name}`, 'Check the choices and permissions below before installing.',
      h('section', { class: 'plan' }, h('h2', {}, summary(kit, plan).join(' · ')),
        h('p', {}, setup.network ? 'Staff phones on this network' : 'This computer only',
          state.by_itself && (setup.start ? ' · Starts at sign-in' : ' · Start manually')),
        help('Connected to your Recued at ', setup.recued)),
      review(kit, setup), h('div', { class: 'go row' }, button('Back', preferences), go));
  };
  if (stage > 1 && !state.recued.checked) stage = 1;
  [first, connect, preferences, confirm][stage]();
};
