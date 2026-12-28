/** Drafts stay on the opted-in phone. Only an explicit Save can put work in
 * the outbox. A changed job can keep the wording, never its old signature. */
import { button, h, note, working } from '../ui.js';

export function draftOf(entry, row, who) {
  if (!entry || row.archived || entry.id !== row.id || entry.owner !== who ||
      row.assignee !== who || entry.client !== row.client) return;
  if (entry.kind === 'report' && entry.revision !== row._record.revision)
    return { summary: entry.value.summary, changed: true };
  return entry.value;
}

export function fieldDraft(d, row, kind, close) {
  const phone = d.phone;
  if (!phone?.on) return { value: {}, change() {}, controls: null, submit: (save) => save() };
  const { app } = d.ctx, owner = d.db.who;
  const value = phone.draft(row, kind) ?? {};
  const status = h('p', { class: 'help', role: 'status' },
    value.changed ? 'The job changed. Check the summary and ask the customer to sign again.' :
    Object.keys(value).length ? 'Draft restored from this phone.' : 'This draft stays on this phone until you save it.');
  const discard = button('Discard draft', (e) => working(e.currentTarget, async () => {
    if (!confirm('Discard this unfinished draft from this phone?')) return;
    try { await phone.keep(row, kind, owner, null); close(); }
    catch { note('Could not remove the draft.', 'danger'); }
  }), { kind: 'quiet' });
  let sequence = 0, busy = false;
  discard.hidden = !Object.keys(value).length;
  const change = (data) => {
    if (busy) return;
    const seq = ++sequence;
    status.textContent = 'Saving on phone…';
    phone.keep(row, kind, owner, data).then(() => {
      if (seq !== sequence) return;
      discard.hidden = !data;
      status.textContent = data ? 'Saved on phone · Draft' : 'Draft cleared.';
    }, () => {
      if (seq !== sequence) return;
      status.textContent = 'Draft could not be saved. Keep this open and free space on your phone.';
      void app.checkStorage?.();
    });
  };
  phone.remember(row.id, kind);
  const controls = h('div', {}, status, discard);
  const submit = async (save) => {
    const dialog = controls.closest('dialog');
    busy = true;
    dialog.inert = true;
    try { await save(); } finally { dialog.inert = false; busy = false; }
  };
  return { value, controls, change, submit };
}
