/** Read first. Any change still goes through the owner’s normal controls. */
import { button, h, working } from './ui.js';

const issues = {
  phone: 'My phone cannot connect',
  access: 'A teammate cannot see their work',
  customer: 'Customers cannot open a link',
  updates: 'Records are not updating',
  computer: 'I changed computers or Wi-Fi',
};
const help = (text) => h('p', { class: 'help' }, text);
const row = (...items) => h('div', { class: 'row' }, items);

export const troubleshoot = ({ state, asked, reason, refuse, reveal, visit, load, test }) => {
  const result = h('div', { class: 'diagnosis', role: 'status' });
  const issue = h('select', { 'aria-label': 'What is going wrong?' }, Object.entries(issues).map(([value, label]) => h('option', { value }, label)));
  const person = h('select', { 'aria-label': 'Staff account' }, state.people.map((p) =>
    h('option', { value: p.contract_id }, p.name + ' · ' + (state.kit.jobs.find((j) => j.id === p.job)?.name ?? p.job))));
  const account = h('div', { class: 'field' }, help('Choose the account to check in Recued.'), person);
  const reset = () => {
    account.hidden = issue.value !== 'access' || !state.people.length;
    result.replaceChildren();
  };
  reset();
  issue.addEventListener('change', reset);
  person.addEventListener('change', reset);
  const show = (label, name) => button(label, () => reveal(name));
  const run = async () => {
    const selected = issue.value, contract = selected === 'access' ? person.value : undefined;
    result.replaceChildren(help('Checking…'));
    const got = await asked('/diagnose', { issue: selected, contract });
    if (!result.isConnected || selected !== issue.value || (contract && person.value !== contract)) return;
    if (!got.ok) {
      if (got.why === 'closed') refuse(got);
      result.replaceChildren(help(got.why === 'left' ? 'Check cancelled.' : reason(got)));
      return;
    }
    const info = got.result, notes = [], fixes = [];
    if (info.connection !== 'ok') {
      notes.push({
        paused: 'Recued is paused. Resume it and check again.',
        board_key_off: 'Access for the staff screens was revoked. Review the screen account in Recued.',
        refused: 'The staff screens are missing permission. Review Contracts in Recued.',
        busy: 'Recued is busy. Wait a moment and check again.',
        silent: 'Recued did not answer. Check that it is running and try again.',
      }[info.connection] ?? 'The staff app has no working connection to Recued. Check the message at the top of setup.');
      fixes.push(button('View connection', () => visit('status')));
    }
    if (selected === 'phone' || selected === 'computer') {
      if (info.local) notes.push('Workshop is set to this computer only. Use a trusted staff network before allowing phones.');
      if (info.moved) {
        notes.push(info.local ? 'A network is available for phones.' : 'The computer’s address changed. Review it before sharing new codes.');
        fixes.push(state.moved ? button('Review network', () => visit('moved')) : button('Refresh setup', load));
      } else if (!info.local) {
        notes.push('Use the same staff network and the browser that was paired. A Home Screen app may need separate pairing.');
        fixes.push(button('Check a paired device', () => test('local')));
      }
      if (info.remote !== undefined) {
        notes.push(info.remote ? 'The remote address answered here. Test from a paired phone with Wi-Fi off.' : 'The remote address did not pass its connection test.');
        if (info.remote) fixes.push(button('Check a remote device', () => test('remote')));
      }
      if (state.remote && (info.cleanup || !info.remote)) fixes.push(show('Review remote access', 'Remote staff access'));
      if (selected === 'computer') {
        notes.push(info.stored ? 'The settings and picture folders are available.' : 'Check free space and access to the settings and picture folders.');
        notes.push('For a move, check the backup before restoring anything. Recued keeps the business records separately.');
        if (state.maintenance) fixes.push(show('Review backups', 'Business health and backups'));
      }
    }
    if (selected === 'access') {
      if (!contract) notes.push('There are no staff accounts yet.');
      else if (!info.active) notes.push('This account has no active key. Confirm employment and the intended role before issuing a new code.');
      else if (info.missing.length) notes.push('The ' + info.role + ' role is missing permission for ' + info.missing.join(', ') + '. Review Contracts in Recued with the owner.');
      else notes.push('The ' + info.role + ' account has an active key and its standard permissions.');
    }
    if (selected === 'phone' || selected === 'access') fixes.push(show('Review people and screens', 'People and screens'));
    if (selected === 'customer') {
      notes.push({
        missing: 'No customer address is set up. A private staff link will not work for a customer.',
        yes: 'The customer address replied from this computer. Test the link from a second device.',
        other: 'The saved address answered, but it leads somewhere else. Check the address before sharing it.',
        no: 'The customer address did not answer. Check the address, internet connection and sharing settings.',
      }[info.customer]);
      if (info.customer === 'yes') fixes.push(button('Check a customer device', () => test('customer')));
      if (state.kit.customers.length || state.kit.waiting) fixes.push(show('Review customer address', 'A page for your customers'));
    }
    if (selected === 'updates') {
      if (info.connection === 'ok') notes.push('Workshop is connected to Recued.');
      notes.push('Reconnect the original device and check for pending changes or approvals. Keep the app open while it syncs. Avoid clearing browser data or entering the same work again.');
      if (state.maintenance) fixes.push(show('Review business health', 'Business health and backups'));
    }
    if (info.advice) notes.push(info.advice);
    result.replaceChildren(...notes.map(help), row(fixes));
  };
  const go = button('Find the problem', () => working(go, run));
  const section = h('details', { class: 'day-fold' }, h('summary', {}, 'Something isn’t working'),
    h('div', { class: 'day-help' }, issue, account, row(go), result));
  return { section, choose: (value) => {
    issue.value = value;
    reset();
    section.open = true;
    person.focus({ preventScroll: true });
    section.scrollIntoView({ block: 'nearest' });
  } };
};
