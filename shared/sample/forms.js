import { blueprint, routes } from './blueprint.js';
import { maxServices, priceService, receipt, serviceMenu } from './menu.js';
import { trades } from './scenarios.js';

export function customize(ui, app, done, cancel) {
  const { h, field, row, stack, title, text, card, input, select, sample, main, button } = ui;
  const style = sample.preferences[app.id];
  const plan = sample.plan?.id === app.id ? sample.plan : trades.find(t => t.id === app.id);
  const name = input(style.name, { maxlength: 60 }), accent = input(style.accent, { type: 'color' });
  const data = style.form ?? { term: plan.term, service: plan.service, price: plan.price, name: 'Service request',
    question: 'What do you need?', workflow: 'direct' };
  const controls = {
    term: input(data.term, { maxlength: 36 }), name: input(data.name, { maxlength: 50 }),
    question: input(data.question, { maxlength: 70 }), service: input(data.service, { maxlength: 60 }),
    price: input(data.price, { maxlength: 10, inputmode: 'decimal' }),
    workflow: select(Object.entries(routes), data.workflow),
  };
  const value = () => blueprint(Object.fromEntries(Object.entries(controls).map(([k, el]) => [k, el.value])));
  const enabled = h('input', { type: 'checkbox', checked: !!style.form });
  const panel = stack(), preview = card();
  const show = () => {
    panel.hidden = !enabled.checked;
    try {
      const f = value();
      preview.replaceChildren(title(f.name), text(f.term + ' · ' + f.question),
        text(f.service + ' · CA$' + f.price), text(routes[f.workflow]));
    } catch (e) { preview.replaceChildren(text(e.message)); }
  };
  for (const control of [enabled, ...Object.values(controls)]) control.oninput = show;
  panel.append(field('What do you call a customer?', controls.term), field('Service name', controls.service),
    field('Default price in CAD', controls.price), field('Form title', controls.name),
    field('Question on the form', controls.question), field('Workflow', controls.workflow), preview);
  show();
  return card(title('Make the sample yours'), text('Use fictional details. Your changes stay in this practice session.'),
    field('Business name', name), field('Brand colour', accent),
    h('label', { class: 'lab-check' }, enabled, 'Customize a service and form'), panel,
    row(main('Apply to sample', () => { sample.settings(app.id, name.value, accent.value, enabled.checked ? value() : undefined); done(); }),
      button('Cancel', cancel)));
}

export function requests(ui, id, form, back) {
  const { title, card, stack, field, text, info, main, button, sample, book, input, row, refresh } = ui;
  const name = input(), answer = input();
  const list = book.requests[id] ??= [];
  return stack(card(title(form.name), text(form.service + ' · CA$' + form.price),
    field(form.term, name), field(form.question, answer), text(routes[form.workflow]),
    row(main('Save sample request', () => {
      if (!name.value.trim() || !answer.value.trim()) throw new Error('Complete both fields using fictional details.');
      list.unshift({ name: name.value.trim(), answer: answer.value.trim(), form,
        state: form.workflow === 'direct' ? 'Complete' : form.workflow === 'review' ? 'Waiting for review' : 'Follow up ' + sample.date(1) });
      refresh('Sample request saved.');
    }), button('Back to work', back))),
    card(title('Practice requests'), list.length ? list.map(item => info(item.name + ' · ' + item.state,
      [item.form.service, 'CA$' + item.form.price, item.answer].join(' · '),
      item.state !== 'Complete' && main(item.form.workflow === 'review' ? 'Approve request' : 'Complete follow-up',
        () => { item.state = 'Complete'; refresh('Practice request complete.'); }))) : text('Your first request will appear here.')));
}

export function editMenu(ui, app, calculate, back) {
  const { h, field, stack, card, row, title, text, hint, input, money, select, sample, main, button, switchTo } = ui;
  const style = sample.preferences[app.id], plan = style.form ?? (sample.plan?.id === app.id ? sample.plan : trades.find(t => t.id === app.id));
  const saved = style.menu ?? { services: [{ name: plan.service, price: plan.price, minutes: '60' }],
    mode: 'added', tax: '0', discount: '0', fee: '0' };
  const mode = select([['added', 'Add tax to prices'], ['included', 'Prices include tax']], saved.mode);
  const tax = money(saved.tax), discount = money(saved.discount), fee = money(saved.fee);
  const lines = stack(), controls = [];
  const service = select([], ''), count = input('1', { inputmode: 'numeric', maxlength: 3 });
  const who = select(sample.book.contacts.map((p, i) => [i, p.name]), 0);
  const result = h('div', { role: 'status', 'aria-atomic': 'true' });
  const jump = () => {
    result.scrollIntoView({ block: 'center' });
    service.focus({ preventScroll: true });
  };
  const review = button('Review totals', jump);
  const short = button('', jump, 'lab-short-total');
  const read = () => serviceMenu({ services: controls.map(c => ({ name: c.name.value, price: c.price.value, minutes: c.minutes.value })),
    mode: mode.value, tax: tax.value, discount: discount.value, fee: fee.value });
  const create = main('Create menu quotation', () => {
    const menu = read();
    priceService(calculate, menu, Number(service.value), count.value);
    sample.saveMenu(app.id, menu);
    sample.menuOffer(app.id, Number(who.value), Number(service.value), count.value);
    switchTo('customer-desk', 'Manager', 'Quotations', 0, 'Menu saved in ' + app.title + '. View as customer to approve the sample price.');
  });
  const save = button('Save menu and return', () => { sample.saveMenu(app.id, read()); back(); });
  const notice = h('p', { class: 'lab-say error', role: 'alert' });
  const addLine = button([ui.icon('plus'), 'Add service'], () => {
    const entry = add({ name: '', price: '', minutes: '60' });
    options(controls.length - 1);
    update();
    entry.name.focus();
  });
  function options(index) {
    service.replaceChildren(...controls.map((c, i) => h('option', { value: String(i) }, c.name.value.trim() || 'Service ' + (i + 1))));
    service.selectedIndex = index;
    addLine.disabled = controls.length >= maxServices;
  }
  function add(s) {
    if (controls.length >= maxServices) throw new Error('Use up to 12 services.');
    const entry = { name: input(s.name, { maxlength: 60 }), price: money(s.price),
      minutes: input(s.minutes, { inputmode: 'numeric', maxlength: 4 }) };
    controls.push(entry);
    entry.name.oninput = () => options(service.selectedIndex);
    const line = h('section', { class: 'lab-service' },
      field('Service name', entry.name), field('Price in CAD', entry.price), field('Minutes', entry.minutes),
      button([ui.icon('trash'), h('span', {}, 'Remove service')], () => {
        if (controls.length === 1) throw new Error('Keep at least one service.');
        const selected = controls[service.selectedIndex], index = controls.indexOf(entry);
        controls.splice(index, 1);
        line.remove();
        const next = Math.min(index, controls.length - 1);
        options(selected === entry ? next : controls.indexOf(selected));
        update();
        controls[next].name.focus();
      }));
    lines.append(line);
    return entry;
  }
  function update() {
    let menu;
    try {
      menu = read();
      save.disabled = false;
      notice.textContent = '';
      const quote = priceService(calculate, menu, Number(service.value), count.value);
      result.replaceChildren(receipt(h, quote));
      short.textContent = 'See quotation · CA$' + quote.result.total;
      short.hidden = false;
      create.disabled = false;
    } catch (e) {
      create.disabled = true;
      short.hidden = true;
      save.disabled = !menu;
      if (!menu) notice.textContent = e.message;
      result.replaceChildren(text(menu ? e.message : 'Finish your edits to see the new total.'));
    }
  }
  saved.services.forEach(add);
  options(0);
  update();
  const editor = stack(card(row(title('Services'), addLine), lines, notice),
    card(title('Pricing rules'), field('Tax treatment', mode),
      h('div', { class: 'lab-percents' }, field('Tax %', tax), field('Discount %', discount), field('Fee %', fee)),
      hint('Discounts use the original price before tax. The fee uses the discounted price before tax. Tax applies to that new amount.'),
      row(review, button('Cancel', back))), short);
  const preview = h('section', { class: 'lab-card lab-quote' }, title('Try a quotation'),
    h('div', { class: 'lab-quantity' }, field('Service to try', service), field('Quantity', count)), result,
    field('Sample Customer Desk contact', who), hint('Creating a quotation saves this practice menu and opens it in Customer Desk.'),
    create, save);
  editor.oninput = editor.onchange = count.oninput = service.onchange = update;
  return stack(title('Build my service menu'), text(app.title + ' · Try up to 12 services. Your sample quotation updates as you type.'),
    h('div', { class: 'lab-menu' }, editor, preview));
}
