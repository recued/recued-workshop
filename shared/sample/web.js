import { h } from '../../app/page/ui.js';
import { day, move } from '../../app/page/blocks/register-clock.js';
import { calculatePrice } from '../../app/page/pricing.js';
import { explore } from './studio.js';
import { examples } from './model.js';

const host = document.querySelector('#demo');
const pictures = Array.from(document.querySelectorAll('#photos img'), image => image.src);
const start = choice => {
  const app = examples.find(e => e.id === choice.id);
  const panel = h('dialog', { class: 'lab-host lab-next', 'aria-label': 'Start my business' });
  panel.append(h('div', { class: 'lab lab-card' }, h('h2', {}, 'Start with ' + app.title),
    h('p', {}, 'Your real business starts empty. The practice records stay in this tab.'),
    h('ol', {}, h('li', {}, 'Download Workshop on a Windows or Mac computer.'),
      h('li', {}, 'Extract the ZIP and double-click Open Workshop.'),
      h('li', {}, 'Choose ' + app.title + ' and follow the setup guide. It checks whether you need Recued.')),
    h('a', { class: 'lab-download', href: 'https://github.com/recued/recued-workshop/releases/latest',
      target: '_blank', rel: 'noopener noreferrer' }, 'Find Workshop downloads'),
    h('button', { onclick: () => panel.close() }, 'Keep exploring')));
  document.body.append(panel);
  panel.addEventListener('close', () => panel.remove(), { once: true });
  panel.showModal();
};

const id = location.hash.slice(1);
explore(host, { h, tools: { day, move, calculatePrice }, pictures, start,
  initial: examples.find(app => app.id === id)?.id });
