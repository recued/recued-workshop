/** This listener can show one issued copy and take one response. The key
 * travels in the fragment and POST body, never in a path or query. */
import { button, h, note, sheet, wear, working } from './ui.js';
import { documentPaper, printDocument } from './document-paper.js';

wear({});
const root = document.querySelector('main');
const token = location.hash.slice(1);
const stack = (...children) => h('div', { class: 'doc-stack' }, children);
const help = text => h('p', { class: 'help' }, text);
const title = text => h('h1', {}, text);
const label = (text, control) => h('label', { class: 'field' }, h('span', { class: 'label' }, text), control);
const when = time => new Date(time).toLocaleString();
const choices = { accepted: 'Approve', changes: 'Request changes', declined: 'Decline' };
const results = { accepted: 'Approved', changes: 'Changes requested', declined: 'Declined' };
let generation = 0;
const send = async (action, body) => {
  try {
    const response = await fetch('./review', { method: 'POST', credentials: 'omit', cache: 'no-store',
      headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, token, action }),
      signal: AbortSignal.timeout(18000) });
    if (response.status === 404) return { gone: true };
    if (response.ok) return await response.json();
  } catch { /* A response can be lost after the decision was recorded. */ }
  return {};
};
function finish(result) {
  generation++;
  const info = result.gone ? [title('This link is unavailable'), help('It may have expired or been replaced. Ask the business for a current link.')] :
    result.ok ? [title(results[result.state]), h('strong', {}, result.number), help('Response recorded ' + when(result.at) + '.'),
      result.alreadyAnswered && help('Someone already answered. Your response did not replace the earlier decision.'),
      help('The business has the response. Contact them directly if you need to change it or get another copy.')] :
      [title('Check your connection'), help('We could not check the latest status. Check again before sending another response.'),
        button('Check again', load, { kind: 'main' })];
  root.replaceChildren(h('section', { class: 'review-card doc-stack' }, info));
  scrollTo(0, 0);
}
function review({ paper, proof, expires }) {
  const number = paper.documentNumber, total = paper.sections.find(s => s.type === 'items')?.result;
  const name = h('input', { type: 'text', autocomplete: 'off', maxlength: 100 });
  const message = h('textarea', { rows: 4, maxlength: 1000, placeholder: 'Required when requesting changes' });
  const error = h('p', { role: 'alert' });
  const summary = [paper.title, number, total && total.currency + ' ' + total.total].filter(Boolean).join(' · ');
  const choose = state => {
    const action = button(choices[state], () => working(action, async () => {
      error.textContent = '';
      if (!name.value.trim()) { error.textContent = 'Enter your name.'; name.focus(); return; }
      if (state === 'changes' && !message.value.trim()) {
        error.textContent = 'Describe the changes you need.'; message.focus(); return;
      }
      const reply = { proof, number, state, name: name.value.trim(), message: message.value.trim(), confirmed: true };
      const question = state === 'changes' ? 'Request changes to this document?' : choices[state] + ' this document?';
      const confirm = await sheet(question, close => stack(
        h('strong', {}, summary), h('p', {}, reply.name), reply.message && h('p', {}, reply.message),
        help('This is the only response for this document. The business will keep your name, answer, message and the time.'),
        h('div', { class: 'row' }, button('Go back', () => close(false)),
          button('Confirm response', () => close(true), { kind: 'main' }))));
      if (!confirm || !action.isConnected) return;
      root.replaceChildren(help('Checking your response…'));
      finish(await send('respond', reply));
    }), { kind: state === 'accepted' ? 'main' : 'plain' });
    return action;
  };
  const print = button('Print or save PDF', () => working(print, async () => {
    const check = await send('open');
    if (!print.isConnected) return;
    if (!check.ok || check.state !== 'waiting') return finish(check);
    if (check.proof !== proof) return load();
    try { await printDocument(check.paper); } catch { note('Check your print settings.', 'danger'); }
  }));
  root.replaceChildren(h('header', { class: 'review-head' }, title('Review your document'), print),
    h('div', { class: 'review-layout' },
      h('div', { class: 'paper-preview' }, documentPaper(paper)),
      h('section', { class: 'review-card doc-stack' }, h('h2', {}, 'Your response'),
        h('strong', {}, summary), help('Reply before ' + when(expires) + '. Save a copy before responding.'),
        label('Your name', name), label('Message', message), error,
        Object.keys(choices).map(choose), help('This records a decision only. No payment is taken.'))));
}
async function load() {
  const turn = ++generation;
  if (!/^[a-zA-Z0-9_-]{43}$/.test(token)) return finish({ gone: true });
  const result = await send('open');
  if (turn !== generation) return;
  if (!result.ok || result.state !== 'waiting') return finish(result);
  review(result);
}
addEventListener('hashchange', () => location.reload());
addEventListener('pageshow', event => { if (event.persisted) load(); });
addEventListener('pagehide', () => {
  generation++;
  root.replaceChildren();
  // Confirmation sheets live outside main. A restored tab must check the
  // current decision before showing anything, including a typed response.
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
});
void load();
