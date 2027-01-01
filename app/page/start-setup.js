/** Only the chosen plan reaches the regular connection and review steps. */
import { button, h } from './ui.js';
import { storefront } from '../../shared/sample/welcome.js';
import { sampleBusiness } from './sample-setup.js';
import { menuDetails } from '../../shared/sample/menu.js';
import { routes } from '../../shared/sample/blueprint.js';
import { readStyle } from '../../shared/sample/choices.js';
import { examples } from '../../shared/sample/model.js';
import { lookPreview } from './appearance.js';

const example = kit => examples.find(item => item.id === kit.id);
const help = text => h('p', { class: 'help' }, text);
const row = (...children) => h('div', { class: 'row' }, children);
const primary = (text, go) => button(text, go, { kind: 'main' });

function firstDay(kit, team, bring) {
  const tasks = [
    'Run Check readiness and resolve any warnings before opening.',
    bring && 'Open Bring your data. Preview a small file and check what will be skipped before saving.',
    team && 'Give one colleague their own sign-in. Check their device and walk through training together.',
    example(kit)?.task ?? 'Complete your first task in the staff app.',
    'Check your backup and how to recover your work.',
  ].filter(Boolean).map(text => ({ role: 'owner', text }));
  return { name: team ? 'First day with my team' : 'My first day', tasks };
}

export function welcome({ kits, current, render, first, choose }) {
  const open = (style, bring = false) => {
    const available = bring ? kits.filter(kit => kit.transfer) : kits;
    let kit = available.find(item => item.id === (style?.id ?? current().id)) ?? available[0];
    let mode = style && style.team !== 'solo' ? 'team' : 'solo';
    const details = h('div', { class: 'part' });
    const draw = () => {
      const team = mode === 'team';
      const match = style?.id === kit.id && style.team && team === (style.team !== 'solo');
      const plan = match ? { preset: style.preset } : team ? { preset: example(kit)?.preset } : {};
      const preset = kit.intro?.presets.find(item => item.id === plan.preset) ?? kit.intro?.presets[0];
      const offer = style?.id === kit.id && { name: style.name, accent: style.accent, font: 'system', spacing: 'normal', corners: 'soft' };
      const carry = h('input', { type: 'checkbox' }), keep = h('input', { type: 'checkbox' });
      const form = offer && style.form, menu = offer && style.menu;
      const rates = h('input', { type: 'checkbox' });
      details.replaceChildren(h('section', { class: 'plan' },
        h('h2', {}, example(kit)?.goal ?? kit.name),
        kit.intro?.requirement && help(kit.intro.requirement),
        mode === 'custom' ? help('Choose features, appearance and device access after connecting.') :
          [preset && h('strong', {}, preset.name), preset && help(preset.help),
            help(team ? 'Start on this computer. Your checklist covers individual sign-ins, devices and training.' :
              'Start on this computer. You can add people and phones later.')],
        bring && help('Keep your file for now. After installation, use Bring your data in setup to preview it before importing.'),
        style && help('All sample records, accounts and edits stay in practice.'),
        offer && [lookPreview(kit.design, offer), h('label', { class: 'field check' }, carry,
          h('span', {}, 'Keep this name and colour for review after installation'))],
        menu && [menuSummary(menu), h('label', { class: 'field check' }, rates, h('span', {}, 'Keep this service menu for review'))],
        form && [formSummary(form), h('label', { class: 'field check' }, keep, h('span', {}, 'Keep this form as a starting design'))],
        help('You’ll review the permissions and approve installation separately.')),
      row(button('Back', first), primary('Continue to Recued', () => choose({
        kit, plan, sampleMenu: rates.checked ? menu : undefined, sampleForm: keep.checked ? form : undefined, appearance: carry.checked ? offer : undefined, express: mode !== 'custom',
        checklist: firstDay(kit, team, bring),
      }))));
    };
    const app = h('select', { onchange: () => { kit = available[app.selectedIndex]; draw(); } },
      available.map(item => h('option', { value: item.id, selected: item === kit }, item.name)));
    draw();
    render(0, bring ? 'Bring my existing data' : 'Start my own business', 'Choose what fits today. You can make changes later.',
      h('label', { class: 'field' }, h('span', {}, 'Which app?'), app),
      h('div', { class: 'plan-options' }, [['solo', 'Just me'], ['team', 'My team'], ['custom', 'Customize everything']].map(([id, label]) =>
        h('label', {}, h('input', { type: 'radio', name: 'path', value: id, checked: mode === id,
          onchange: () => { mode = id; draw(); } }), label))), details);
  };
  const error = h('p', { class: 'help', role: 'alert' });
  let request = 0;
  const file = h('input', { type: 'file', accept: '.json,application/json', onchange: async () => {
    const id = ++request, item = file.files[0];
    file.value = ''; error.textContent = '';
    if (!item) return;
    try {
      const style = readStyle(item.size <= 8192 ? await item.text() : '', kits);
      if (file.isConnected && id === request) open(style);
    } catch { if (id === request) error.textContent = 'Choose a Workshop style file saved from the demo. Import business records separately after setup.'; }
  } });
  return h('section', { class: 'plan workshop-welcome' },
    h('div', { class: 'welcome-intro' }, h('div', { class: 'part' }, h('h2', {}, 'New to Workshop?'),
      help('Start with a sample business. Try a task, switch roles or reset at any time. No connection needed.'),
      row(button('Explore a sample business', () => sampleBusiness(undefined, open), { kind: 'main', icon: 'play' }))), storefront()),
    row(button('Start my own business', () => open(), { icon: 'office' }),
      kits.some(kit => kit.transfer) && button('Bring my existing data', () => open(undefined, true), { icon: 'table' })),
    h('details', {}, h('summary', {}, 'Open demo style'), h('label', { class: 'field' },
      h('span', {}, 'Preview a saved demo name and colour or setup plan'), file), error));
}

export const formSummary = (form, remove) => form && h('section', { class: 'plan' },
  h('h3', {}, form.name), h('p', {}, form.term + ' · ' + form.question),
  help(form.service + ' · Reference price CAD ' + form.price + ' · ' + routes[form.workflow]),
  help('This adds a starting design to Documents. The price and steps are editable instructions. No access, billing or automatic actions are enabled.'),
  remove && button('Remove starting design', remove));

export const menuSummary = (menu, remove) => menu && h('section', { class: 'plan' },
  h('h3', {}, 'Service menu · CAD'), help(menuDetails(menu)),
  menu.services.map(s => h('p', {}, s.name + ' · ' + s.minutes + ' min · CAD ' + s.price)),
  help('A private starting point for Pricing rules. You decide later whether to publish to staff.'),
  remove && button('Remove service menu', remove));
