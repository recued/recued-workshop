/** A staff member can practise independently, even after setup is closed.
 * These requests never enter the store of work to send when online again. */
import { button, h, sheet } from './ui.js';
import { request } from './staff-request.js';
import { exercise } from './exercise.js';

const help = (text) => h('p', { class: 'help' }, text);
const count = ({ index, total }) => index + ' of ' + total + ' steps done';
const business = card => card && h('details', { class: 'part' },
  h('summary', {}, 'Business details · ' + card.name),
  [card.phone, card.email, card.address, card.hours, card.zone + ' · ' + card.currency].filter(Boolean).map(text => h('p', {}, text)));

export function personalTraining(app, refresh, signOut) {
  let current, welcome, hidden, version = 0, loading = false;
  const reset = () => { version++; current = welcome = hidden = undefined; };
  const load = async (step) => {
    const id = app.me?.id, turn = ++version;
    if (!id || !app.me.training) return;
    loading = true;
    const response = await request('/api/training', step ? { ...step, action: 'my-step' } : { action: 'welcome' }, 'POST', 'sync-' + id);
    if (turn !== version || id !== app.me?.id) return;
    loading = false;
    if (response.why === 'out') { void signOut(response.lost === true); return; }
    if (response.ok && response.task) {
      current = id;
      welcome = response;
      refresh();
    } else if (!response.ok) {
      welcome = null;
      refresh();
    }
    return response;
  };
  const open = () => sheet('My training', (close) => {
    const box = h('div', { class: 'form my-training' }, help('Checking your progress…'));
    const run = async (step) => {
      const result = await load(step);
      if (!result || !box.isConnected) return;
      if (!result.ok) {
        const message = result.why === 'role' ? 'Ask the owner to check your role and the screens available to you.' :
          result.why === 'changed' ? 'Your progress changed on another device. Reload to continue.' :
            'Reconnect to Workshop to check your last saved step. Your work can stay open.';
        box.replaceChildren(h('p', { role: 'status' }, message), button('Reload training', () => run()));
        return;
      }
      if (result.hint) return result;
      const { name, role, description, task } = result;
      const back = button(task.step ? 'Finish later' : 'Back to work', () => close());
      box.replaceChildren(h('div', { class: 'welcome-heading' }, h('strong', {}, 'Welcome, ' + name), h('span', { class: 'chip' }, role)),
        h('p', {}, description), business(result.business), help('Workshop saves each completed step. Your setup owner can see your progress.'),
        exercise(task, run, [], 'You’ve finished the practice for this role. Your work is waiting on the same screen.'), back);
      const dialog = box.closest('dialog');
      if (dialog) dialog.scrollTop = 0;
    };
    void run();
    return box;
  });
  const banner = () => {
    if (!welcome?.task.step || hidden || !app.me?.training || app.me.id !== current) return;
    const { name, role, task } = welcome;
    return h('div', { class: 'training-welcome' },
      h('button', { type: 'button', onclick: open }, h('strong', {}, 'Welcome, ' + name + ' · ' + role),
        h('span', {}, task.index ? 'Continue practice · ' + count(task) : 'Try your first task with sample data')),
      button('Later', () => { hidden = true; refresh(); }, { kind: 'quiet' }));
  };
  const greet = () => { if (app.online && app.me?.training && !loading && !welcome) void load(); };
  return { reset, greet, banner, entry: () => app.me?.training && button('My training', open, { kind: 'quiet' }) };
}
