/** A self-contained rehearsal before or after installation. Images ship with the
 *  app. No staff, recipe, upload, scanner, mail or guest endpoints are involved. */
import { button, h, sheet } from './ui.js';
import { practiceReview } from './blocks/shortlist.js';

const wrapUp = (explain, start, close, setup) => [
  h('h3', {}, 'How Recued makes this work'), h('ul', { class: 'practice-notes' }, explain.map((text) => h('li', {}, text))),
  h('div', { class: 'row' }, setup && button('Set up my own business', () => close('setup'), { kind: 'main' }),
    button('Try again', start), button('Finish practice', () => close(), { kind: 'quiet' })),
];

export const rehearse = async ({ title, steps, outcomes, explain, sessions, shortlist, companies }, setup = false) => {
  if (shortlist) return practiceReview(title, shortlist, setup, companies);
  if (sessions) {
    const chosen = await sheet(title, (close) => h('div', { class: 'form' },
      sessions.map((session) => button(session.title, () => close(session)))));
    const result = chosen && await rehearse(chosen, setup);
    return result === 'setup' && chosen.preset ? { preset: chosen.preset } : result;
  }
  return sheet(title, (close) => {
    const body = h('div', { class: 'practice-body' });
    const show = (i, result = 0) => {
      const final = i === steps.length;
      const [role, heading, detail, facts, ...actions] = final ? outcomes[result] : steps[i];
      const focus = h('h3', { tabindex: -1 }, heading);
      body.replaceChildren(
        h('div', { class: 'row' }, h('strong', { class: 'chip' }, role), final ? 'Practice complete' : `${i + 1} of ${steps.length}`),
        focus, h('p', {}, detail), h('div', { class: 'practice-card' }, facts.map((fact) => h('strong', {}, fact))),
        ...(final ? wrapUp(explain, () => show(0), close, setup) : [
          h('div', { class: 'row' }, actions.map((name, n) => button(name, () => show(i + 1, n), { kind: n ? 'plain' : 'main' })),
            i > 0 && button('Back', () => show(i - 1), { kind: 'quiet' })),
        ]));
      focus.focus();
    };
    show(0);
    return h('div', {}, h('p', { class: 'help' }, 'Practice only. No account needed. Nothing is saved or sent.'), body);
  }, { wide: true });
};

export const practice = (setup = false) => sheet('Practice event', (close) => {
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
        shots([...chosen], (_, img) => img), ...wrapUp([
          'Recued keeps guest details and photo decisions. The pictures stay on this computer.',
          'You approve each picture before it goes into a gallery.',
          'Organisers manage albums. Guests can open only the selection shared with them.',
          'Choose phone capture or a camera folder, local matching and how to deliver the pictures.',
        ], start, close, setup === true));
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
