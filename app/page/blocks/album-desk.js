/** Organiser controls. A name on a face is only a reference for suggestions. */
import { h, button, sheet, working } from '../ui.js';
import { crop } from './guest-review.js';

const help = (text) => h('p', { class: 'help' }, text);
const action = (label, task, kind = 'main') => {
  const control = button(label, () => void working(control, task), { kind });
  return control;
};
const check = (box, text) => h('label', { class: 'field check' }, box, h('span', {}, text));
const required = () => h('input', { type: 'checkbox', required: true });
const permission = 'I have permission to group faces in these event photos.';
const summary = (n) => n === 1 ? '1 photo' : `${n} photos`;

export const groupPermission = (title, count) => sheet('Group similar faces', (close) => {
  const agree = required();
  return h('div', {}, h('strong', {}, title), h('p', {}, `Compare faces in ${summary(count)} awaiting review on this computer. Name only guests who agreed. Suggested groups can be wrong.`),
    help('This adds no recipients and shares nothing. You can remove a reference later.'),
    check(agree, permission), action('Start grouping', () => { if (agree.reportValidity()) close(true); }));
});

export const groupList = ({ data, img, show, identify, open, register }) => {
  if (!data.groups.length) return null;
  const guests = data.people.filter((p) => !p.reference && !p.anchor);
  const grid = h('div', { class: 'face-grid' });
  const next = button('More faces', () => draw());
  const name = (group) => sheet('Identify a face', (close) => {
    let focus = group[0];
    const source = h('div', { class: 'face-source' });
    const select = (candidate) => {
      focus = candidate;
      source.replaceChildren(crop(img(focus.shot), focus.face), button('View full photo', () => show(focus.shot)));
      for (const [index, element] of [...strip.children].entries()) element.setAttribute('aria-pressed', String(group[index] === focus));
    };
    const strip = h('div', { class: 'face-strip' }, group.slice(0, 24).map((one, index) =>
      h('button', { type: 'button', 'aria-label': `Use face ${index + 1}`, onclick: () => select(one) }, crop(img(one.shot), one.face))));
    select(focus);
    const guest = h('select', { required: true, 'aria-label': 'Guest name' },
      h('option', { value: '' }, 'Choose a guest'), guests.map((one) => h('option', { value: one.id }, one.name)));
    const consent = required();
    const save = action('Suggest this guest', async () => {
      if (!guest.reportValidity() || !consent.reportValidity()) return;
      if (await identify({ photo: focus.shot.id, index: focus.index, id: guest.value, consent: true })) close();
    });
    return h('div', {}, h('strong', {}, `${summary(group.length)} · Choose a clear reference`), source,
      group.length > 1 && strip, group.length > 24 && help('Showing the first 24 examples.'),
      help('This face will suggest a name for similar faces in this event. Review each photo before sharing it.'),
      guests.length ? [guest, check(consent, 'I verified this face and the guest agreed to matching.'), save] :
        help(open ? 'Add a consenting guest by name first, then choose this face again.' : 'No eligible guest is available.'),
      open && button('Add a guest', () => { close(); void register(); }, { kind: 'quiet' }));
  });
  let shown = 0;
  const draw = () => {
    for (const group of data.groups.slice(shown, shown + 12)) {
      const { shot, face } = group[0];
      grid.append(h('button', { type: 'button', class: 'face-set', onclick: () => name(group), 'aria-label': `Identify face ${++shown} · ${summary(group.length)}` },
        crop(img(shot), face), h('strong', {}, summary(group.length)), h('span', {}, 'Identify')));
    }
    next.hidden = shown >= data.groups.length;
  };
  draw();
  return h('section', { class: 'face-list', 'aria-label': 'Unnamed faces' }, h('h3', {}, `Faces to identify · ${data.groups.length}`),
    help('Select a face to suggest a guest. Leave strangers and false detections unnamed.'), grid, next);
};

export const watchOptions = (title, folder, canGroup, match) => sheet('Watch camera folder', (close) => {
  const agree = required(), group = h('input', { type: 'checkbox' });
  const explain = h('div', { hidden: true }, check(agree, permission));
  group.onchange = () => { explain.hidden = !group.checked; };
  return h('div', {}, h('strong', {}, `${folder.title} → ${title}`),
    h('p', {}, `Import the current ${summary(folder.count)} and new exports from this folder and its subfolders. Files must finish writing first. Originals stay untouched.`),
    help('Keep People open on this event. Switching events, changing tabs in Workshop or closing the page stops watching.'),
    match && help('Workshop will check matches against this event’s references. You approve each photo.'),
    canGroup && check(group, 'Also group unnamed faces in this folder'), explain,
    action('Start watching', () => { if (!group.checked || agree.reportValidity()) close({ group: group.checked }); }));
});

const when = (cleanup) => cleanup?.expired ? (cleanup.done ? 'Local matching data removed' : 'Matching ended · cleanup pending')
  : cleanup ? `Cleanup scheduled for ${new Date(cleanup.due).toLocaleString()}` : 'No cleanup scheduled';

export const cleanupPlan = (event, cleanup, apply) => sheet('Photo cleanup', (close) => {
  const days = h('select', { 'aria-label': 'Remove matching data' },
    [[7, 'In 7 days'], [1, 'In 24 hours'], [30, 'In 30 days'], [90, 'In 90 days'], [0, 'Now']].map(([value, title]) => h('option', { value }, title)));
  const confirm = required();
  return h('div', {}, h('strong', {}, event.title), help(when(cleanup)),
    h('p', {}, 'End matching and permanently delete this event’s local selfies, reference previews, face groups and scan results. If Workshop is off, cleanup runs on its next start.'),
    help('Keeps event pictures, approvals, links and Recued records, including any earlier scan history. Backups, exports and other scanners are separate.'),
    days, check(confirm, 'I understand that matching will end for this event.'),
    action('Confirm cleanup', async () => { if (confirm.reportValidity() && await apply(Number(days.value))) close(); }),
    cleanup && button('Cancel scheduled cleanup', async () => { if (await apply(null)) close(); }, { kind: 'quiet' }));
});

export const dashboard = (event, coverage, delivery, go, cleanup) => sheet('Event dashboard', (close) => {
  const guests = coverage.people;
  const pending = coverage.shots.filter((shot) => shot.state === 'new');
  const sections = [
    ['Need a photo', guests.filter((p) => ['missing', 'again', 'taken'].includes(p.status))],
    ['Suggestions to check', guests.filter((p) => p.pending.length)],
    ['Approved for delivery', delivery.people.filter((p) => p.approved.length && !p.current)],
    ...(delivery.hasAddress === false ? [] : [
      ['Links ready', delivery.people.filter((p) => p.current && !p.sent && !p.attempting)],
      ['Check email', delivery.people.filter((p) => p.current && p.attempting && !p.sent)],
      ['Emailed', delivery.people.filter((p) => p.current && p.sent)],
    ]),
  ];
  const covered = guests.filter((p) => p.approved.length).length;
  const jump = (text, view) => button(text, () => { close(); go(view); });
  return h('div', { class: 'event-desk' }, h('strong', {}, event.title),
    h('p', {}, `Guests with approved photos · ${covered} of ${guests.length} · ${summary(pending.length)} awaiting review`),
    h('progress', { max: Math.max(1, guests.length), value: covered, 'aria-label': 'Guests with approved photos' }),
    sections.map(([label, people]) => h('details', {}, h('summary', {}, label, h('strong', {}, people.length)),
      help(people.map((p) => p.name).join(' · ') || 'Nobody here.'))),
    help('A guest may have both approved pictures and suggestions. A ZIP download does not confirm delivery.'),
    h('div', { class: 'row' }, jump('Review photos', 'review'), jump('Open delivery', 'share')),
    help(when(coverage.cleanup)), event.open ? help('Close check-in before scheduling cleanup.') :
      !coverage.cleanup?.expired && button('Photo cleanup', () => { close(); cleanup(); }));
}, { wide: true });
