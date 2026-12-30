/** One explicit review for one direction. The owner can compare Workshop
 * with Recued on demand. Opening a review never changes a permission. */
import { button, h, sheet } from './ui.js';
import { appAction } from './apps-setup.js';

const help = (...text) => h('p', { class: 'help' }, text);
const row = (...items) => h('div', { class: 'row' }, items);
const stack = (...items) => h('div', { class: 'wm-stack' }, items);
const split = (...items) => h('div', { class: 'wm-split' }, items);
const panel = (...items) => h('section', { class: 'wm-panel wm-details wm-stack' }, items);
const warning = text => h('p', { class: 'banner warning' }, text);
const fields = record => h('div', { class: 'row wm-fields' },
  Object.values(record.fields).map(name => h('span', { class: 'chip' }, name)));
const people = rule => rule.roles.reduce((n, role) => n + role.count, 0);
const count = n => n === 1 ? '1 account' : n + ' accounts';
const audience = rule => rule.roles.map(role => role.name).join(', ') + ' · ' + count(people(rule));
const enabled = rule => rule.partial ? 'Unfinished' : rule.on ? 'On' : 'Off';
const badge = rule => h('span', { class: 'chip ' + (rule.partial ? 'warning' : rule.on ? 'success' : '') }, enabled(rule));
const issues = {
  missing: 'Missing sharing permissions',
  remaining: 'Sharing permissions still present',
  role: 'Missing required role permissions',
  custom: 'Sharing permissions outside this role',
  unknown: 'Could not check this account',
  unfinished: 'Change still unfinished',
};

function verification({ asked, reason, refuse }, selection, rule, close, box) {
  const results = stack();
  let offset = 0;
  const rows = [];
  const check = button('Check access in Recued', async () => {
    box.inert = true;
    results.replaceChildren(help('Checking account permissions…'));
    const got = await asked('/sharing', { ...selection, action: 'check', offset });
    box.inert = false;
    if (!got.ok) {
      if (got.why === 'closed') { close(); refuse(got); return; }
      results.replaceChildren(warning(got.why === 'left' ? 'Check cancelled.' : reason(got)));
      return;
    }
    const { checked, total } = got.check;
    offset = checked;
    rows.push(...got.check.issues);
    check.hidden = checked === total;
    check.lastChild.textContent = 'Check more accounts';
    const reapply = checked === total && !rule.partial && rows.some(i => ['missing', 'remaining'].includes(i.reason));
    results.replaceChildren(stack(h('strong', {}, 'Checked ' + checked + ' of ' + count(total)),
      ...rows.map(i => help(i.name + ' · ' + i.role + ' — ' + issues[i.reason])),
      !rows.length && checked === total && help(checked ? 'These grants match the saved setting.' : 'No accounts to check.'),
      rows.length > 0 && help('Review individual permissions in Recued.'),
      reapply && warning('Reapplying turns this sharing permission ' + (rule.on ? 'on' : 'off') +
        ' for everyone in the listed roles, including accounts you adjusted in Recued.'),
      reapply && button('Reapply current setting', () => close(rule.on))));
  });
  return stack(check, help('Compare sharing grants for accounts in this app, including other roles. This does not test a sign-in.'), results);
}

async function review(ctx, rule, app, peer) {
  const { record, local, partial, on } = rule;
  const selection = { app: rule.app, record: record.id, version: rule.version };
  const box = stack();
  const choice = await sheet(record.name + ' · ' + app.name, close => {
    const turn = to => button(to ? 'Turn on' : 'Turn off', () => close(to), { kind: to ? 'main' : 'plain' });
    const other = peer && (rule.summary ? 'Directory access in ' + record.source : 'Linked work in ' + record.source);
    box.append(stack(split(h('strong', {}, rule.ready ? audience(rule) : 'App unavailable'), badge(rule)),
      partial && warning('An earlier change stopped. Some accounts may still have permission. Finish turning it on or off.'),
      h('p', {}, record.access), fields(record), help(record.private), rule.guidance && help(rule.guidance),
      !local && help('Applies to current and future accounts in these roles, including any owner account with the role. Recued can run these actions without asking each time.'),
      (!on || partial) && rule.packs?.length && help('Packs required in Recued · ' + rule.packs.join(', ')),
      (!on || partial) && record.requirement && help(record.requirement),
      peer && peer.ready && help(other + ' is ' + enabled(peer).toLowerCase() + '. This choice leaves it unchanged.'),
      rule.summary && !peer?.on && help('For new links, enable the customer directory in ' + record.source + ' first. Managers can still read existing links when summaries are on.'),
      help(record.retained), !local && verification(ctx, selection, rule, close, box),
      row(button('Cancel', () => close()), (partial || on) && turn(false), (partial || !on) && turn(true))));
    return box;
  }, { canDismiss: () => !box.inert });
  if (typeof choice === 'boolean') await ctx.submit({ ...selection, on: choice },
    record.name + ' in ' + app.name + (choice ? ' turned on.' : ' turned off.') +
    (local ? ' Reopen My training to see the change.' : ' Reopen the staff app to refresh its screens.'));
}

export function sharingPanel(ctx) {
  const { rules, apps, hasProfile } = ctx.view;
  const appOf = rule => apps.find(a => a.id === rule.app);
  const other = rule => rules.find(r => r.app === rule.peer?.app && r.record.id === rule.peer.record);
  const control = rule => {
    const app = appOf(rule);
    if (!rule.ready && !(rule.local && rule.on)) {
      const missing = ['available', 'resume'].includes(app.state);
      return stack(help(missing ? 'App not installed' : 'Access unavailable'),
        !rule.local && app.state !== 'busy' && button(appAction(app.state) + ' ' + app.name, () => ctx.open(app)));
    }
    return split(badge(rule), button('Review', () => review(ctx, rule, app, other(rule)),
      { 'aria-label': 'Review ' + rule.record.name + ' · ' + app.name }));
  };
  const directions = rules.filter(r => !r.local && !r.summary);
  const installed = rule => rule && !['available', 'resume'].includes(appOf(rule).state);
  const sections = [...new Set(directions.map(r => r.record.id))].map(id => {
    const members = directions.filter(r => r.record.id === id && (installed(r) || installed(other(r))));
    if (!members.length) return null;
    const { record } = members[0];
    return stack(panel(split(h('h3', {}, record.name), help('Stored in ' + record.source)), fields(record),
      h('p', {}, record.access), help(record.private)),
    members.map(rule => {
      const back = other(rule);
      return h('section', { class: 'wm-panel wm-directions', 'aria-label': appOf(rule).name },
        stack(h('h3', {}, appOf(rule).name), rule.guidance && help(rule.guidance)),
        stack(h('strong', {}, 'Use the directory'), rule.ready && help(audience(rule)), control(rule)),
        back && stack(h('strong', {}, 'Show linked work in ' + appOf(back).name),
          help(Object.values(back.record.fields).join(' · ')), back.ready && help(audience(back)), control(back)));
    }));
  });
  const cards = rules.filter(r => r.local);
  const unfinished = rules.filter(r => r.partial);
  return stack(h('h2', {}, 'Sharing'),
    help('Directory access and linked work are separate choices. Changing access never matches people or erases links.'),
    apps.some(a => a.state === 'check') && warning('Some apps need attention. These are the saved settings. Check the connection in Overview.'),
    unfinished.length > 0 && warning('Review unfinished changes before relying on these permissions.'),
    sections,
    cards.length > 0 && panel(split(h('h3', {}, cards[0].record.name), button('Open business profile', () => ctx.visit('profile'))),
      help(cards[0].record.access), fields(cards[0].record),
      hasProfile ? h('div', { class: 'wm-card-share' }, cards.filter(r => r.ready || r.on).map(rule =>
        stack(h('strong', {}, appOf(rule).name), help(rule.ready ? count(people(rule)) : 'App unavailable'), control(rule)))) :
        help('Save a business profile before sharing it.')),
    panel(split(h('h3', {}, 'Employees'), button('Manage employees', () => ctx.visit('employees'))),
      help('Employee phone numbers and emails stay private to Manager. Link each staff sign-in explicitly. Employee links give no additional access.')),
    help('On and Off show saved Workshop settings. Choose Review to check the grants in Recued. An unavailable app may still have active permissions.'));
}
