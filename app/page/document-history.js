/** Owners can see all issued copies. The same view on a phone is limited
 * by the server to the signed-in person's current app and grants. */
import { button, h, sheet, working } from './ui.js';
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
  function display({ entry, paper }, notice) {
    const copy = { action: 'copy', entry: entry.id };
    const alert = h('div');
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
        owner && !paper.voided && cancel),
      help('Issued ' + when(entry.at) + ' by ' + entry.name + ' · ' + words(entry.app) + ' · ' + words(entry.job)),
      help([entry.design + ' v' + entry.version, entry.pricing && entry.pricing + ' v' + entry.priceVersion,
        entry.paid && 'Payment confirmed by staff'].filter(Boolean).join(' · ')),
      paper.voided && warning('Voided ' + when(entry.voided) + (entry.reason ? ' · ' + entry.reason : '')),
      notice && warning(notice), alert, h('div', { class: 'paper-preview' }, documentPaper(paper)),
    ].filter(Boolean));
  }
  display(initial);
  return root;
}

export function documentHistory(send, owner = false) {
  return sheet(owner ? 'Issued documents' : 'My issued documents', close => {
    const search = h('input', { type: 'search', 'aria-label': 'Search issued documents', maxlength: 120,
      placeholder: 'Number, name, date or reference' });
    const status = h('select', { 'aria-label': 'Document status' },
      h('option', { value: '' }, 'All statuses'), h('option', { value: 'issued' }, 'Issued'), h('option', { value: 'void' }, 'Void'));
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
        row(h('strong', {}, metadata(entry)), entry.voided != null && h('span', { class: 'chip' }, 'Void')),
        help([when(entry.at), owner && entry.name, words(entry.app)].filter(Boolean).join(' · '))), open);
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
    return stack(help(owner ? 'All apps. Open a copy to reprint it or mark it void.' :
      'Your copies in this app, while you have access. Ask the owner for earlier copies if your access changes.'),
    h('div', { class: 'doc-search' }, search, status, button('Search', () => load(), main)), alert, list, more,
    row(button('Close list', () => close())));
  }, { wide: true });
}
