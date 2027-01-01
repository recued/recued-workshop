/** Work with the invoice's original currency. Totals, dates and permitted
 * actions come from the current register, including after a correction. */
import { button, h, sheet, working } from './ui.js';
import { paymentMethods } from './document-model.js';

const row = (...kids) => h('div', { class: 'row' }, kids);
const help = text => h('p', { class: 'help' }, text);
const field = (name, control) => h('label', { class: 'field' }, h('span', { class: 'label' }, name), control);
const main = { kind: 'main' };
const state = { unpaid: 'Unpaid', partial: 'Part paid', settled: 'Paid in full' };

export function balanceLine({ state: status, balance, currency, due, overdue }) {
  return [state[status], status !== 'settled' && currency + ' ' + balance + ' outstanding',
    status !== 'settled' && due && (overdue ? 'Overdue · Due ' : 'Due ') + due].filter(Boolean).join(' · ');
}

function edit(send, entry, account, payment) {
  const { currency, version, today, balance } = account;
  const tap = [...crypto.getRandomValues(new Uint8Array(18))].map(n => n.toString(16).padStart(2, '0')).join('');
  let saving = false;
  return sheet(payment ? 'Reverse payment' : 'Record payment', close => {
    const amount = h('input', { inputmode: 'decimal', maxlength: 20, autocomplete: 'off', required: true });
    const received = h('input', { type: 'date', max: today, value: today, required: true });
    const method = h('select', { required: true }, h('option', { value: '' }, 'Choose method'),
      paymentMethods.map(name => h('option', {}, name)));
    const reference = h('input', { maxlength: 120, autocomplete: 'off' });
    const reason = h('textarea', { required: true, maxlength: 400 });
    const error = h('div', { role: 'alert' });
    const confirm = button(payment ? 'Confirm reversal' : 'Confirm payment', () => working(confirm, async () => {
      if (!form.reportValidity()) return;
      saving = true;
      const result = await send({ entry: entry.id, number: entry.number, paymentVersion: version, confirmed: true,
        ...(payment ? { action: 'reversePayment', payment: payment.id, reason: reason.value.trim() } :
          { action: 'recordPayment', amount: amount.value.trim(), received: received.value, method: method.value,
            reference: reference.value.trim(), tap }) });
      saving = false;
      if (!form.isConnected) return;
      if (result.ok) close(result);
      else error.replaceChildren(h('p', { class: 'banner warning' },
        result.say || 'Save not confirmed. Cancel and refresh the balance before trying again.'));
    }), main);
    const form = h('form', { class: 'doc-stack', onsubmit: e => e.preventDefault() },
      h('strong', {}, [entry.number, entry.customer].filter(Boolean).join(' · ')),
      payment ? [help([currency + ' ' + payment.amount, payment.received, payment.method].join(' · ')),
        help('This corrects the balance and keeps the original payment on file. No refund is sent.'),
        field('Reason for reversal', reason)] :
        [help(currency + ' ' + balance + ' outstanding. Enter only money already received.'),
          field('Amount received · ' + currency, amount),
          button('Use full balance', () => { amount.value = balance; }, { kind: 'quiet' }),
          field('Date received', received), field('Payment method', method),
          field('Internal reference (optional)', reference),
          help('Visible in the register only. Leave out card and bank details.')],
      h('label', { class: 'row' }, h('input', { type: 'checkbox', required: true }),
        payment ? 'I checked this correction.' : 'I confirm this money was received.'),
      error, row(button('Cancel', () => { if (!saving) close(); }), confirm));
    return form;
  }, { canDismiss: () => !saving });
}

export function paymentPanel(entry, account, { send, saved, reload, related, prepare }) {
  const { currency, total, paid, balance, payments, canRecord } = account;
  const refresh = button('Refresh balance', () => working(refresh, reload));
  const update = payment => {
    const action = button(payment ? 'Reverse payment' : 'Record payment', () => working(action, async () => {
      const result = await edit(send, entry, account, payment);
      if (result && action.isConnected) saved(result);
    }), payment ? { kind: 'quiet' } : main);
    return action;
  };
  const value = (label, amount) => h('div', {}, help(label), h('strong', {}, currency + ' ' + amount));
  const line = p => {
    const { receipt } = p;
    return h('div', { class: 'doc-payment' },
      row(h('strong', {}, currency + ' ' + p.amount), h('span', {}, p.received + ' · ' + p.method),
        p.reversed != null && h('span', { class: 'chip' }, 'Reversed')),
      help([p.name, new Date(p.at).toLocaleString(), p.reference].filter(Boolean).join(' · ')),
      p.reversed != null ? help(['Reversed ' + new Date(p.reversed).toLocaleString(), p.reason].filter(Boolean).join(' · ')) :
        row(receipt?.restricted && help('Receipt activity on file'),
          receipt?.request && help('Receipt awaiting approval · Request ' + receipt.request),
          receipt?.entry && related('View ' + receipt.number + (receipt.voided ? ' · Void' : ''), receipt.entry),
          p.prepare && prepare(p.prepare), p.reverse && update(p)),
      receipt?.entry && !receipt.voided && help('To correct this payment, the owner must void the receipt first.'));
  };
  return h('section', { class: 'doc-stack doc-source', 'aria-label': 'Invoice payments' },
    row(h('strong', {}, 'Payments'), h('span', { class: 'chip' }, state[account.state]),
      account.due && account.state !== 'settled' && h('strong', { class: account.overdue ? 'doc-late' : '' },
        (account.overdue ? 'Overdue · Due ' : 'Due ') + account.due)),
    h('div', { class: 'doc-balance' }, value('Invoice total', total), value('Received', paid), value('Outstanding', balance)),
    row(canRecord && update(), refresh), payments.map(line));
}
