/** The Recued step of the setup guide. Downloading, connecting and installing
 * the business app are separate choices. Only render a first code in this tab. */
import { button, copyText, h, icon, note, working } from './ui.js';

const label = {
  prepare: 'Checking this computer', manifest: 'Checking the signed release',
  server: 'Downloading Recued', database: 'Downloading the database library', webclient: 'Downloading the browser app',
  verify: 'Checking the downloaded files', test: 'Testing Recued', start: 'Starting Recued',
};
const problem = {
  port: 'Something is already running at Recued’s address. If that’s your Recued, use its pairing code below.',
  existing: 'Recued files already exist. Workshop left them in place. Check your existing installation.',
  space: 'Free at least 512 MB of space on this computer and try again.',
  integrity: 'Workshop could not verify this release. Nothing was installed. Check the date on this computer and try again.',
  download: 'The download did not finish. Check your internet connection and try again.',
  prepare: 'Workshop could not create the installation folder. Check your account’s permissions.',
  verify: 'Workshop could not unpack the download. Check your free space and folder permissions.',
  test: 'Recued did not pass its startup test. Nothing was installed. Try the installer from recued.com.',
  place: 'Recued passed its test, but this computer did not let Workshop put it in its folder. Nothing was installed. Try again in a minute.',
  start: 'Recued is installed but did not answer. Check for a prompt on this computer and try starting it again.',
};
const help = (...text) => h('p', { class: 'help' }, text);
const row = (...inside) => h('div', { class: 'row' }, inside);
const link = (href, title, kind) => h('a', { href, target: '_blank', rel: 'noopener noreferrer', class: kind }, title);
const action = (title, task, kind = 'main') => {
  const go = button(title, () => working(go, task), { kind });
  return go;
};
const warning = (text) => h('p', { class: 'banner danger', role: 'alert' }, icon('warn'), h('span', {}, text));
const mb = (n) => (n / 1048576).toFixed(1) + ' MB';

function localDetails({ state, address, installed, version } = {}) {
  const status = { running: 'Running', unreachable: 'Not responding', inactive: 'No running server detected',
    changed: 'Server changed during the check' }[state] ?? 'Couldn’t verify';
  const detail = (title, value) => h('div', {}, h('dt', {}, title), h('dd', {}, value));
  const live = state === 'running';
  return h('dl', { class: 'local-recued' },
    detail('Status', h('span', { class: live ? 'online' : '' }, live && icon('check'), status)),
    state !== 'changed' && detail(live ? 'Local address' : 'Address to check', address ?? 'Not available'),
    live && detail('Running version', version ?? 'Not reported'),
    (!live || installed && version !== installed) && detail('Installed version', installed ?? 'Not reported'));
}

export const connectRecued = ({ state, name, render, first, preferences, ask, poll, codeForm, reason, refuse, fold, checkpoint }) => {
  const message = h('div', { class: 'slot' });
  const failed = (got) => {
    if (got.why === 'closed') { refuse(got); return; }
    message.replaceChildren(warning(reason(got)));
    message.scrollIntoView({ block: 'nearest' });
  };
  const checked = (got) => {
    if (got.firstPair) { pair(got.firstPair); return; }
    Object.assign(state, got);
    preferences();
  };
  const check = async (expected) => {
    message.replaceChildren(h('p', { role: 'status' }, 'Checking Recued…'));
    await checkpoint();
    const got = await ask('/check-recued', { expected });
    if (got.ok) checked(got); else failed(got);
  };
  const pair = ({ code, url }) => {
    message.replaceChildren();
    // Only a fresh copy installed here is known to include the local web app.
    const href = state.recued.installer?.managed ? url + '/webclient/' : 'https://app.recued.com/pair';
    const copy = (label, text) => action('Copy ' + label, async () => {
      if (await copyText(text)) note('Copied', 'success');
      else note('Select the ' + label + ' and copy it.', 'danger');
    }, 'plain');
    render(1, 'Pair your first device', 'You need to set up your own access to Recued before Workshop can connect.',
      h('section', { class: 'plan' },
        h('h2', {}, '1. Open Recued and fill in Server details'),
        row(h('span', {}, url), copy('address', url)),
        row(h('strong', { class: 'pair-code' }, code), copy('code', code)),
        row(link(href, 'Open Recued', 'button main'), help('Opens a new tab. Use this code only in Recued.')),
        h('h2', {}, '2. Save your 24 recovery words'),
        h('p', {}, 'For a new business, choose ', h('strong', {}, 'Create a recovery key'), ' in Recued and generate one. Keep the 24 words Recued shows you somewhere safe. Confirm them in Recued and select ', h('strong', {}, 'Pair this browser'), '. Never type them into Workshop.'),
        help('Checking again replaces any unused code.'),
        row(button('Back', connect), action('I’ve finished pairing', check))),
      message);
  };
  const watch = (initial) => {
    const title = h('h2', { role: 'status' }), progress = h('progress', { 'aria-label': 'Download progress' });
    const detail = help(), stop = action('Cancel download', async () => {
      const got = await ask('/recued-install/cancel', {});
      if (!got.ok) failed(got);
    }, 'plain');
    render(1, 'Installing Recued', 'Leave Workshop running while it checks and installs Recued.',
      h('section', { class: 'plan' }, title, progress, detail, row(stop)), message);
    const draw = (item) => {
      const next = label[item.step] ?? 'Finishing';
      if (title.textContent !== next) title.textContent = next;
      if (item.size > 0) { progress.max = item.size; progress.value = item.received; }
      else progress.removeAttribute('value');
      detail.textContent = [item.version && 'Recued ' + item.version,
        item.received && mb(item.received) + (item.size ? ' of ' + mb(item.size) : '')].filter(Boolean).join(' · ');
      stop.hidden = !item.cancellable;
    };
    const update = async () => {
      if (!title.isConnected) return;
      const got = await poll('/recued-install?by_itself');
      if (!title.isConnected) return;
      if (!got.ok) {
        failed(got);
        if (got.why !== 'closed') message.append(button('Check progress', () => { message.replaceChildren(); void update(); }));
        return;
      }
      if (!got.installer.running) {
        Object.assign(state.recued, { installer: got.installer, here: got.here });
        connect();
        return;
      }
      draw(got.installer);
      setTimeout(update, 750);
    };
    draw(initial);
    setTimeout(update, 500);
  };
  const download = async () => {
    await checkpoint();
    const got = await ask('/recued-install', { confirmed: true });
    if (got.ok) watch(got.installer); else failed(got);
  };
  const lookAgain = async () => {
    const got = await ask('');
    if (!got.ok) { failed(got); return; }
    state.recued = got.recued;
    if (got.recued.here || got.recued.installer?.existing || got.recued.installer?.managed) connect();
    else failed({ why: 'missing' });
  };
  const existing = (other) => {
    const detail = h('div', { role: 'status', 'aria-live': 'polite' });
    const back = button('Back', first), buttons = row(back);
    const title = h('h2', {}, 'Recued on this computer');
    const refresh = async () => {
      message.replaceChildren();
      detail.replaceChildren(help('Checking this computer…'));
      buttons.replaceChildren(back);
      const got = state.recued.installer ? await poll('/recued-local?by_itself') : { ok: true, here: state.recued.here };
      if (!detail.isConnected) return;
      if (!got.ok) {
        detail.replaceChildren();
        failed(got);
        buttons.append(action('Refresh status', refresh));
        return;
      }
      const { local, here, installer } = got;
      const live = local?.state === 'running';
      const changed = local?.state === 'changed';
      const start = installer?.managed && !live && !changed;
      const canUse = here && !changed && !start && !['inactive', 'unreachable'].includes(local?.state);
      title.textContent = here ? 'Recued found on this computer' : installer?.existing ? 'Existing Recued files found' : 'Recued on this computer';
      const hint = changed ? 'Refresh the status before connecting.'
        : !here ? 'Workshop couldn’t find the Recued command. Use a pairing code from your existing server below.'
        : live ? 'Workshop will use this server and leave your existing installation in place.'
        : start ? 'Workshop can start the copy it installed on this computer.'
        : 'If Recued is stopped, start it as usual and refresh the status. If you use another address, you can enter a pairing code below.';
      detail.replaceChildren(localDetails(local ?? {}), h('p', {}, hint));
      if (start) buttons.append(action('Start Recued', download));
      if (canUse) buttons.append(action('Use existing Recued', () => check(live ? local.address : undefined)));
      if (installer) buttons.append(action('Refresh status', refresh, start || canUse ? 'quiet' : 'main'));
    };
    render(1, 'Connect to Recued', name + ' keeps your business records in your own Recued.',
      h('section', { class: 'plan' }, title, detail,
        state.recued.installer?.issue && warning(problem[state.recued.installer.issue]),
        help('Using Recued connects Workshop temporarily as the owner. You’ll review permissions before installing ' + name + '.'),
        buttons), other, message);
    void refresh();
  };
  const connect = () => {
    const { here, connected, url, installer } = state.recued;
    if (installer?.running) { watch(installer); return; }
    message.replaceChildren();
    const shared = state.apps?.additional;
    const managed = installer?.managed, ready = managed && installer?.step === 'ready';
    const found = !connected && !shared && !url && !ready && (here || installer?.existing || managed);
    const other = fold(shared || found ? 'Use a pairing code' : 'Recued runs on another computer',
      shared ? 'Get a code from your existing Recued.' : found ? 'Use this if Recued runs on another computer or has a custom address.'
        : 'Or use a pairing code from this computer.',
      () => codeForm('Connect', '/check-recued', checked, { where: !shared, failed, request: ask }));
    const reconnect = url && !connected && !url.startsWith('http://127.0.0.1:');
    if (reconnect) other.open = true;
    if (found) {
      existing(other);
      return;
    }
    const offer = installer?.available && !ready && (!here || managed);
    const start = managed ? 'Start Recued' : 'Install and start Recued';
    const manual = link('https://recued.com', 'recued.com');
    render(1, 'Connect to Recued', name + ' keeps your business records in your own Recued.',
      h('section', { class: 'plan' },
        h('h2', {}, connected ? 'Connected to your Recued' : shared ? 'Use the same Recued as your other apps' : reconnect ? 'Reconnect to your Recued'
          : ready ? 'Recued is running' : here ? 'Recued found on this computer' : 'Get Recued for this computer'),
        installer?.issue && warning(problem[installer.issue]),
        installer?.step === 'cancelled' && help('Download cancelled. Nothing was installed.'),
        connected || reconnect || shared ? h('p', {}, url) : offer && !managed
          ? h('p', {}, 'Workshop will download the signed release from Recued, verify it and install it for your computer account. Allow 512 MB of free space.')
          : !here ? h('p', {}, 'Open ', manual, ', install Recued, then return to this tab. Workshop will look again when you’re ready.') : null,
        offer && help('Recued keeps running when Workshop closes. Workshop can start this copy again when you open your installed app.'),
        !connected && !reconnect && !offer && !ready && help('Start Recued 26.12.26 or newer. If this is your first time, you’ll pair your own device first.'),
        (!offer || managed) && help('Checking connects Workshop temporarily as the owner. You’ll review the app and its permissions before installing.'),
        row(button('Back', first), offer && action(start, download), !reconnect && action(connected ? 'Continue' : here ? 'Check Recued' : 'Check again',
          !connected && !here && !shared && !url ? lookAgain : check, offer ? 'plain' : 'main')),
        offer && !managed && help('Prefer to install it yourself? Visit ', manual, ', then choose Check again.')),
      other, message);
  };
  connect();
};
