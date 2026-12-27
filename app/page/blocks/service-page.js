import { newTap } from '../fields.js';
import { button, group, h, working } from '../ui.js';
import { completionReport } from './visit-report.js';
import { priceLabel } from './visit.js';

const field = (label, input) => h('label', { class: 'field' }, h('span', { class: 'label' }, label), input);
const photoData = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result.split(',')[1]);
  reader.onerror = reject;
  reader.readAsDataURL(file);
});
const format = (at) => new Date(at).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' });

export function servicePage(visit, ask, refresh) {
  const { title, stage, at, revision, page, report } = visit, price = priceLabel(visit);
  const open = stage !== 'Completed', form = h('div'), status = h('p', { role: 'status' });
  const controls = h('div', { class: 'row' });
  let editing = false;
  const option = (action, label, help) => button(label, () => {
    editing = true; controls.hidden = true; status.textContent = '';
    const tap = newTap(), name = h('input', { type: 'text', autocomplete: 'name', required: true, maxlength: 100 });
    const details = h('textarea', { rows: 3, maxlength: 1000 }), photo = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp' });
    const close = () => { editing = false; form.replaceChildren(); controls.hidden = false; };
    const send = button(action === 'approve' ? 'Approve ' + price : 'Send to office', (e) => working(e.currentTarget, async () => {
      if (!name.value.trim()) { name.focus(); status.textContent = 'Enter your name first.'; return; }
      if (['another', 'reschedule'].includes(action) && !details.value.trim()) { details.focus(); status.textContent = 'Add the details first.'; return; }
      const body = { action, tap, revision, page, name: name.value, detail: details.value };
      if (action === 'photo') {
        const file = photo.files[0];
        if (!file || !file.size || file.size > 5000000) { status.textContent = 'Choose a picture up to 5 MB.'; return; }
        try { body.photo = await photoData(file); } catch { status.textContent = 'Could not read this picture.'; return; }
      }
      status.textContent = 'Sending…';
      const got = await ask('reply', body);
      if (got.ok) {
        close(); status.textContent = ['another', 'reschedule'].includes(action)
          ? 'Request received. The office will confirm the time.' : 'Thank you. The office received your reply.';
      } else if (['changed', 'link'].includes(got.why)) {
        close(); status.textContent = 'The visit has changed. Refresh before replying.';
      } else status.textContent = got.why === 'picture' ? 'Choose a JPEG, PNG or WebP image.' : got.why === 'asked'
        ? 'Waiting for the office to allow this action.' : 'Could not confirm delivery. Check the connection and try again.';
    }), { kind: 'main' });
    form.replaceChildren(group(label, h('p', {}, help), field('Your name', name),
      ['another', 'reschedule', 'photo'].includes(action) && field(action === 'reschedule' ? 'Preferred date and time' : 'Details', details),
      action === 'photo' && field('Picture up to 5 MB', photo),
      h('div', { class: 'row' }, send, button('Cancel', () => { close(); status.textContent = ''; }))));
    name.focus();
  }, { kind: action === 'confirm' ? 'main' : 'plain' });
  if (open) {
    if (at) controls.append(option('confirm', 'Confirm visit', 'I confirm the visit for ' + format(at) + '.'));
    controls.append(option('reschedule', 'Request another time', 'Your visit stays as shown until the office confirms a change.'));
    if (price) controls.append(option('approve', 'Approve work', 'I approve ' + title + ' for ' + price + '.'),
      option('decline', 'Decline work', 'I decline the proposed work for ' + price + '.'));
  }
  controls.append(option('photo', 'Send a photo', 'Show the team the problem. Only include what they need for this job.'),
    option('another', 'Request another visit', 'Describe what you need and when you are available.'));
  const el = h('div', { class: 'service-page' },
    h('section', { class: 'service-intro' }, h('span', { class: 'chip' }, stage), h('h1', {}, title),
      open && at && h('p', {}, format(at), h('br'), h('small', {}, Intl.DateTimeFormat().resolvedOptions().timeZone)),
      price && h('strong', {}, price)),
    report && completionReport(report, format), controls, form, status,
    h('div', { class: 'row' }, button('Refresh visit', refresh, { kind: 'quiet' }),
      h('p', { class: 'help' }, 'Anyone with this link can view and reply about this visit. Keep it private.')));
  return { el, editing: () => editing };
}
