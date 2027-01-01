import { blueprint, routes } from './blueprint.js';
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
