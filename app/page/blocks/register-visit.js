import { button, copyText, group, h, note, sheet, working } from '../ui.js';
import { newTap } from '../fields.js';
import { check, choose, field, line } from './register-editor.js';
import { price, showDate } from './register-model.js';
import { priceLabel, reportOf, visits, when } from './visit.js';
import { completionReport, signature } from './visit-report.js';
import { fieldDraft } from './field-draft.js';

const hint = (text) => h('p', { class: 'help' }, text);
const submit = (label, run) => button(label, (e) => working(e.currentTarget, run), { kind: 'main' });
export function finish(d, job, notes) {
  return sheet('Check out and complete', (close) => {
    const draft = fieldDraft(d, job, 'report', close);
    const summary = h('textarea', { rows: 4, maxlength: 2000, required: true, value: draft.value.summary ?? '' });
    const name = h('input', { type: 'text', maxlength: 100, autocomplete: 'off', value: draft.value.name ?? '' });
    const keep = () => {
      const ink = pad.paths();
      draft.change(summary.value || name.value || ink.length ? { summary: summary.value, name: name.value, ink } : null);
    };
    const signed = h('input', { type: 'checkbox', autocomplete: 'off' }), pad = signature(draft.value.ink, keep);
    summary.oninput = name.oninput = () => {
      if (pad.paths().length) { pad.reset(); note('The report changed. Please sign again.'); }
      signed.checked = false;
      keep();
    };
    const elapsed = visits(notes, Date.now());
    return h('div', { class: 'rg-form' },
      hint('The customer can see this report on their private link. Keep internal notes and personal details out of the summary.'),
      field('Work completed', summary),
      hint(elapsed.segments.length ? elapsed.minutes + ' min on site so far, including earlier visits.' : 'No check-in recorded for this visit.'),
      group('Customer acceptance · optional',
        field('Customer name', name), hint('Sign below or type your name and check the box.'),
        pad.canvas, line(pad.clear), check('I accept the completed work and agree to save my signature with the report.', signed)),
      draft.controls,
      submit('Save and complete', async () => {
        if (!summary.value.trim()) { summary.focus(); return note('Describe the work completed.', 'danger'); }
        const signer = name.value.trim(), ink = pad.paths();
        if ((signer || ink.length || signed.checked) && !(signed.checked && signer))
          return note('Include the customer’s name and acceptance, or leave the signature section empty.', 'danger');
        const completed = new Date().toISOString(), { minutes } = visits(notes, completed);
        const report = JSON.stringify({ summary: summary.value.trim(), completed, minutes, name: signer, ink });
        if (!reportOf(report)) return note('Check the summary and signature.', 'danger');
        await draft.submit(async () => {
          if (await d.change(job, { state: 'Completed', occurred: completed, report })) close();
        });
      }));
  }).then(() => d.phone?.closed(d.page.id));
}

export function visitHistory(notes, state) {
  const history = visits(notes, state === 'Working' ? Date.now() : undefined);
  return [history.segments.length > 0 && group('Time on site · ' + history.minutes + ' min',
    history.segments.map(({ start, end, by }, i) => hint([by, showDate(start),
      state === 'Working' && i === history.segments.length - 1 ? 'Checked in' : showDate(end)].join(' · ')))),
    notes.filter((n) => n.event === 'Completed').map((n) => {
      const report = reportOf(n.report);
      return report && completionReport(report, showDate);
    })];
}

export function replyInfo(d, row, n) {
  if (n.event !== 'customer' || d.field || row.archived || !row.requests?.includes(n)) return null;
  return button('Mark reviewed', (e) => working(e.currentTarget, async () => {
    if (await d.write('notes', { id: row.id, tap: newTap(), reviewed: n.id,
      message: 'Reviewed customer reply from ' + showDate(when(n)) }, 'Review customer reply')) await d.load();
  }), { kind: 'quiet' });
}

export function manageLink(d, job) {
  const { db } = d;
  const prior = db.links?.find((p) => p.id === job.id);
  const active = prior?.enabled && prior.expires > Date.now() && prior.client === job.client;
  return sheet('Private customer link', (close) => {
    const title = h('textarea', { rows: 2, maxlength: 240, value: prior?.title ?? '' });
    const days = choose([['1', '1 day'], ['7', '7 days'], ['30', '30 days'], ['90', '90 days']], '30');
    const priced = h('input', { type: 'checkbox', checked: prior?.priced && price(job) !== '' });
    const currency = h('input', { type: 'text', maxlength: 3, placeholder: 'CAD', value: prior?.currency || '' });
    const update = async (enabled) => {
      const code = currency.value.trim().toUpperCase();
      if (enabled && !title.value.trim()) return note('Describe the visit for your customer.', 'danger');
      if (enabled && priced.checked && !/^[A-Z]{3}$/.test(code)) return note('Enter a three-letter currency such as CAD.', 'danger');
      if (active && !confirm('The old link will stop working immediately. Continue?')) return;
      const ok = await d.write('shareJob', { id: job.id, tap: newTap(), seen: prior?._record.revision ?? 0,
        job_rev: job._record.revision, title: enabled ? title.value.trim() : prior.title, days: Number(days.value), enabled,
        priced: enabled && priced.checked, currency: code }, 'Manage private link');
      if (!ok) return;
      await d.load(); close();
      const current = d.db.entries.get(job.id);
      if (enabled && current && !d.stale) manageLink(d, current);
      else note(enabled ? 'Refresh to see the link.' : 'Customer link turned off.');
    };
    return h('div', { class: 'rg-form' },
      active && group('Available until ' + showDate(prior.expires), h('strong', {}, prior.title),
        prior.priced && prior.price === job.amount && hint(priceLabel(prior)),
        prior.url && [field('Customer link', h('input', { type: 'text', readOnly: true, value: prior.url, onclick: (e) => e.target.select() })),
          button('Copy link', async () => note(await copyText(prior.url) ? 'Copied.' : 'Select the link to copy it.'))],
        button('Turn off link', (e) => working(e.currentTarget, () => update(false)))),
      !db.canShare ? hint('Set up a customer address and customer page access in Workshop first.') : [
        hint('Anyone with the link can see the description, visit time, progress and completion report including a signature. They can reply or send photos. No staff notes, contact details or files are shared.'),
        field('Customer description', title), field('Link expires after', days),
        price(job) !== '' && [check('Include ' + price(job) + ' for customer approval', priced), field('Currency code', currency)],
        submit(active ? 'Replace link' : 'Create link', () => update(true)),
        hint('Copy the link and send it to the customer yourself.')]);
  });
}
