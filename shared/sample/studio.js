import { storefront, journey } from './welcome.js';
import { customize, requests, editMenu } from './forms.js';
import { sheetPreview } from './sheets.js';
import { planner } from './scenarios.js';
import { examples, makeSample } from './model.js';
import { service } from './service.js';
import { reception, garage, photos, marketing } from './industries.js';

const byId = Object.fromEntries(examples.map(e => [e.id, e]));
const views = { 'customer-desk': service, 'auto-repair': garage, 'event-photos': photos, 'queue-desk': reception, 'marketing-desk': marketing };

// Only UI primitives and pure calculations enter this module. Returning from
// the exercise can pass reviewed setup preferences, never a record from the book.
export function explore(host, { h, icon, tools, pictures, initial, exit, start, together }) {
  const sample = makeSample(tools), { readTable, calculatePrice: toolsForPrice } = tools;
  let app = byId[initial] ?? examples[0], role = app.roles[0], tab = '', selection = 0;
  let page = initial && byId[initial] ? 'work' : 'choose', generation = 0;
  const text = message => h('p', { class: 'lab-copy' }, message);
  const hint = message => h('small', {}, message);
  const row = (...children) => h('div', { class: 'lab-row' }, children);
  const stack = (...children) => h('div', { class: 'lab-stack' }, children);
  const title = name => h('h2', {}, name);
  const card = (...items) => h('section', { class: 'lab-card' }, items);
  const group = (...items) => h('div', { class: 'lab-grid' }, items);
  const badge = name => h('span', { class: 'lab-badge' }, name);
  const field = (name, input) => h('label', { class: 'lab-field' }, h('span', {}, name), input);
  const input = (value = '', opts = {}) => h('input', { type: 'text', maxlength: 80, autocomplete: 'off', value, ...opts });
  const money = (value = '250.00') => input(value, { inputmode: 'decimal', maxlength: 12 });
  const info = (name, body, ...buttons) => h('div', { class: 'lab-info' }, h('div', {}, h('strong', {}, name), typeof body === 'string' ? text(body) : body), row(...buttons));
  const metrics = values => h('dl', { class: 'lab-stats' }, Object.entries(values)
    .map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v))));
  const say = h('p', { class: 'lab-say', role: 'status', tabindex: '-1' });
  const handle = action => {
    const id = generation;
    return event => {
      if (id !== generation || !host.contains(event.currentTarget)) return;
      try { action(event.target.value); }
      catch (error) { say.classList.add('error'); say.textContent = error.message; say.focus(); }
    };
  };
  const button = (name, action, kind = '') => h('button', { type: 'button', class: 'lab-btn ' + kind, onclick: handle(action) }, name);
  const main = (name, action) => button(name, action, 'lab-primary');
  const select = (items, value, action) => h('select', { onchange: action && handle(action) },
    items.map(([key, name]) => h('option', { value: key, selected: String(value) === String(key) }, name)));
  const go = (next, i = 0, message = '') => { tab = next; selection = i; page = 'work'; draw(message); };
  let returnTo = 'work';
  const show = (next, message = '') => {
    if (page === 'work' || page === 'manager') returnTo = page;
    page = next;
    draw(message);
  };
  const switchTo = (id, nextRole, nextTab, i = 0, message = '') => {
    app = byId[id];
    role = app.roles.includes(nextRole) ? nextRole : app.roles[0];
    go(nextTab ?? '', i, message);
  };
  const navigation = names => h('nav', { class: 'lab-tabs', 'aria-label': 'Sample screens' }, names.map(name =>
    h('button', { type: 'button', 'aria-current': name === tab ? 'page' : undefined, onclick: handle(() => go(name)) }, name)));
  function choose() {
    const symbols = { 'customer-desk': 'contact', 'auto-repair': 'car', 'event-photos': 'camera', 'queue-desk': 'waiting', 'marketing-desk': 'trend' };
    const label = (name, glyph) => h('span', { class: 'lab-mark' }, icon(glyph), name);
    return stack(journey(h, 'Explore'),
      h('section', { class: 'lab-welcome' }, h('div', { class: 'lab-stack' },
        h('h1', {}, 'What would you like to try?'),
        text('New here? Start with three quick choices and we’ll build a fictional workday for your business.'),
        row(main([icon('play'), 'Try my business'], () => show('plan')),
          button([icon('table'), 'Try my existing data'], () => show('sheet')))), storefront()),
      title('Or open a ready-made example'),
      group(examples.map(item => h('button', { class: 'lab-choice', type: 'button', onclick: handle(() => switchTo(item.id)) },
        label(item.title, symbols[item.id]), h('strong', {}, item.goal), hint(item.name + ' · ' + item.hint), icon('next'))),
      h('button', { class: 'lab-choice lab-walk', type: 'button', 'aria-label': 'Start with a prospect',
        onclick: handle(() => switchTo('marketing-desk', 'Reviewer', 'Companies')) },
      label('Across two apps', 'workshop'), h('strong', {}, 'Start with a prospect'),
      hint('Take a lead from Marketing Desk through a visit and payment in Customer Desk.'), icon('next'))));
  }
  function reset() {
    const all = page === 'all';
    return card(title(all ? 'Start over completely?' : 'Reset sample data?'),
      text('This replaces the practice records across all five sample businesses, including linked work. ' +
        (all ? 'Sample plans, names, colours, menus and forms also return to their defaults.' : 'Keep your sample plans, names, colours, menus and forms.')),
      text('Your real business is unaffected.'),
      row(main(all ? 'Restore all defaults' : 'Restore sample records', () => {
        sample.reset(all); switchTo(app.id, 'Manager', '', 0, 'Sample businesses restored. Dates start from today.');
      }), button('Cancel', () => show(returnTo))));
  }
  function owner() {
    const { jobs, bills, companies } = sample.book;
    return stack(title('Workshop Manager'), text('All sample businesses · ' + sample.today), metrics(sample.summary()),
      card(title('Continue your day'),
        info('Review prospects', companies.filter(c => c.state === 'In inbox').length + ' waiting for the office',
          main('Open inbox', () => switchTo('customer-desk', 'Manager', 'Inbox'))),
        info('Service visits', jobs.filter(j => j.state === 'Complete').length + ' completed',
          button('Review jobs', () => switchTo('customer-desk', 'Manager', 'Jobs'))),
        info('Payments', bills.filter(b => b.state === 'Unpaid').length + ' open invoices',
          button('View invoices', () => switchTo('customer-desk', 'Manager', 'Invoices')))),
      row(button('Back to ' + app.title, () => show('work'))));
  }
  function draw(message = '') {
    generation++;
    const style = sample.preferences[app.id];
    const ui = { h, icon, title, text, hint, row, stack, group, card, info, badge, field, input, money, select, main, button, metrics,
      go, switchTo, pictures, sample, role, selection, book: sample.book, refresh: message => draw(message) };
    const plan = sample.plan?.id === app.id && sample.plan;
    function work() {
      const { tabs, open, detail } = views[app.id](ui);
      if (!tabs.includes(tab) && !detail?.(tab)) tab = tabs[0];
      const mark = h('span', { class: 'lab-dot', 'aria-hidden': 'true' });
      mark.style.backgroundColor = style.accent;
      return stack(h('div', { class: 'lab-head' },
        h('div', {}, hint(app.title), h('h1', {}, mark, style.name)),
        field('View as', select(app.roles.map(r => [r, r]), role, next => switchTo(app.id, next)))),
        plan && role === 'Manager' && h('details', { class: 'lab-plan' }, h('summary', {}, plan.aim),
          text(plan.hint), text('Practice team · ' + plan.teamNames.join(', ')), button('Try this task', () => go(plan.tab, plan.selection))),
        role === 'Manager' && style.form && row(main('Try ' + style.form.name, () => show('requests')),
          hint(style.form.service + ' · CA$' + style.form.price)),
        tabs.length > 1 && navigation(tabs), open(tab));
    }
    const content = page === 'sheet' ? sheetPreview(ui, () => show('choose'), readTable) : page === 'plan' ? planner({ ...ui, cancel: () => show('choose'), launch: choice => {
      sample.personalize(choice);
      switchTo(choice.id, 'Manager', choice.tab, choice.selection, choice.hint);
    } }) : page === 'choose' ? choose() : page === 'style' ?
      customize(ui, app, () => show(returnTo, 'Sample appearance updated.'), () => show(returnTo)) :
      page === 'menu' ? editMenu(ui, app, toolsForPrice, () => show(returnTo)) :
      page === 'requests' ? requests(ui, app.id, style.form, () => show('work')) : page === 'manager' ? owner() :
      page === 'work' ? work() : reset();
    say.classList.remove('error');
    say.textContent = message;
    const inBusiness = page === 'work' || page === 'manager';
    const actions = [['Sample manager', 'manager', 'office'], ['Customize', 'style', 'sliders'], ['Service menu', 'menu', 'list']];
    if (together) actions.push(['Try together', 'together', 'devices']);
    const resets = [['Reset sample data', 'reset'], ['Start over completely', 'all']];
    const tool = key => key === 'together' ? together(app.id, plan?.trade, style) : show(key);
    const tools = select([['', 'Sample tools'], ['choose', 'Switch business'],
      ...actions.concat(resets).map(([label, key]) => [key, label])], '', key => { tools.value = ''; if (key) tool(key); });
    tools.setAttribute('aria-label', 'Sample tools');
    const resetMenu = h('details', { class: 'lab-resets' },
      h('summary', {}, icon('refresh'), 'Reset options'), stack(resets.map(([label, key]) => button(label, () => tool(key)))));
    resetMenu.onkeydown = e => {
      if (e.key === 'Escape' && resetMenu.open) {
        e.preventDefault();
        resetMenu.open = false;
        resetMenu.firstChild.focus();
      }
    };
    resetMenu.onfocusout = e => { if (!resetMenu.contains(e.relatedTarget) && e.relatedTarget) resetMenu.open = false; };
    const nav = h('nav', { class: 'lab-actions', 'aria-label': 'Sample tools' },
      actions.map(([label, key, glyph]) => button([icon(glyph), label], () => tool(key), page === key ? 'lab-selected' : '')), resetMenu);
    const handoff = () => start({ id: app.id, preset: plan?.preset ?? app.preset, team: plan?.team,
      trade: plan?.trade, goal: plan?.goal, ...sample.preferences[app.id] });
    const bar = h('div', { class: 'lab-bar' },
      h('div', { class: 'lab-safety' }, h('strong', {}, 'Sample business'), hint('Only in this tab · Nothing saved to your business')),
      row(inBusiness && button('Switch business', () => show('choose'), 'lab-switch'), inBusiness && tools,
        start && page === 'work' && main('Start my business', handoff),
        exit && button([icon('close'), h('span', {}, 'Exit sample')], exit, 'lab-exit')));
    const shell = h('div', { class: 'lab' }, bar, h('div', { class: 'lab-content' }, inBusiness && nav, say,
        ['style', 'menu', 'plan'].includes(page) && journey(h, 'Customize'), content));
    shell.onpointerdown = event => { if (!resetMenu.contains(event.target)) resetMenu.open = false; };
    host.replaceChildren(shell);
    host.scrollTop = 0;
    if (!host.matches('dialog')) window.scrollTo(0, 0);
    if (generation > 1) {
      const target = message ? say : content.querySelector('h1, h2, button');
      if (target) {
        if (target.matches('h1,h2')) target.tabIndex = -1;
        target.focus({ preventScroll: true });
      }
    }
  }
  draw();
  return () => { generation++; host.replaceChildren(); };
}
