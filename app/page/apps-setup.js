/** The owner can switch setup without stopping anyone's shift. Staff links
 * go straight to the app, using only that browser's normal sign-in. */
import { button, h, sheet, working } from './ui.js';

const help = text => h('p', { class: 'help' }, text);
const row = (...children) => h('div', { class: 'row' }, children);
const status = { running: 'Running', check: 'Running · Check Recued', resume: 'Setup started',
  busy: 'Setup in progress', retry: 'Needs attention', failed: 'Could not start' };

export function staffLink(item) {
  return h('a', { class: 'button plain', href: 'http://127.0.0.1:' + item.port + '/', target: '_blank',
    rel: 'noopener noreferrer', 'aria-label': 'Open ' + item.name + ' staff app' }, 'Open staff app');
}

export const appAction = state => state === 'available' ? 'Add' : state === 'resume' ? 'Continue' :
  state === 'failed' || state === 'retry' ? 'Retry' : 'Manage';

export function workshopApps({ ask, reason, refuse }) {
  const show = async () => {
    let opening = false;
    await sheet('Workshop apps', close => {
      const list = h('div', { class: 'app-choices' });
      const message = h('p', { role: 'status', class: 'help' });
      const failed = result => {
        if (result.why === 'closed') { close(); refuse(result); return; }
        message.textContent = reason(result);
        message.scrollIntoView({ block: 'nearest' });
      };
      const open = async item => {
        if (opening) return;
        opening = true;
        list.inert = true;
        message.textContent = 'Opening ' + item.name + '…';
        const got = await ask('/apps', { action: 'open', id: item.id });
        if (got.ok) { location.replace(got.link); return; }
        list.inert = false;
        opening = false;
        failed(got);
      };
      const card = item => {
        const { name, state, current, first, port } = item;
        const action = appAction(state);
        return h('section', { class: 'app-choice' },
          h('h3', {}, name), item.business && help(item.business),
          state === 'available' ? help(item.description) :
            help([current && 'Current setup', status[state], first && 'Manages startup'].filter(Boolean).join(' · ')),
          item.message && h('p', { class: 'banner warning' }, item.message),
          row(current ? button('Return to setup', () => close(), { kind: 'quiet' }) :
            state !== 'busy' && button(action + ' ' + name, () => open(item), { kind: state === 'available' ? 'plain' : 'main' }),
          port && staffLink(item)));
      };
      const load = async () => {
        if (opening) return;
        message.textContent = 'Checking apps…';
        const got = await ask('/apps', { action: 'list' });
        if (!list.isConnected) return;
        if (!got.ok) { failed(got); return; }
        message.textContent = '';
        const cards = items => h('div', { class: 'app-cards' }, items.map(card));
        const available = got.apps.filter(a => a.state === 'available');
        const installed = got.apps.filter(a => a.state !== 'available').sort((a, b) => Number(b.current) - Number(a.current));
        list.replaceChildren(cards(installed),
          ...(available.length ? [h('h3', {}, 'Add another app'), cards(available)] : []));
      };
      const refresh = button('Refresh apps', () => working(refresh, load));
      void load();
      return h('div', { class: 'app-choices' },
        help('All apps start and stop together. Each has its own staff sign-in, links and Workshop backup.'),
        help('Changing setup closes this setup session and its unused pairing code. Staff can keep working.'),
        message, list, row(refresh));
    }, { wide: true, canDismiss: () => !opening });
  };
  return button('Workshop apps', show);
}
