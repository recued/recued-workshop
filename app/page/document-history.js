/** Owners can see all issued copies. The same view on a phone is limited
 * by the server to the signed-in person's current app and grants. */
import { button, copyText, h, note, sheet, working } from './ui.js';
import { balanceLine, paymentPanel } from './document-payments.js';
import { documentPaper, printDocument } from './document-paper.js';

const stack = (...items) => h('div', { class: 'doc-stack' }, items);
const row = (...items) => h('div', { class: 'row' }, items);
const help = text => h('p', { class: 'help' }, text);
const warning = text => h('p', { class: 'banner warning', role: 'alert' }, text);
const main = { kind: 'main' };
const when = ms => new Date(ms).toLocaleString();
const words = s => s.replaceAll('-', ' ').replace(/\b[a-z]/g, c => c.toUpperCase());
const metadata = entry => [entry.title, entry.amount, entry.customer, entry.reference].filter(Boolean).join(' · ');
const missed = reply => warning(reply.say || 'Reconnect and check your document access.');
const responses = { waiting: 'Awaiting customer', accepted: 'Customer approved', changes: 'Changes requested',
  declined: 'Customer declined', expired: 'Link expired', revoked: 'Link revoked' };
const progress = (next, state) => next.restricted ? 'Follow-up on file' : next.request ? 'Awaiting owner · Request ' + next.request :
  (state === 'accepted' ? 'Invoiced as ' : 'Revised as ') + next.number + (next.voided ? ' · Void' : '');

function confirmLink(entry, revoke) {
  const replace = entry.reply?.state === 'waiting';
  return sheet(revoke ? 'Revoke this link?' : 'Request customer approval', close => {
    const duration = h('select', { 'aria-label': 'Link expires after' }, [1, 3, 7, 14, 30].map(n =>
      h('option', { value: n, selected: n === 7 }, n + (n === 1 ? ' day' : ' days'))));
    return stack(h('strong', {}, entry.number + ' · ' + metadata(entry)),
      replace && warning('The current link will stop working immediately.'),
      !revoke && help('Anyone with the link can read this copy and respond once. Check the details before sharing it privately. No message is sent.'),
      !revoke && h('label', { class: 'field' }, 'Link expires after', duration),
      row(button('Cancel', () => close()), button(revoke ? 'Confirm revocation' : 'Create link',
        () => close({ days: Number(duration.value) }), main)));
  });
}

function showLink({ entry, link, qr }) {
  return sheet('Private review link', close => {
    const address = h('input', { type: 'text', readonly: true, 'aria-label': 'Review link', value: link });
    const copy = button('Copy link', async () => {
      if (await copyText(link)) note('Link copied.');
      else { address.select(); note('Copy the selected address.'); }
    }, main);
    return stack(h('strong', {}, entry.number + ' · ' + metadata(entry)),
      help('Share only with the intended customer. Anyone with the link can respond until ' + when(entry.reply.expires) + '.'),
      qr && h('img', { class: 'doc-share-key', alt: 'Scan to review this document', src: qr }), address,
      help('Copy it now. After closing, you can replace the link or revoke it.'),
      row(copy, button('Done', () => close())));
  });
}

function voidReason(entry) {
  return sheet('Void ' + entry.number + '?', close => {
    const reason = h('textarea', { rows: 3, maxlength: 400, 'aria-label': 'Reason for voiding' });
    const confirm = button('Confirm void', () => close(reason.value.trim()), { disabled: true, ...main });
    reason.oninput = () => { confirm.disabled = !reason.value.trim(); };
    return stack(h('strong', {}, metadata(entry)),
      help('This permanently marks the copy void. Its number stays used. Printed files, payments and accounting records are unchanged.'),
      h('label', { class: 'field' }, 'Reason for voiding', reason), help('Only the owner can see this reason.'),
      row(button('Cancel', () => close()), confirm));
  });
}

export function issuedCopy(send, initial, owner = false, changed = () => {}) {
  const root = stack();
  function display({ entry, paper, canInvite, hasAddress, follow, next, account }, notice) {
    const copy = { action: 'copy', entry: entry.id };
    const alert = h('div');
    const reply = entry.reply;
    const waiting = reply?.state === 'waiting';
    const canShare = canInvite && (!reply || waiting || ['expired', 'revoked'].includes(reply.state));
    const reload = async () => {
      const next = await send(copy);
      if (!root.isConnected) return;
      if (!next.ok) { root.replaceChildren(missed(next)); return; }
      display(next);
      changed();
    };
    const refresh = button('Refresh response', () => working(refresh, reload));
    const prepare = source => {
      const label = source.step === 'receipt' ? 'Prepare receipt' : source.step === 'invoice' ? 'Prepare invoice' : 'Prepare revision';
      const action = button(label, () => working(action, async () => {
        const options = await send({ action: 'follow', source });
        if (!action.isConnected) return;
        if (!options.ok) { alert.replaceChildren(missed(options)); return; }
        const { documentForm } = await import('./document-staff.js');
        await documentForm(send, options, { owner });
        if (root.isConnected) await reload();
      }), main);
      return action;
    };
    const related = (label, id) => {
      const show = button(label, () => working(show, async () => {
        const linked = await send({ action: 'copy', entry: id });
        if (!show.isConnected) return;
        if (!linked.ok) { alert.replaceChildren(missed(linked)); return; }
        display(linked);
        root.closest('dialog')?.scrollTo(0, 0);
      }));
      return show;
    };
    const linkAction = revoke => {
      const control = button(revoke ? 'Revoke link' : waiting ? 'Replace link' : 'Create review link', () => working(control, async () => {
        const choice = await confirmLink(entry, revoke);
        if (!choice || !control.isConnected) return;
        const next = await send({ ...copy, action: revoke ? 'revokeLink' : 'invite', previous: reply?.id,
          number: entry.number, ...choice, confirmed: true });
        if (!control.isConnected) return;
        if (!next.ok) { alert.replaceChildren(missed(next)); return; }
        display(next);
        changed();
        if (next.link) await showLink(next);
      }));
      return control;
    };
    const customer = (reply || canShare) && stack(
      row(h('strong', {}, 'Customer review'), reply && h('span', { class: 'chip' }, responses[reply.state])),
      reply && help('Link created by ' + reply.sender + ' · ' + when(reply.created) +
        (reply.ended ? ' · ' + (reply.respondent || 'Closed') + ' · ' + when(reply.ended) : ' · Expires ' + when(reply.expires))),
      reply?.message && h('p', { class: 'doc-message' }, reply.message),
      canShare && !hasAddress && help('Set up this app’s customer address before creating a private link.'),
      next && help(progress(next, reply.state)),
      (canShare || waiting || follow || next) && row(canShare && hasAddress && linkAction(false),
        canShare && waiting && linkAction(true), follow && prepare(follow), next?.entry && related('View ' + next.number, next.entry), refresh));
    const print = button('Print or save PDF', () => working(print, async () => {
      const next = await send(copy);
      if (!root.isConnected) return;
      if (!next.ok) { root.replaceChildren(missed(next)); return; }
      if (JSON.stringify(next.paper) !== JSON.stringify(paper)) {
        display(next, 'The status changed. Review this copy before printing.');
        changed();
        return;
      }
      try { await printDocument(next.paper); }
      catch { alert.replaceChildren(warning('Print could not start. Check the logo and printer settings.')); }
    }), main);
    const cancel = button('Void document', () => working(cancel, async () => {
      const reason = await voidReason(entry);
      if (!reason || !root.isConnected) return;
      const result = await send({ ...copy, action: 'void', reason, number: entry.number, confirmed: true });
      if (!root.isConnected) return;
      if (!result.ok) { alert.replaceChildren(missed(result)); return; }
      display(result);
      changed();
    }), { kind: 'quiet' });
    root.replaceChildren(...[
      row(h('strong', {}, entry.number), h('span', { class: 'chip' }, paper.voided ? 'Void' : 'Issued'), print,
        owner && !paper.voided && !account?.payments.some(p => p.reversed == null) && (!next || next.voided) && cancel),
      help('Issued ' + when(entry.at) + ' by ' + entry.name + ' · ' + words(entry.app) + (entry.byOwner ? '' : ' · ' + words(entry.job))),
      help([entry.design + ' v' + entry.version, entry.pricing && entry.pricing + ' v' + entry.priceVersion,
        entry.paid && 'Payment confirmed', entry.approved && 'Owner approved request ' + entry.approved].filter(Boolean).join(' · ')),
      entry.source && row(help(entry.source.step === 'receipt' ? 'Payment for invoice' : entry.source.step === 'invoice' ? 'Invoice from approved document' : 'Revision of earlier document'),
        related('View ' + entry.source.number, entry.source.entry)),
      paper.voided && warning('Voided ' + when(entry.voided) + (entry.reason ? ' · ' + entry.reason : '')),
      notice && warning(notice), alert,
      account && !paper.voided && paymentPanel(entry, account, { send, related, prepare, reload,
        saved: result => { display(result); changed(); } }),
      account?.payments.some(p => p.reversed == null) && reply?.state === 'changes' &&
        help('Check the customer request with the owner. An invoice with confirmed payments cannot be replaced.'),
      customer, h('div', { class: 'paper-preview' }, documentPaper(paper)),
    ].filter(Boolean));
  }
  display(initial);
  return root;
}

export function documentHistory(send, owner = false, prospect, initialStatus = '') {
  return sheet(prospect ? 'Linked documents · ' + prospect : owner ? 'Issued documents' : 'My issued documents', close => {
    const search = h('input', { type: 'search', 'aria-label': 'Search issued documents', maxlength: 120,
      placeholder: 'Number, name, date or reference' });
    const status = h('select', { 'aria-label': 'Document status' },
      h('option', { value: '' }, 'All statuses'), h('option', { value: 'issued' }, 'Issued'), h('option', { value: 'void' }, 'Void'),
      h('option', { value: 'revise' }, 'Needs revision'), h('option', { value: 'bill' }, 'Ready to invoice'),
      h('option', { value: 'outstanding' }, 'Outstanding invoices'), h('option', { value: 'partial' }, 'Part paid'),
      h('option', { value: 'due' }, 'Invoices due today'),
      h('option', { value: 'overdue' }, 'Overdue invoices'), h('option', { value: 'settled' }, 'Paid in full'),
      Object.entries(responses).map(([value, label]) => h('option', { value }, label)));
    status.value = initialStatus;
    const list = stack(), more = row(), alert = h('div');
    let version = 0, criteria;
    const item = entry => {
      const open = button('Open ' + entry.number, () => working(open, async () => {
        const copy = await send({ action: 'copy', entry: entry.id });
        if (!list.isConnected) return;
        if (!copy.ok) { alert.replaceChildren(missed(copy)); list.closest('dialog')?.scrollTo(0, 0); return; }
        await sheet('Issued document', done => stack(issuedCopy(send, copy, owner, () => load()),
          row(button('Back to list', () => done()))), { wide: true });
      }));
      return h('div', { class: 'doc-history-item' }, h('div', {},
        row(h('strong', {}, metadata(entry)), entry.voided != null && h('span', { class: 'chip' }, 'Void'),
          entry.response && h('span', { class: 'chip' }, responses[entry.response])),
        entry.account && h('p', { class: entry.account.overdue ? 'doc-late' : 'help' }, balanceLine(entry.account)),
        help([when(entry.at), owner && entry.name, words(entry.app), entry.next && progress(entry.next, entry.response)].filter(Boolean).join(' · '))), open);
    };
    async function load(before) {
      const current = ++version;
      if (!before) {
        list.replaceChildren();
        criteria = { search: search.value, status: status.value };
      }
      more.replaceChildren();
      alert.replaceChildren(help('Looking up issued documents…'));
      const result = await send({ action: 'history', ...criteria, before });
      if (!list.isConnected || current !== version) return;
      if (!result.ok) { list.replaceChildren(); alert.replaceChildren(missed(result)); return; }
      alert.replaceChildren();
      list.append(...result.rows.map(item));
      if (!list.childElementCount) list.append(help('No issued documents match.'));
      if (result.more) more.append(button('Show earlier', () => load(result.rows.at(-1).id)));
    }
    status.onchange = () => load();
    search.onkeydown = event => { if (event.key === 'Enter') { event.preventDefault(); load(); } };
    queueMicrotask(() => load());
    return stack(help(owner ? 'All apps. Open a copy to follow up on a customer response, reprint or void it.' :
      'Your copies in this app, while you have access. Ask the owner for earlier copies if your access changes.'),
    h('div', { class: 'doc-search' }, search, status, button('Search', () => load(), main)), alert, list, more,
    row(button('Close list', () => close())));
  }, { wide: true });
}
