import { h, icon } from '../../app/page/ui.js';
import { readTable } from '../../app/page/blocks/roster.js';
import { day, move } from '../../app/page/blocks/register-clock.js';
import { calculatePrice } from '../../app/page/pricing.js';
import { explore } from './studio.js';
import { styleCard, planCard } from './choices.js';
import { examples } from './model.js';

const host = document.querySelector('#demo');
const openDesktop = 'Double-click Open Workshop.cmd on Windows, or open Recued Workshop on a Mac.';
const pictures = Array.from(document.querySelectorAll('#photos img'), image => image.src);
const start = choice => {
  const app = examples.find(e => e.id === choice.id);
  const panel = h('dialog', { class: 'lab-host lab-next', 'aria-label': 'Start my business' });
  const url = URL.createObjectURL(new Blob([styleCard(choice)], { type: 'application/json' }));
  const plan = (choice.form || choice.trade || choice.menu) && URL.createObjectURL(new Blob([planCard(choice)], { type: 'application/json' }));
  panel.append(h('div', { class: 'lab lab-card' }, h('h2', {}, 'Start with ' + app.title),
    h('p', {}, 'Your real business starts empty. The practice records stay in this tab.'),
    h('ol', {}, h('li', {}, 'On Windows, extract the desktop ZIP and open the Recued Workshop folder. On a Mac, drag Recued Workshop into your Applications folder. ', openDesktop),
      h('li', {}, 'On Linux, follow the instructions in app/SETUP.md in the Workshop source folder.'),
      h('li', {}, 'Keep the command window, the terminal or Recued Workshop open while you finish setup in your browser.'),
      h('li', {}, 'Choose ' + app.title + ' and follow the setup guide. It checks whether you need Recued.')),
    h('a', { class: 'lab-download', href: 'https://github.com/recued/recued-workshop/releases/latest',
      target: '_blank', rel: 'noopener noreferrer' }, 'Find Workshop downloads'),
    h('p', {}, 'Optional · Save just the app choice, display name and colour. In Workshop choose Open demo style to preview them.'),
    h('a', { class: 'lab-download', href: url, download: 'workshop-style.json' }, 'Save demo style'),
    plan && [h('p', {}, 'Or keep your starting choices, reusable form and service menu. Filled answers and sample work stay here. Choose Open demo style in Workshop.'),
      h('a', { class: 'lab-download', href: plan, download: 'workshop-plan.json' }, 'Save my setup')],
    h('button', { onclick: () => panel.close() }, 'Keep exploring')));
  document.body.append(panel);
  panel.addEventListener('close', () => { URL.revokeObjectURL(url); if (plan) URL.revokeObjectURL(plan); panel.remove(); }, { once: true });
  panel.showModal();
};

document.querySelector('.lab-web strong').prepend(icon('workshop'));
const id = location.hash.slice(1);
explore(host, { h, icon, tools: { readTable, day, move, calculatePrice }, pictures, start,
  together: () => {
    const panel = h('dialog', { class: 'lab-host lab-next', 'aria-label': 'Try together' });
    panel.append(h('div', { class: 'lab lab-card' }, h('h2', {}, 'Try on two devices'),
      h('p', {}, openDesktop, ' On Linux, run npm run manager in the installed Workshop folder. No Recued connection is needed.'),
      h('p', {}, 'Choose Explore a sample business, pick an app, then choose Try together. Scan the code on the same trusted Wi-Fi.'),
      h('button', { onclick: () => panel.close() }, 'Keep exploring')));
    document.body.append(panel);
    panel.addEventListener('close', () => panel.remove(), { once: true });
    panel.showModal();
  },
  initial: examples.find(app => app.id === id)?.id });
