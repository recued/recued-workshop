/** The local owner can issue a saved request. Staff can review their own
 * submissions and cancel one before a decision. */
import { h, button, sheet, working } from './ui.js';
import { documentPaper } from './document-paper.js';
import { issuedCopy } from './document-history.js';

const stack = (...children) => h('div', { class: 'doc-stack' }, children);
const row = (...children) => h('div', { class: 'row' }, children);
const help = text => h('p', { class: 'help' }, text);
const warn = text => h('p', { class: 'banner warning', role: 'alert' }, text);
const main = { kind: 'main' };
const states = { pending: 'Awaiting owner', issued: 'Approved and issued', declined: 'Declined', cancelled: 'Cancelled' };
const description = r => [r.title, r.amount, r.customer, r.reference].filter(Boolean).join(' · ');
const time = at => new Date(at).toLocaleString();
const label = s => s.replaceAll('-', ' ').replace(/\b[a-z]/g, c => c.toUpperCase());
const failed = got => warn(got.say || 'Check the connection and reopen Approval requests to see the latest decision.');

function decide(state, request) {
  const publishing = state === 'issued', decline = state === 'declined';
  const name = publishing ? 'Approve and issue' : decline ? 'Decline request' : 'Cancel request';
  return sheet(name + '?', close => {
    const reason = h('textarea', { rows: 3, maxlength: 500, 'aria-label': 'Reason for declining' });
    const replace = publishing && request.source?.replace && request.source.number;
    const confirm = button(replace ? 'Replace and void ' + replace : 'Confirm decision',
      () => close({ state, message: reason.value.trim(), ...(replace && { replace }) }), { ...main, disabled: decline });
    reason.oninput = () => { confirm.disabled = !reason.value.trim(); };
    return stack(h('strong', {}, description(request)), help(publishing ?
      'This assigns the next number and keeps the reviewed copy. No payment is taken or message sent.' :
      'This ends the request without using a number. The staff member can prepare a new one.'),
    replace && warn('This will mark ' + replace + ' void as it issues the new copy. The earlier number stays used.'),
    decline && h('label', { class: 'field' }, 'Reason for declining', reason),
    row(button('Go back', () => close()), confirm));
  });
}

export function approvalRequests(send, owner = false, prospect) {
  return sheet(prospect ? 'Requests · ' + prospect : owner ? 'Approval requests' : 'My requests', close => {
    const list = stack(), alert = stack(), more = row();
    const filter = h('select', { 'aria-label': 'Request status', onchange: () => load() },
      h('option', { value: '' }, 'All requests'),
      Object.entries(states).map(([key, name]) => h('option', { value: key, selected: owner && key === 'pending' }, name)));
    let version = 0;
    const open = async id => {
      const got = await send({ action: 'reviewOpen', request: id });
      if (!list.isConnected) return;
      if (!got.ok) { alert.replaceChildren(failed(got)); return; }
      await sheet('Document request', done => {
        const root = stack(), issue = stack();
        const choose = (state, text) => {
          const control = button(text, () => working(control, async () => {
            const choice = await decide(state, got.request);
            if (!choice || !root.isConnected) return;
            const result = await send({ action: owner ? 'reviewDecide' : 'reviewCancel', request: id,
              proof: got.proof, confirmed: true, ...choice });
            if (!root.isConnected) return;
            if (result.ok) { render(result.request); load(); }
            else issue.replaceChildren(failed(result));
          }), state === 'issued' ? main : {});
          return control;
        };
        const openIssued = r => button('Open ' + r.number, async () => {
          const copy = await send({ action: 'copy', entry: r.issued });
          if (!root.isConnected) return;
          if (!copy.ok) issue.replaceChildren(failed(copy));
          else await sheet('Issued document', back => stack(issuedCopy(send, copy, owner), row(button('Back to request', () => back()))), { wide: true });
        }, main);
        function render(r) {
          const waiting = r.state === 'pending';
          root.replaceChildren(stack(
            row(h('strong', {}, 'Request ' + id), h('span', { class: 'chip' }, states[r.state]), r.number && openIssued(r)),
            help(r.name + ' · ' + label(r.app) + ' · ' + time(r.at)), h('strong', {}, description(r)),
            help([r.design + ' v' + r.version, r.pricing && r.pricing + ' v' + r.priceVersion, r.paid && 'Staff confirmed payment'].filter(Boolean).join(' · ')),
            r.source && help([(r.source.step === 'receipt' ? 'Payment for ' : r.source.step === 'invoice' ? 'Approved amount from ' : 'Revision of ') +
              r.source.number, r.source.amount].filter(Boolean).join(' · ')),
            got.customerMessage && h('p', { class: 'doc-message' }, got.customerMessage),
            waiting && r.source?.replace && warn('Approving this revision will mark ' + r.source.number + ' void.'),
            r.decided && help('Decision recorded ' + time(r.decided)), r.message && h('p', {}, r.message),
            waiting && got.outdated && warn('The design, prices or staff access changed. Start a new request.'),
            h('div', { class: 'paper-preview' }, documentPaper(got.paper)), issue,
            row(waiting && owner && !got.outdated && choose('issued', 'Approve and issue'),
              waiting && (owner ? choose('declined', 'Decline request') : choose('cancelled', 'Cancel request')),
              button('Back to requests', () => done()))));
          root.closest('dialog')?.scrollTo(0, 0);
        }
        render(got.request);
        return root;
      }, { wide: true });
    };
    async function load(before) {
      const turn = ++version;
      more.replaceChildren();
      if (!before) list.replaceChildren();
      alert.replaceChildren(help('Checking requests…'));
      const result = await send({ action: 'reviewList', state: filter.value, before });
      if (turn !== version || !list.isConnected) return;
      if (!result.ok) { alert.replaceChildren(failed(result)); return; }
      alert.replaceChildren();
      list.append(...result.rows.map(r => h('div', { class: 'doc-history-item' },
        h('div', {}, h('strong', {}, description(r)), help([states[r.state], r.number, r.name, label(r.app), time(r.at)].filter(Boolean).join(' · '))),
        button('Open request ' + r.id, () => open(r.id)))));
      if (!list.childElementCount) list.append(help('No matching requests.'));
      if (result.more) more.append(button('Show earlier', () => load(result.rows.at(-1).id)));
    }
    queueMicrotask(() => load());
    return stack(help(owner ? 'Review the exact copy before assigning a number. Declining leaves a reason for staff.' :
      'Check the owner’s decision or cancel a pending request. Only approved copies receive numbers.'),
    row(filter, button('Refresh requests', () => load())), alert, list, more, row(button('Close requests', () => close())));
  }, { wide: true });
}
