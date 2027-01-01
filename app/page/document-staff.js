/** Only currently published input fields are requested. Filled-in forms
 * and previews live in the open sheet and never enter offline storage. */
import { h, button, note, sheet, working } from './ui.js';
import { answerLimit, financialDraft } from './document-model.js';
import { documentPaper, printDocument } from './document-paper.js';
import { documentHistory, issuedCopy } from './document-history.js';
import { approvalRequests } from './document-requests.js';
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

function answer(b, change, first, locked = false) {
  const props = { maxlength: answerLimit(b.type), oninput: e => change(e.target.value) };
  const control = b.type === 'choice' ? h('select', { onchange: props.oninput },
    option('', 'Choose', true), b.options.map(s => option(s, s))) :
    ['long', 'customer'].includes(b.type) ? h('textarea', { ...props, rows: 3,
      placeholder: b.type === 'customer' ? 'Name and contact details' : '' }) :
      h('input', { ...props, type: b.type === 'date' ? 'date' : 'text', inputmode: b.type === 'number' ? 'decimal' : undefined });
  if (first) control.value = first;
  if (locked) control.readOnly = true;
  return field(b.label, control, b.required);
}

function confirmIssue({ paper }, receipt, review, source) {
  return sheet(review ? 'Send for approval?' : 'Issue this document?', close => {
    const amount = paper.sections.find(s => s.type === 'items')?.result;
    const customer = paper.sections.find(s => s.type === 'customer');
    const confirm = button(review ? 'Submit request' : source?.replace ? 'Replace and void ' + source.number : 'Issue document',
      () => close(true), { kind: 'main', disabled: receipt });
    const paid = receipt && h('label', { class: 'row' }, h('input', { type: 'checkbox',
      onchange: e => { confirm.disabled = !e.target.checked; } }), source?.step === 'receipt' ?
        'I confirm this payment was received.' : 'I confirm the full payment has already been received.');
    return stack(h('strong', {}, [paper.title, amount && amount.currency + ' ' + amount.total].filter(Boolean).join(' · ')),
      help([customer?.value, paper.reference, paper.date].filter(Boolean).join(' · ')),
      source?.replace && h('p', { class: 'banner warning' }, review ?
        'Approval will replace ' + source.number + ' and mark it void.' :
        'Issuing will replace ' + source.number + ' and mark it void. Its number stays used.'),
      help(review ? 'Workshop will save these answers for the owner to review. A number is assigned only on approval.' :
        'Workshop will assign the next number and keep this copy permanently. Only the owner can mark it void.'),
      help('This does not send a message or process a payment.'), paid,
      row(button('Cancel', () => close(false)), confirm));
  });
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
  return documentForm(send, { ...listed, templates: choices }, { fromPrice, customer });
}

export async function prospectDocuments(app, prospect, item, action, active, prepare) {
  const { id, seen, customer } = item;
  const send = async document => {
    if (!active()) return { ok: false };
    // Follow-ups use the link sealed on the original, even after a name change.
    if (document.source || !['list', 'history', 'reviewList', 'preview', 'issue', 'submit'].includes(document.action))
      return app.post('/api/documents', document);
    const reply = await prospect({ action: 'documents', id, seen, client: customer.id, customerSeen: customer.seen, document });
    if (!active()) return { ok: false };
    if (reply.asked) return { ok: false, say: 'Waiting for Recued. Reopen Prospects to check approval, then review your documents.' };
    return { ...reply, say: reply.say || reply.message };
  };
  if (action === 'history') return documentHistory(send, false, customer.name);
  if (action === 'reviewList') return approvalRequests(send, false, customer.name);
  const listed = await send({ action: 'list' });
  if (!active()) return;
  if (!listed.ok) return note(listed.say || 'Reconnect and check your access.', 'danger');
  return documentForm(send, listed, { customer: listed.customer, prospect: prepare });
}

export function documentForm(send, listed, { fromPrice, customer, owner = false, prospect = false } = {}) {
  const { templates: choices, source } = listed;
  const invoice = source?.step === 'invoice', payment = source?.step === 'receipt', fixed = invoice || payment;
  const title = payment ? 'Prepare receipt' : invoice ? 'Prepare invoice' : source ? 'Prepare revision' :
    prospect || 'Documents';
  return sheet(title, close => {
    let template = choices[0], answers, reference, date, profile, items, turn = 0;
    const form = stack(), result = h('div', { class: 'doc-stack doc-result' });
    const mine = () => button(prospect ? 'Linked documents' : owner ? 'Issued documents' : 'My issued documents', () => documentHistory(send, owner, prospect && customer), { kind: 'quiet' });
    const requests = () => button(prospect ? 'Approval requests' : 'My requests', () => approvalRequests(send, false, prospect && customer), { kind: 'quiet' });
    const root = stack();
    const invalidate = () => { turn++; result.replaceChildren(); };
    const error = message => result.replaceChildren(h('p', { class: 'banner warning', role: 'alert' }, message));
    const preview = button('Preview document', () => working(preview, async () => {
      invalidate();
      const request = { action: 'preview', id: template.id, number: template.number, reference, date, answers,
        ...(source && { source }), ...(profile && { pricing: { id: profile.id, number: profile.number }, ...(!fixed && { items }) }) };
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
        const review = template.ownerReview;
        const issue = button(review ? 'Request owner approval' : 'Review and issue', () => working(issue, async () => {
          const receipt = template.kind === 'receipt';
          if (!await confirmIssue(show, receipt, review, source) || current !== turn || !form.isConnected) return;
          const approved = structuredClone({ ...request, action: review ? 'submit' : 'issue', review: show.review,
            confirmed: true, paid: receipt, ...(source?.replace && owner && { replace: source.number }) });
          const save = async () => {
            root.replaceChildren(help(review ? 'Saving your request…' : 'Saving the numbered copy…'));
            const saved = await send(approved);
            if (!root.isConnected) return;
            if (!saved.ok) {
              root.replaceChildren(h('p', { class: 'banner warning', role: 'alert' },
                saved.say || (review ? 'Check My requests before submitting again.' :
                  'The reply did not arrive. Check My issued documents before starting another copy.')),
              help('Retry uses the same review and will not create a duplicate.'),
              row(review ? requests() : mine(), button(review ? 'Retry same request' : 'Retry same issue', save),
                button('Close form', () => close())));
              return;
            }
            const done = button('Done', () => close());
            if (saved.request) root.replaceChildren(h('strong', {}, 'Request ' + saved.request.id + ' saved'),
              help(prospect ? 'Open Approval requests to check the owner’s decision.' :
                'Check My requests for the owner’s decision and any issued copy.'), row(requests(), done));
            else root.replaceChildren(issuedCopy(send, saved, owner), row(source ? null : mine(), done));
            root.closest('dialog')?.scrollTo(0, 0);
          };
          await save();
        }), { kind: 'main' });
        result.replaceChildren(row(show.review && issue, print, button('Edit answers', () => form.closest('dialog')?.scrollTo(0, 0))),
          ...(show.blocked ? [help(show.blocked)] : []),
          ...(!fixed && source?.amount && profile ? [help('Previous total ' + source.amount + ' · New total ' +
            profile.currency + ' ' + show.paper.sections.find(b => b.type === 'items').result.total)] : []),
          help('Design v' + show.number + (profile ? ' · ' + profile.name + ' v' + profile.number : '') +
            ' · ' + show.paper.paper + ' · Check the page size in the print dialog.'),
          h('div', { class: 'paper-preview' }, documentPaper(show.paper)));
      }
      result.scrollIntoView({ block: 'start' });
    }), { kind: 'main' });
    const build = () => {
      invalidate();
      answers = { ...template.answers }; reference = source?.number || ''; date = listed.today;
      if (customer) answers[template.fields.find(b => b.type === 'customer').id] = customer;
      profile = fromPrice ? template.profiles.find(p => p.id === fromPrice.id) : template.profiles?.[0];
      items = profile && (source ? structuredClone(listed.items) : fromPrice ? structuredClone(fromPrice.items) : [newItem(profile)]);
      const lines = stack();
      const draw = () => {
        invalidate();
        lines.replaceChildren(help(profile.currency + ' · ' + priceMode(profile.mode) + ' · Enter 12.50 or 12,50 without grouping.'),
          lineInputs(profile, items, draw, invalidate));
      };
      if (payment) lines.append(help('The receipt shows only this payment. The invoice calculation stays unchanged.'));
      else if (invoice) lines.append(help('Approved items and amounts are fixed. Check the invoice terms and due date before issuing.'),
        ...items.map(i => row(h('strong', {}, i.name), help(i.quantity + ' × ' + i.price + ' ' + profile.currency))));
      else if (profile) draw();
      const pick = profile && field('Pricing profile', h('select', { disabled: !!fromPrice || !!source, onchange: e => {
        if (items.some(i => i.price || i.name) && !window.confirm('Clear these items and change the pricing profile?')) {
          e.target.value = profile.id;
          return;
        }
        profile = template.profiles.find(p => p.id === e.target.value);
        items = [newItem(profile)];
        draw();
      } }, template.profiles.map(p => option(p.id, p.name, p === profile))));
      form.replaceChildren(...(source ? [h('section', { class: 'doc-source doc-stack' },
        h('strong', {}, [payment ? 'Payment for' : invoice ? 'Approved' : 'Changes requested', source.number, source.amount].filter(Boolean).join(' · ')),
        listed.message && h('p', { class: 'doc-message' }, listed.message),
        help(payment ? source.received + ' · ' + source.method + ' · The payment and customer are fixed.' :
          invoice ? 'The approved customer, items and totals are locked. Add the invoice details below.' :
          'The original stays on file. Share a fresh link if you need another customer decision.'),
        template.warnings.map(text => h('p', { class: 'banner warning' }, text)))] : []),
      help(template.ownerReview && template.mayIssue ?
        'Preview first. The owner must approve your request before Workshop issues a numbered copy.' : template.mayIssue ?
        'A preview is temporary. Review and issue to assign a number and keep a permanent copy.' : financialDraft(template.kind) ?
        'Draft only. This does not issue a document or record a payment.' :
        'Print or save a copy before closing. The answers are not saved in Workshop.'),
      h('div', { class: 'price-pair' },
        field('Reference', h('input', { type: 'text', maxlength: 80, value: reference, readonly: !!source, oninput: e => { reference = e.target.value; invalidate(); } })),
        field('Document date', h('input', { type: 'date', value: date, oninput: e => { date = e.target.value; invalidate(); } }), true)),
      ...template.fields.map(b => answer(b, value => { answers[b.id] = value; invalidate(); }, answers[b.id], fixed && b.type === 'customer')),
      ...(profile ? [pick, lines] : []));
    };
    const select = field('Document design', h('select', { onchange: e => {
      if ((reference || Object.values(answers).some(Boolean) || items?.some(i => i.name || i.price)) &&
          !window.confirm('Changing the design clears your edits. Continue?')) { e.target.value = template.id; return; }
      template = choices.find(t => t.id === e.target.value);
      build();
    } }, choices.map(t => option(t.id, t.name, t === template))));
    build();
    root.append(...(prospect ? [help('Linked to this prospect. Keep the customer name on the first line and add any address below it.')] : []),
      ...(!source && choices.some(t => t.mayIssue) ? [row(mine(), requests())] : []), select, form,
      row(preview, button('Cancel', () => close())), result);
    return root;
  }, { wide: true });
}
