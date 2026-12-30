/** Only currently published input fields are requested. Filled-in forms
 * and previews live in the open sheet and never enter offline storage. */
import { h, button, note, sheet, working } from './ui.js';
import { answerLimit, financialDraft } from './document-model.js';
import { documentPaper, printDocument } from './document-paper.js';
import { lineInputs, newItem, priceMode } from './prices.js';

const stack = (...children) => h('div', { class: 'doc-stack' }, children);
const row = (...children) => h('div', { class: 'row' }, children);
const help = message => h('p', { class: 'help' }, message);
const field = (name, input, required) => {
  input.setAttribute('aria-label', name);
  if (required) input.required = true;
  return h('label', { class: 'field' }, h('span', { class: 'label' }, name + (required ? ' *' : '')), input);
};
const option = (value, label, selected) => h('option', { value, selected }, label);

function answer(b, change, first) {
  const props = { maxlength: answerLimit(b.type), oninput: e => change(e.target.value) };
  const control = b.type === 'choice' ? h('select', { onchange: props.oninput },
    option('', 'Choose', true), b.options.map(s => option(s, s))) :
    ['long', 'customer'].includes(b.type) ? h('textarea', { ...props, rows: 3,
      placeholder: b.type === 'customer' ? 'Name and contact details' : '' }) :
      h('input', { ...props, type: b.type === 'date' ? 'date' : 'text', inputmode: b.type === 'number' ? 'decimal' : undefined });
  if (first) control.value = first;
  return field(b.label, control, b.required);
}

export async function openDocuments(app, { price: fromPrice, customer } = {}) {
  const send = body => app.post('/api/documents', body);
  const listed = await send({ action: 'list' });
  const choices = listed.templates?.filter(t => (!customer || t.fields.some(b => b.type === 'customer')) &&
    (!fromPrice || t.profiles?.some(p => p.id === fromPrice.id && p.number === fromPrice.number)));
  if (!listed.ok || !choices?.length) {
    note(listed.say || (listed.ok && customer ? 'No current design includes customer details.' :
      fromPrice ? 'No current design uses these prices. Check pricing and document access.' :
      'Reconnect to Workshop and check document access.'), 'danger');
    return;
  }
  return sheet('Documents', close => {
    let template = choices[0], answers, reference, date, profile, items, turn = 0;
    const form = stack(), result = h('div', { class: 'doc-stack doc-result' });
    const invalidate = () => { turn++; result.replaceChildren(); };
    const error = message => result.replaceChildren(h('p', { class: 'banner warning', role: 'alert' }, message));
    const preview = button('Preview document', () => working(preview, async () => {
      invalidate();
      const request = { action: 'preview', id: template.id, number: template.number, reference, date, answers,
        ...(profile && { pricing: { id: profile.id, number: profile.number }, items }) };
      const current = turn;
      const show = await send(request);
      if (current !== turn || !form.isConnected) return;
      if (!show.ok) error(show.say || 'Check access and reopen Documents.');
      else {
        const print = button('Print or save PDF', () => working(print, async () => {
          const checked = await send(request);
          if (current !== turn || !form.isConnected) return;
          if (!checked.ok || JSON.stringify(checked.paper) !== JSON.stringify(show.paper)) {
            error(checked.say || 'Check your connection and preview the current design again.');
            return;
          }
          try { await printDocument(checked.paper); }
          catch { error('Print could not start. Check the logo and printer settings.'); }
        }), { kind: 'main' });
        result.replaceChildren(row(print, button('Edit answers', () => form.scrollIntoView({ block: 'start' }))),
          help('Design v' + show.number + (profile ? ' · ' + profile.name + ' v' + profile.number : '') +
            ' · ' + show.paper.paper + ' · Check the page size in the print dialog.'),
          h('div', { class: 'paper-preview' }, documentPaper(show.paper)));
      }
      result.scrollIntoView({ block: 'start' });
    }), { kind: 'main' });
    const build = () => {
      invalidate();
      answers = {}; reference = ''; date = listed.today;
      if (customer) answers[template.fields.find(b => b.type === 'customer').id] = customer;
      profile = fromPrice ? template.profiles.find(p => p.id === fromPrice.id) : template.profiles?.[0];
      items = profile && (fromPrice ? structuredClone(fromPrice.items) : [newItem(profile)]);
      const lines = stack();
      const draw = () => {
        invalidate();
        lines.replaceChildren(help(profile.currency + ' · ' + priceMode(profile.mode) + ' · Enter 12.50 or 12,50 without grouping.'),
          lineInputs(profile, items, draw, invalidate));
      };
      if (profile) draw();
      const pick = profile && field('Pricing profile', h('select', { disabled: !!fromPrice, onchange: e => {
        if (items.some(i => i.price || i.name) && !window.confirm('Clear these items and change the pricing profile?')) {
          e.target.value = profile.id;
          return;
        }
        profile = template.profiles.find(p => p.id === e.target.value);
        items = [newItem(profile)];
        draw();
      } }, template.profiles.map(p => option(p.id, p.name, p === profile))));
      form.replaceChildren(help(financialDraft(template.kind) ?
        'Draft only. This does not issue a document or record a payment.' :
        'Print or save a copy before closing. The answers are not saved in Workshop.'),
      h('div', { class: 'price-pair' },
        field('Reference', h('input', { type: 'text', maxlength: 80, oninput: e => { reference = e.target.value; invalidate(); } })),
        field('Document date', h('input', { type: 'date', value: date, oninput: e => { date = e.target.value; invalidate(); } }), true)),
      ...template.fields.map(b => answer(b, value => { answers[b.id] = value; invalidate(); }, answers[b.id])),
      ...(profile ? [pick, lines] : []));
    };
    const select = field('Document design', h('select', { onchange: e => {
      if ((reference || Object.values(answers).some(Boolean) || items?.some(i => i.name || i.price)) &&
          !window.confirm('Changing the design clears your edits. Continue?')) { e.target.value = template.id; return; }
      template = choices.find(t => t.id === e.target.value);
      build();
    } }, choices.map(t => option(t.id, t.name, t === template))));
    build();
    return stack(select, form, row(preview, button('Cancel', () => close())), result);
  }, { wide: true });
}
