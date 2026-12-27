/** One guest's pending photos. The whole picture is always available beside the
 *  comparison. Only an explicitly selected single-face portrait can join a batch. */
import { button, h, icon, working } from '../ui.js';
import { guestSection } from './collection.js';

const help = (text) => h('p', { class: 'help' }, text);
const action = (title, doIt, options) => {
  const el = button(title, () => void working(el, doIt), options);
  return el;
};
const forPerson = (face, id) => face.people.includes(id);

/** Keep the overlay relative to the rendered image, including a letterboxed portrait.
 *  No derived face images are stored or sent to guests. */
export const highlighted = (image, shot, id) => {
  if (!shot.faces?.length) return image;
  const marks = shot.faces.map((face) => {
    const [x, y, w, hgt] = face.box;
    const mark = h('span', { class: 'guest-box' + (id && forPerson(face, id) ? ' focus' : ''), 'aria-hidden': true });
    Object.assign(mark.style, { left: x * 100 + '%', top: y * 100 + '%', width: w * 100 + '%', height: hgt * 100 + '%' });
    return mark;
  });
  return h('span', { class: 'guest-image' }, image, marks);
};

export const crop = (image, face, standalone = true) => {
  if (standalone) image.loading = 'eager';
  const cut = h('canvas', { class: 'guest-cut', width: 180, height: 180, role: 'img', 'aria-label': 'Detected face' });
  const paint = () => {
    const [x, y, width, height] = face.box, w = image.naturalWidth, hgt = image.naturalHeight;
    const size = Math.min(w, hgt, Math.max(width * w, height * hgt) * 1.45);
    const start = (centre, limit) => Math.max(0, Math.min(limit - size, centre - size / 2));
    cut.getContext('2d').drawImage(image, start((x + width / 2) * w, w), start((y + height / 2) * hgt, hgt), size, size, 0, 0, cut.width, cut.height);
  };
  if (image.complete && image.naturalWidth) paint(); else image.addEventListener('load', paint, { once: true });
  return cut;
};

export const guestReview = ({ data, state, portrait, img, inspect, approve, reject, retake, byPhoto }) => {
  const guests = data.people.filter((p) => p.pending.length);
  const open = data.shots.filter((shot) => shot.state === 'new');
  const unmatched = open.filter((shot) => !shot.names.length).length;
  const area = h('section', { class: 'guest-work' });
  const message = state.report && h('p', { class: `banner ${state.problem ? 'warning' : 'success'}`, role: 'status' }, state.report);
  const unassigned = unmatched > 0 && button(`Check unmatched photos (${unmatched})`, byPhoto, { kind: 'quiet', icon: 'picture' });
  if (!guests.length) {
    state.person = null;
    state.picks.clear();
    return h('div', {}, message, h('div', { class: 'album-empty' }, icon(open.length ? 'find' : 'check'),
      h('h2', {}, open.length ? 'No suggested guests left' : 'Review complete'),
      help(open.length ? 'Choose names for the remaining photos individually.' : 'All photos are approved or on hold.'), unassigned));
  }
  const pick = (p) => {
    if (state.person !== p.id) state.picks.clear();
    state.person = p.id;
    const valid = p.pending.filter((one) => guestSection(one, p.id) === 'portrait');
    const available = new Set(valid.map((one) => one.key));
    for (const key of state.picks) if (!available.has(key)) state.picks.delete(key);
  };
  // Keep the previous order when the last pending photo is resolved.
  const person = guests.find((p) => p.id === state.person) ?? guests.find((p) => p.id === state.next) ?? guests[0];
  const draw = (p) => {
    pick(p);
    const next = guests[(guests.indexOf(p) + 1) % guests.length];
    state.next = next.id;
    const picks = state.picks;
    const selectedShots = () => p.pending.filter((shot) => picks.has(shot.key) && guestSection(shot, p.id) === 'portrait');
    const accept = action('Approve selected', async () => {
      const selected = selectedShots();
      if (!selected.length) return;
      area.inert = true;
      try { await approve(p, selected, accept); } finally { area.inert = false; }
    }, { kind: 'main', icon: 'check' });
    const update = () => {
      accept.disabled = picks.size === 0;
      accept.querySelector('span').textContent = `Approve selected (${picks.size})`;
    };
    const cards = (shot, group) => {
      const image = img(shot), focus = shot.faces?.find((face) => forPerson(face, p.id));
      const number = p.pending.indexOf(shot) + 1;
      const choose = h('input', { type: 'checkbox', checked: picks.has(shot.key), 'aria-label': `Select portrait ${number}`,
        onchange: () => { if (choose.checked) picks.add(shot.key); else picks.delete(shot.key); update(); } });
      return h('article', { class: 'guest-card' },
        h('button', { type: 'button', class: 'guest-open', 'aria-label': `Review photo ${number} for ${p.name}`, onclick: () => inspect(shot, p.id) },
          h('span', { class: 'guest-shot' }, highlighted(image, shot, p.id)),
          focus ? h('span', { class: 'guest-pair' }, h('span', {}, portrait(p), 'Reference'), h('span', {}, crop(image, focus, false), 'Detected'))
            : h('span', { class: 'help' }, 'Check the full picture'),
          shot.warning && h('span', { class: 'chip warning' }, shot.warning)),
        h('div', { class: 'guest-actions' },
          group === 'portrait' ? h('label', {}, choose, 'Select')
            : button('Review', () => inspect(shot, p.id), { kind: 'plain' }),
          reject && action('Wrong person', async () => {
            if (confirm(`Remove the suggestion for ${p.name} in this photo? Other names will stay.`)) await reject(p, shot);
          }, { kind: 'quiet' })));
    };
    const section = (kind, title) => {
      const list = p.pending.filter((one) => guestSection(one, p.id) === kind);
      return list.length ? h('section', { class: 'guest-section' }, h('h3', {}, title, h('span', { class: 'count' }, ` · ${list.length}`)),
        h('div', { class: 'guest-grid' }, list.map((one) => cards(one, kind)))) : null;
    };
    const portraits = section('portrait', 'Portraits'), others = [section('group', 'Group photos'), section('check', 'Check individually')].filter(Boolean);
    const sections = portraits && others.length ? [h('div', { class: 'guest-split' }, portraits, h('div', { class: 'guest-other' }, others))] : [portraits, ...others].filter(Boolean);
    update();
    const named = h('div', { class: 'guest-named' }, portrait(p),
      h('div', {}, h('h2', {}, p.name), help(`${p.pending.length} to review · ${p.approved.length} approved`)));
    const bar = h('div', { class: 'guest-bar' }, named,
      h('div', { class: 'row' }, retake && button('Request retake', () => retake(p), { kind: 'quiet' }),
        guests.length > 1 && button('Next guest', () => draw(next), { icon: 'next' })));
    const picker = h('select', { 'aria-label': 'Choose guest', onchange: () => draw(guests.find((g) => g.id === picker.value)) },
      guests.map((g, i) => h('option', { value: g.id, selected: p.id === g.id }, `${i + 1}. ${g.name} (${g.pending.length})`)));
    const menu = h('div', { class: 'guest-controls' }, picker, accept);
    area.replaceChildren(bar, menu, help('Select portraits to approve for this guest. Open groups and uncertain matches to check each recipient.'), ...sections);
  };
  draw(person);
  return h('div', { class: 'guest-review' }, message, area, unassigned);
};
