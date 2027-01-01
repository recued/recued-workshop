import { blueprint, routes } from './blueprint.js';
import { maxServices, priceService, breakdown, serviceMenu } from './menu.js';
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
  const lines = stack(), preview = stack(), controls = [];
  const change = () => preview.replaceChildren(hint('Review the new totals to try a quotation.'));
  function add(s) {
    if (controls.length >= maxServices) throw new Error('Use up to 12 services.');
    const entry = { name: input(s.name, { maxlength: 60 }), price: money(s.price),
      minutes: input(s.minutes, { inputmode: 'numeric', maxlength: 4 }) };
    controls.push(entry);
    const line = h('section', { class: 'lab-card lab-service' },
      field('Service name', entry.name), field('Price in CAD', entry.price), field('Minutes', entry.minutes),
      button('Remove service', () => {
        if (controls.length === 1) throw new Error('Keep at least one service.');
        controls.splice(controls.indexOf(entry), 1); line.remove(); change();
      }));
    lines.append(line);
  }
  saved.services.forEach(add);
  const read = () => serviceMenu({ services: controls.map(c => ({ name: c.name.value, price: c.price.value, minutes: c.minutes.value })),
    mode: mode.value, tax: tax.value, discount: discount.value, fee: fee.value });
  const review = () => {
    const menu = read();
    const service = select(menu.services.map((s, i) => [i, s.name]), 0), count = input('1', { inputmode: 'numeric', maxlength: 3 });
    const who = select(sample.book.contacts.map((p, i) => [i, p.name]), 0);
    const result = h('p', { role: 'status' });
    const show = () => {
      try { result.textContent = breakdown(priceService(calculate, menu, Number(service.value), count.value)); }
      catch (e) { result.textContent = e.message; }
    };
    count.oninput = service.onchange = show;
    show();
    preview.replaceChildren(card(title('Try a quotation'), row(field('Service to try', service), field('Quantity', count)), result,
      field('Sample Customer Desk contact', who), hint('This saves your menu in practice and opens the quotation in Customer Desk. Approve it to try a job and invoice.'),
      row(main('Create menu quotation', () => {
        priceService(calculate, menu, Number(service.value), count.value);
        sample.saveMenu(app.id, menu);
        sample.menuOffer(app.id, Number(who.value), Number(service.value), count.value);
        switchTo('customer-desk', 'Manager', 'Quotations', 0, 'Menu saved in ' + app.title + '. View as customer to approve the sample price.');
      }), button('Save menu and return', () => { sample.saveMenu(app.id, menu); back(); }))));
  };
  const editor = stack(lines, row(button('Add service', () => { add({ name: '', price: '', minutes: '60' }); change(); })),
    card(title('Pricing rules'), field('Tax treatment', mode), row(field('Tax %', tax), field('Discount %', discount), field('Fee %', fee)),
      hint('Discounts use the original price before tax. The fee uses the discounted price before tax. Tax applies to that new amount.'),
      row(main('Review totals', review), button('Cancel', back))));
  editor.oninput = editor.onchange = change;
  review();
  return stack(title('Build my service menu'), text(app.title + ' · Try your own prices and times. Use up to 12 services.'), editor, preview);
}
