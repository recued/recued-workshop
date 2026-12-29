/** The setup owner can change saved settings here. Personal records stay
 * behind the staff app's ordinary sign-in, permissions and consent checks. */
import { button, h, sheet, working } from './ui.js';
import { columnChoices, mappedRows, workbook } from './spreadsheet.js';
import { outcomes, reportLink, skippedNotice, summaryOf } from './file-review.js';

const help = (text) => h('p', { class: 'help' }, text);
const row = (...items) => h('div', { class: 'row' }, items);
const stack = (...items) => h('div', { class: 'file-review' }, items);

export const bringData = ({ state, guided, reveal }) => sheet('Bring your data', (close) => {
  const { kit } = state;
  const { notes, files = [], layout } = kit.transfer;
  const open = (fn) => () => { close(); fn(); };
  return stack(h('h3', {}, 'What are you bringing into ' + kit.name + '?'),
    help('Keep your original export. Try a small file first. Review missing columns and duplicates, then check the saved results before moving on.'),
    state.maintenance && row(button('Check backups', open(() => reveal('Business health and backups')))),
    h('div', { class: 'file-guide' },
      files.map(({ title, screen, role, steps, limit }) => h('section', {}, h('h3', {}, title), h('strong', {}, role + ' · Staff app'),
        h('p', {}, steps), help(limit), h('a', { class: 'button plain', target: '_blank', rel: 'noopener noreferrer',
          href: '/#/' + encodeURIComponent(layout) + '/' + encodeURIComponent(screen) + '?bring=1' }, 'Open ' + title.toLowerCase()))),
      guided?.sheets.map((spec) => h('section', {}, h('h3', {}, spec.name), h('strong', {}, 'Here in setup'),
        h('p', {}, spec.help), help('Match by ' + spec.columns[0].toLowerCase() + '. Review up to 200 rows at a time.'),
        button('Choose ' + spec.name.toLowerCase(), open(() => guided.spreadsheet(spec)), { kind: 'main' })))),
    help(notes),
    files.length > 0 && help('Staff links open in a new tab. Pair this browser with your own staff code first. Your setup session does not grant staff access.'),
    row(guided && button('Review setup imports', open(guided.history)), files.length > 0 && button('Manage staff access', open(() => reveal('People and screens')))));
}, { wide: true });

// Reuse the same comparison before and after saving. An acknowledgement
// and an observed match are separate facts, especially after a disconnect.
export async function importSetup({ spec, initial, asked, reason, reload }) {
  const id = spec.id, batch = crypto.getRandomValues(new Uint32Array(3)).join('-');
  let attempted = 0, saved = 0, running;
  await sheet('Import · ' + spec.name, (close) => {
    const status = h('p', { role: 'status' }), content = stack(), mapping = stack();
    const say = (message) => { status.textContent = message; };
    let change = 0;
    const clear = (message) => { change++; content.replaceChildren(); say(message); };
    const compare = (rows) => asked('/start-preview', { id, rows });
    const review = async (rows, skipped = []) => {
      clear('Checking the rows…');
      const request = change;
      const preview = await compare(rows);
      if (request !== change || !status.isConnected) return;
      if (!preview.ok) return say(reason(preview));
      const choices = preview.rows.map(({ label, seen, error, kind }, i) => {
        const input = h('input', { type: 'checkbox', disabled: !seen, onchange: () => count() });
        return { input, seen, kind, cells: rows[i], el: h('label', {}, input, h('span', {},
          h('strong', {}, (i + 1) + ' · ' + rows[i].join(' · ')), help(outcomes[kind] + ' · ' + (error ?? label)))) };
      });
      const allowed = choices.filter((one) => one.seen);
      const selected = () => allowed.filter((one) => one.input.checked);
      const count = () => {
        const chosen = selected(), hidden = chosen.filter(one => one.el.hidden).length;
        say(chosen.length + ' selected' + (hidden ? ' (including ' + hidden + ' hidden by filter)' : '') +
          ' · ' + (allowed.length - chosen.length) + ' not selected · ' + (rows.length - allowed.length) + ' skipped · ' + rows.length + ' total');
        apply.disabled = !chosen.length;
      };
      const kinds = choices.map((one) => one.kind);
      const list = h('div', { class: 'sheet-rows' }, choices.map((one) => one.el));
      const filter = h('select', { 'aria-label': 'Show rows', onchange: () => {
        for (const one of choices) one.el.hidden = !!filter.value && one.kind !== filter.value;
        count();
      } }, h('option', { value: '' }, 'All rows'), [...new Set(kinds)].map((k) => h('option', { value: k }, outcomes[k])));
      const select = (value) => {
        for (const one of allowed) if (!value || !one.el.hidden) one.input.checked = value;
        count();
      };
      const save = async () => {
        const chosen = selected();
        if (!chosen.length) return;
        let stopped = false, issue;
        const stop = button('Stop after this row', () => { stopped = true; stop.disabled = true; });
        content.replaceChildren(row(stop));
        mapping.hidden = true;
        if (picker) picker.hidden = true;
        for (const { cells, seen } of chosen) {
          if (stopped || !content.closest('dialog')?.open) break;
          say('Saving ' + (++attempted) + ' of ' + chosen.length + '…');
          const result = await asked('/start-save', { id, cells, seen, batch });
          if (!result.ok) { issue = reason(result); break; }
          saved++;
        }
        const verify = async () => {
          if (!content.closest('dialog')?.open) return;
          say('Checking the saved values…'); content.replaceChildren();
          const latest = await compare(rows);
          if (!content.isConnected) return;
          const tried = new Set(chosen.slice(0, attempted));
          const after = choices.map((one, i) => !one.seen ? latest.rows?.[i]?.kind ?? one.kind : !one.input.checked ? 'skipped' : !tried.has(one) ? 'pending'
            : latest.ok && latest.rows[i].kind === 'same' ? 'verified' : 'uncertain');
          const confirmed = after.filter((k) => k === 'verified').length;
          say((issue ? saved + ' saves acknowledged. ' : saved + ' saved. ') + confirmed + ' of ' + chosen.length + ' selected rows verified.' +
            (id === 'team' && confirmed ? ' Review Staff to grant access separately.' : ''));
          const next = h('div', { class: 'sheet-rows' }, after.map((k, i) =>
            h('p', {}, (i + 1) + ' · ' + rows[i].join(' · ') + ' · ' + outcomes[k],
              k === 'uncertain' && latest.ok && help(latest.rows[i].error || 'Saved values differ.'))));
          content.replaceChildren(...[
            issue && help(issue), !latest.ok && help(reason(latest)), h('strong', {}, summaryOf(after)),
            (confirmed < chosen.length || issue) && help('Review these rows before trying again. Reopen the same file to compare with current values. Rows that match will be skipped.'),
            next, row(reportLink(after), button('Check again', verify), button('Done', () => close(), { kind: 'main' })),
          ].filter(Boolean));
        };
        await verify();
      };
      const apply = button('Save selected', () => working(apply, () => (running = save())), { kind: 'main' });
      content.replaceChildren(...[
        skippedNotice(skipped), h('strong', {}, summaryOf(kinds)), !initial && row(filter, reportLink(kinds)), list,
        row(allowed.length > 1 && button('Select available', () => select(true)), allowed.length > 1 && button('Clear selection', () => select(false)),
          allowed.length ? apply : button('Done', () => close())),
      ].filter(Boolean));
      count();
    };
    const picker = !initial && workbook(spec, async (grid) => {
      const fields = columnChoices(grid, spec, (table, skipped) => {
        try { return review(mappedRows(table, spec), skipped); } catch (e) { clear(e.message); }
      }, clear);
      mapping.replaceChildren(fields.box);
      await fields.update();
    }, clear, () => { mapping.replaceChildren(); clear('Reading the spreadsheet…'); });
    if (initial) void review([initial]);
    return stack(picker, !initial && help('Up to 200 rows. Only matched columns go to Workshop. Row numbers start at 1 after the heading and ignore blank lines. The report contains numbers and outcomes only.'),
      mapping, status, content);
  }, { wide: true });
  await running;
  if (attempted) await reload(id === 'team' ? 'Staff' : 'plan');
}
