/** The first run uses the same plans as the owner's settings. The guide
 *  waits for an explicit connection before asking Recued for anything. */
import { button, group, h, icon, working } from './ui.js';
import { appearanceFields, lookPreview } from './appearance.js';
import { connectRecued } from './recued-setup.js';
import { welcome, formSummary, menuSummary } from './start-setup.js';
import { practice, rehearse } from './practice.js';
import { practiceResults } from './results-setup.js';
import { businessFields } from './onboarding.js';
import { photoFields, photoPlan, photoSummary } from './album-setup.js';
import { chooseTemplate, templateSummary } from './templates-setup.js';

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

export const installGuide = ({ state, apps, show, fold, maintenance, ask, poll, codeForm, reason, refuse, review, install, retry, finishLater }) => {
  const { kits } = state, savedDraft = read();
  const draft = kits.some((k) => k.id === savedDraft.id) ? savedDraft : {};
  let resume = state.recued.resume, express = false;
  let kit = kits.find((k) => k.id === (retry?.kit ?? draft.id ?? resume?.kit)) ?? kits[0];
  const previous = retry?.setup;
  const savedHere = resume?.kit === kit.id ? resume : undefined;
  let plan = planOf(kit, previous?.plan ?? draft.plan ?? savedHere?.plan);
  let appearance = previous?.appearance ?? savedHere?.appearance;
  let sampleMenu = previous?.sampleMenu ?? savedHere?.sampleMenu;
  let sampleForm = previous?.sampleForm ?? savedHere?.sampleForm;
  let checklist = previous?.checklist ?? savedHere?.checklist;
  let phones = previous ? !!previous.network : draft.phones === true;
  let start = previous?.start ?? draft.start ?? savedHere?.start ?? true;
  let stage = retry ? 1 : [1, 2, 3].includes(draft.stage) ? draft.stage : 0;
  let saving = Promise.resolve(true), timer;
  const savedNote = h('p', { class: 'help', role: 'status' });
  // Serialize saves so a slow response cannot replace a newer selection.
  // No network permissions, pairing details or approval survive a new session.
  const checkpoint = () => {
    clearTimeout(timer);
    if (!state.maintenance || !stage || state.recued.installer?.running) return saving;
    const draft = { kit: kit.id, plan: { ...plan }, appearance, checklist, sampleMenu, sampleForm, start };
    savedNote.textContent = 'Saving your choices…';
    saving = saving.then(async () => {
      const got = await poll('/progress', { draft });
      if (got.ok) resume = draft;
      savedNote.textContent = got.ok ? 'Choices saved on this computer for 30 days. Reopen setup to continue.'
        : 'Could not save your choices. Keep this tab open and try saving again.';
      return got.ok;
    });
    return saving;
  };
  const remember = () => {
    try { sessionStorage.setItem(saved, JSON.stringify({ id: kit.id, stage, plan, phones, start })); } catch { /* in memory until reload */ }
    if (stage > 1) { clearTimeout(timer); timer = setTimeout(checkpoint, 250); }
  };
  const later = () => state.maintenance && button('Save and finish later', (event) => working(event.currentTarget, async () => {
    if (await checkpoint()) await finishLater();
  }), { kind: 'quiet' });
  const render = (at, title, subtitle, ...inside) => {
    stage = at;
    remember();
    if (stage > 1) void checkpoint();
    const heading = h('h1', { tabindex: '-1' }, title);
    show(setupSteps(stage), heading, h('p', { class: 'lead' }, subtitle), ...inside);
    heading.parentElement.scrollTop = 0;
    heading.focus({ preventScroll: true });
  };
  const first = () => {
    express = false;
    clearTimeout(timer);
    const actions = h('div', { class: 'part' });
    const draw = () => {
      const demo = kit.intro?.practice;
      const browse = async () => {
        const item = await chooseTemplate({ kit, plan, list: checklist, design: { ...kit.design, ...appearance },
          ask: poll, reason, refuse });
        if (!item) return;
        if (resume && resume.kit !== kit.id && !window.confirm('Replace the saved setup choices for the other app with this template?')) return;
        plan = planOf(kit, item.plan);
        sampleMenu = sampleForm = undefined;
        checklist = { name: item.name, tasks: item.tasks };
        if (item.style) appearance = { name: appearance?.name ?? kit.design.name, ...item.style };
        phones = false;
        connect();
        void checkpoint();
      };
      const tryNow = async () => {
        const result = await (demo ? rehearse(demo, true) : practice(true));
        if (result?.preset) plan = planOf(kit, { ...plan, preset: result.preset });
        if (result === 'setup' || result?.preset) connect();
      };
      actions.replaceChildren(kit.intro?.requirement ? help(kit.intro.requirement) : '', row(primary(`Set up ${kit.name}`, connect),
        (demo || kit.practice) && button(demo?.label ?? 'Try a practice event', tryNow, { icon: demo ? 'play' : 'camera' }),
        kit.exampleResults && button('Try marketing results', () => practiceResults(kit.exampleResults)),
        state.maintenance && (demo || kit.practice) && button('Setup templates', browse)),
      (demo || kit.practice) ? help('Practice uses sample data. You can try it without Recued, and nothing is saved or sent.') : '');
    };
    const cards = kits.map((item) => h('label', { class: 'pick-kit' },
      h('input', { type: 'radio', name: 'kit', value: item.id, checked: item.id === kit.id, onchange: () => {
        kit = item; plan = planOf(kit); appearance = undefined; checklist = sampleMenu = sampleForm = undefined; remember(); draw();
      } }), h('span', {}, h('strong', {}, item.name), h('span', { class: 'help' }, item.for))));
    draw();
    const earlier = kits.find((k) => k.id === resume?.kit);
    const restore = () => {
      kit = earlier; plan = planOf(kit, resume.plan); appearance = resume.appearance; checklist = resume.checklist; sampleMenu = resume.sampleMenu; sampleForm = resume.sampleForm;
      start = resume.start; phones = false;
      connect();
    };
    const discard = async () => {
      await saving;
      const got = await ask('/progress', { draft: null });
      if (!got.ok) { refuse(got); return; }
      resume = undefined; appearance = undefined; checklist = sampleMenu = sampleForm = undefined; phones = false; start = true; plan = planOf(kit); forgetGuide(); first();
    };
    render(0, apps ? 'Add ' + kit.name : 'Choose your app', apps ?
      'This app will use your existing Recued and start with Workshop. Give staff their own access after setup.' :
      'Try a practice session or set up your own business.',
      apps && row(apps),
      earlier && h('section', { class: 'plan' }, h('h2', {}, 'Continue setting up ' + earlier.name),
        h('p', {}, summary(earlier, planOf(earlier, resume.plan)).join(' · ')),
        resume.checklist && help('Template · ', resume.checklist.name),
        help('Your choices are saved here. Reconnect to Recued and review access before installing.'),
        row(primary('Resume setup', restore), button('Forget saved choices', discard))),
      !apps && welcome({ kits, current: () => kit, render, first, choose: next => {
        if (resume && !window.confirm('Replace your saved setup choices with this new plan?')) return;
        kit = next.kit; plan = planOf(kit, next.plan); phones = start = false;
        appearance = next.appearance; checklist = next.checklist; sampleMenu = next.sampleMenu; sampleForm = next.sampleForm; express = next.express;
        connect();
      } }),
      apps ? help(kit.for) : group('Available apps', h('div', { class: 'kits' }, cards)), actions, maintenance());
  };
  const connect = () => connectRecued({ state, name: kit.name, render, first, preferences, ask, poll, codeForm, reason, refuse, fold, checkpoint });
  const preferences = () => {
    if (express) {
      render(2, 'Start with ' + kit.name, 'Connected to your Recued. Check your starting choices.',
        h('section', { class: 'plan' }, h('h2', {}, summary(kit, plan).join(' · ')),
          help('This computer only. Start manually. Staff sign-ins and optional features need separate approval.'),
          appearance && lookPreview(kit.design, appearance), appearance && help('Review your appearance again before applying it.')),
        menuSummary(sampleMenu, () => { sampleMenu = undefined; preferences(); }),
        formSummary(sampleForm, () => { sampleForm = undefined; preferences(); }), templateSummary(kit, checklist),
        row(button('Back', connect), button('Change preferences', () => { express = false; preferences(); }),
          primary('Review installation', confirm), later()), savedNote);
      return;
    }
    const update = (value) => { plan = value; remember(); };
    const custom = h('div', { class: 'slot' });
    const design = () => {
      const editor = appearanceFields(kit.design, appearance, (choice) => { appearance = choice; remember(); });
      const use = h('input', { type: 'checkbox', checked: !!appearance, onchange: () => {
        appearance = use.checked ? editor.value() : undefined; design(); remember();
      } });
      custom.replaceChildren(h('section', { class: 'plan' }, h('h2', {}, 'Make it yours'),
        state.apps?.design && row(button('Use business profile', () => {
          const { name, accent } = state.apps.design;
          appearance = { ...editor.value(), name, accent };
          design(); remember();
        }), help('Preview the name and colour of ' + state.apps.design.name + '. You can add the logo later.')),
        h('label', { class: 'field check' }, use, h('span', {}, 'Customize the name and appearance')),
        ...(appearance ? [...editor.fields, help('Your design stays on this computer until you apply it in the setup assistant.')] :
          [help('Keep the current design. You can change it and add a logo after installation.')])));
    };
    design();
    if (!state.network) phones = false;
    const access = (label, allow) => h('label', {}, h('input', { type: 'radio', name: 'access', checked: phones === allow,
      onchange: () => { phones = allow; remember(); } }), label);
    render(2, 'Choose how you work', `Connected to your Recued. These choices shape your ${kit.name} checklist. You can change them later.`,
      (kit.practice || kit.intro) && h('section', { class: 'plan' }, h('h2', {}, kit.practice ? 'How will you run the event?' : kit.name),
        kit.practice ? photoFields(plan, update) : businessFields(kit.intro, plan, update).fields,
        help('You’ll approve optional features and staff access separately.')),
      menuSummary(sampleMenu, () => { sampleMenu = undefined; preferences(); }),
      formSummary(sampleForm, () => { sampleForm = undefined; preferences(); }),
      templateSummary(kit, checklist, () => { checklist = undefined; preferences(); }),
      custom, h('section', { class: 'plan' }, h('h2', {}, 'Where will you use the app?'),
        state.network ? h('div', { class: 'plan-options' }, access('This computer only', false), access('Staff phones on this network', true)) :
          h('p', {}, 'Only this computer is available. You can connect phones later.'),
        state.network && help('Use phones only on a trusted staff network. Traffic on this connection is unencrypted. You can add a secure address later.'),
        state.by_itself && h('label', { class: 'field check' }, h('input', { type: 'checkbox', checked: start, onchange: (e) => {
          start = e.target.checked; remember();
        } }), h('span', {}, 'Start Workshop when I sign in'))),
      row(button('Back', () => { void checkpoint(); connect(); }), primary('Review installation', confirm), later()), savedNote);
  };
  const confirm = () => {
    const setup = { recued: state.recued.url, plan, network: phones ? state.network : null, start: !!state.by_itself && start, appearance, checklist, sampleMenu, sampleForm };
    const checks = h('section', { class: 'plan install-checks', 'aria-label': 'Installation checks', 'aria-live': 'polite' });
    const actions = h('div', { class: 'go row' });
    const run = async () => {
      checks.dataset.state = 'busy';
      checks.replaceChildren(h('h2', {}, icon('waiting'), 'Checking before installation…'), help('Checking this computer, access and the required packs in Recued. No keys are being created.'));
      actions.replaceChildren(button('Back', preferences));
      await saving;
      if (!checks.isConnected) return;
      const got = await poll('/review-install', { kit: kit.id, setup });
      if (!checks.isConnected) return;
      if (got.why === 'closed') { refuse(got); return; }
      if (!got.review) {
        const why = got.problem ?? got;
        if (got.blocked === 'connection') {
          state.recued.connected = false;
          state.recued.checked = false;
        }
        const explain = got.blocked === 'connection' ? 'Reconnect to Recued before you continue.'
          : got.blocked === 'packs' && why.why === 'pack' ? 'Recued could not check the required packs. Check your internet connection and try again.' : reason(why);
        checks.dataset.state = 'blocked';
        checks.replaceChildren(h('h2', {}, icon('warn'), 'One thing needs attention'),
          h('p', { class: 'banner warning', role: 'alert' }, icon('warn'), h('span', {}, explain)),
          row(got.blocked === 'connection' ? primary('Reconnect to Recued', connect) : primary('Run checks again', run),
            got.blocked === 'network' && button('Use this computer only', () => { phones = false; confirm(); }),
            got.blocked === 'startup' && button('Start manually instead', () => { start = false; confirm(); }),
            button('Change preferences', preferences)));
        actions.append(later());
        return;
      }
      checks.dataset.state = 'ready';
      checks.replaceChildren(h('h2', {}, icon('check'), 'Installation checks passed'),
        h('ul', { class: 'install-ticks' }, ['Recued connected', 'Storage checked', 'Access choices checked', 'Required packs checked']
          .map(label => h('li', {}, icon('check'), label))),
        row(button('Run checks again', run, { kind: 'quiet' })));
      const go = primary(`Install ${kit.name}`, async () => {
        await saving;
        await install(go, { kit: kit.id, setup, review: got.review });
      });
      actions.append(go, later());
    };
    render(3, `Review ${kit.name}`, 'Check the choices and permissions below before installing.',
      h('section', { class: 'plan' }, h('h2', {}, summary(kit, plan).join(' · ')),
        h('p', {}, setup.network ? 'Staff phones on this network' : 'This computer only',
          state.by_itself && (setup.start ? ' · Starts at sign-in' : ' · Start manually')),
        help('Connected to your Recued at ', setup.recued)),
      h('section', { class: 'plan' }, h('h2', {}, 'What carries over'),
        h('ul', { class: 'install-ticks' }, ['Starting preferences', checklist && 'First-day checklist',
          appearance && 'Appearance for review', sampleForm && 'Starting form', sampleMenu && 'Private service menu']
          .filter(Boolean).map(label => h('li', {}, icon('check'), label))),
        h('div', { class: 'install-keep' }, h('strong', {}, 'Stays in practice'),
          help('Sample people, work, file previews, answers and practice codes stay behind. Existing Recued records stay in place.')),
        h('div', { class: 'install-keep' }, h('strong', {}, 'Your approval'),
          help('Review the allowed actions below. Installing confirms those permissions. Extra staff, remote access and publishing designs or prices are separate choices.')),
        help('After installation, use Go live in Setup assistant to test a device and guide your first real task.')),
      appearance && h('section', { class: 'plan' }, h('h2', {}, 'Appearance to review after installation'),
        lookPreview(kit.design, appearance), help('Your current design stays in place until you choose Apply appearance.')),
      menuSummary(sampleMenu), formSummary(sampleForm), templateSummary(kit, checklist), checks, review(kit, setup), actions, savedNote);
    void run();
  };
  if (state.recued.installer?.running || (stage > 1 && !state.recued.checked)) stage = 1;
  [first, connect, preferences, confirm][stage]();
};
