/** Current source summaries live only on the open contact. A page can be
 * empty when its links belong to other apps or are no longer available. */
import { button, group, h } from '../ui.js';
import { showDate } from './register-clock.js';

export async function linkedPage(read, active, next = '', visited = new Set()) {
  for (let page = 0; page < 3; page++) {
    if (!active()) return null;
    if (visited.has(next)) throw new Error('Refresh the list to continue.');
    visited.add(next);
    const reply = await read(next);
    if (!active()) return null;
    if (!reply.ok) throw new Error(['off', 'out'].includes(reply.why) ? 'This view is no longer available.' :
      'Could not check this app. Check your connection and refresh.');
    next = reply.cursor;
    if (next && visited.has(next)) throw new Error('Refresh the list to continue.');
    if (reply.items.length || !next || page === 2) return reply;
  }
}

function sourceList(d, contact, { kind, app }) {
  const { ctx } = d, who = ctx.app.me.id;
  const rows = h('div'), footer = h('div', { role: 'status' });
  const section = h('section', { 'aria-label': app }, h('h4', {}, app), rows, footer);
  const active = () => section.isConnected && ctx.app.me?.id === who && d.page.id === contact.id;
  const read = cursor => ctx.app.post('/api/customers', {
    action: 'work', layout: ctx.layoutId, id: contact.id, source: kind, cursor,
  });
  const seen = new Set();
  async function load(cursor) {
    footer.replaceChildren(h('span', { class: 'help' }, 'Checking…'));
    try {
      const result = await linkedPage(read, active, cursor, seen);
      if (!result) return;
      for (const item of result.items) {
        rows.append(h('div', { class: 'rg-history' },
          h('div', {}, h('strong', {}, item.title),
            h('p', { class: 'help' }, item.localTime || showDate(item.at))),
          h('span', { class: 'chip info' }, item.state)));
      }
      footer.replaceChildren();
      if (result.cursor) footer.append(button(result.items.length ? 'Show more' : 'Continue checking',
        () => load(result.cursor), { kind: 'quiet' }));
      else if (!rows.childElementCount) footer.append(h('span', { class: 'help' }, 'No linked work to show.'));
    } catch (error) {
      rows.replaceChildren();
      footer.textContent = error.message;
    }
  }
  queueMicrotask(() => load(''));
  return section;
}

export function linkedWork(d, contact) {
  if (d.field || d.ctx.preview || contact.archived || contact.merged_into) return null;
  const sources = d.ctx.app.me?.layouts.find(one => one.id === d.ctx.layoutId)?.linkedWork;
  if (!sources?.length) return null;
  const lists = h('div', { class: 'rg-stack rg-linked' });
  // Replacing the sections invalidates outstanding requests for the old view.
  const refresh = () => lists.replaceChildren(...sources.map(source => sourceList(d, contact, source)));
  refresh();
  return group('Linked work',
    h('p', { class: 'help' }, 'Current summaries, most recently linked first. Make changes in the original app.'),
    lists, button('Refresh linked work', refresh, { kind: 'quiet' }));
}
