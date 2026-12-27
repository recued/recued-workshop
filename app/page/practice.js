/** A self-contained rehearsal before or after installation. Images ship with the
 *  app. No staff, recipe, upload, scanner, mail or guest endpoints are involved. */
import { button, h, sheet } from './ui.js';

export const practice = () => sheet('Practice event', (close) => {
  const body = h('div', { class: 'practice-body' });
  const panel = h('div', {}, h('p', { class: 'help' }, 'Sample suggestions and a fictional guest. Nothing is saved or sent. Close to discard the practice event.'), body);
  const images = ['portrait', 'wide'];
  const photo = (kind) => h('img', { src: `/practice-${kind}.jpg`, alt: kind === 'portrait' ? 'Sample portrait' : 'Sample wider photo' });
  const next = (title, go) => button(title, go, { kind: 'main' });
  const shots = (items, make) => h('div', { class: 'practice-grid' }, items.map((kind) => make(kind, photo(kind))));
  const stage = (title, detail, ...items) => {
    body.replaceChildren(h('h3', { tabindex: -1 }, title), h('p', {}, detail), ...items);
    body.firstChild.focus();
  };
  const start = () => stage('1 of 3 · Import camera photos', 'Try the photographer workflow with two exports. In a real event, confirm permission before grouping faces.',
    shots(images, (_, img) => img), next('Group sample faces', identify));
  const identify = () => stage('2 of 3 · Identify a guest', 'Sam Rivera agreed to matching. The same face appears in both photos. The scanner also flagged a suit patch, which you can leave unnamed.',
    h('div', { class: 'practice-person' }, photo('portrait'), h('strong', {}, '2 possible matches')), next('Identify as Sam Rivera', review));
  const review = () => {
    const chosen = new Set(), finish = next('Preview selection', () => {
      stage('Sam Rivera’s preview', `${chosen.size} approved · ${2 - chosen.size} held. In a real event you can download a ZIP or make a private link after checking the recipient.`,
        shots([...chosen], (_, img) => img), h('div', { class: 'row' }, next('Finish practice', () => close()), button('Try again', start)));
    });
    finish.disabled = true;
    stage('3 of 3 · Review Sam’s photos', 'Check each whole picture. Select only the ones you would approve for Sam.',
      shots(images, (kind, img) => h('label', {}, img, h('span', {}, h('input', { type: 'checkbox', onchange: (e) => {
        if (e.target.checked) chosen.add(kind); else chosen.delete(kind);
        finish.disabled = !chosen.size;
      } }), kind === 'portrait' ? ' Approve portrait' : ' Approve wider photo'))), finish);
  };
  start();
  return panel;
}, { wide: true });
