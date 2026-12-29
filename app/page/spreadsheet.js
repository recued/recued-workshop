/** Read the first sheet locally. Only mapped cells are ever sent to setup. */
import { button, h, sheet, working } from './ui.js';
import { normalCode, readTable } from './blocks/roster.js';
import { reportLink, skippedNotice, summaryOf } from './file-review.js';

const heading = (v) => normalCode(v).replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
export function unmappedColumns(header, { columns, aliases = [] }) {
  const known = new Set(columns.flatMap((col, i) => [col, ...(aliases[i] || [])]).map(heading));
  return header.flatMap((name, i) => known.has(heading(name)) ? [] : [String(name || 'Column ' + (i + 1))]);
}
// Offer a match only when it is unambiguous. The original file and extra
// columns stay here. All edited mappings still pass through mappedRows.
export function columnChoices([header, ...rows], spec, draw, clear) {
  if (!header?.length || header.length > 500) throw new Error('Use a heading row with up to 500 columns.');
  const labels = header.map((name, i) => String(name || 'Column ' + (i + 1)));
  const choices = spec.columns.map((column, i) => {
    const accepted = [column, ...(spec.aliases?.[i] ?? [])].map(heading);
    const hits = labels.flatMap((name, j) => accepted.includes(heading(name)) ? [j] : []);
    const select = h('select', { 'aria-label': column, onchange: () => update() },
      h('option', { value: '' }, 'Choose column'), labels.map((label, j) => h('option',
        { value: String(j), selected: hits.length === 1 && hits[0] === j },
        label + ' · ' + String(rows[0]?.[j] ?? '').slice(0, 42))));
    return h('label', { class: 'field' }, h('span', {}, column), select);
  });
  const box = h('details', {}, h('summary', {}, 'Match your columns'), h('div', { class: 'file-fields' }, choices));
  const update = () => {
    const used = new Set(), names = labels.map(() => '');
    for (const [i, field] of choices.entries()) {
      const index = field.lastChild.value;
      if (!index && !spec.optional?.includes(spec.columns[i])) {
        box.open = true; return clear('Choose a column for “' + spec.columns[i] + '”.');
      }
      if (!index) continue;
      if (used.has(index)) { box.open = true; return clear('Choose “' + labels[index] + '” only once.'); }
      used.add(index); names[index] = spec.columns[i];
    }
    if (!used.size) { box.open = true; return clear('Match a column to continue.'); }
    return draw([names, ...rows], labels.filter((_, i) => !used.has(String(i))));
  };
  return { box, update };
}
export const mappedRows = ([header, ...rows], { columns, aliases = [] }, limit = 200) => {
  const labels = (header ?? []).map(heading);
  const indexes = columns.map((column, i) => {
    const accepted = [column, ...(aliases[i] ?? [])].map(heading);
    const hits = labels.flatMap((label, index) => accepted.includes(label) ? [index] : []);
    if (hits.length > 1) throw new Error(`Keep just one “${column}” column.`);
    return hits[0];
  });
  if (indexes.every((i) => i === undefined)) throw new Error(`Use these headings in the first row — ${columns.join(', ')}.`);
  const data = rows.filter((row) => row.some((v) => String(v ?? '').trim()));
  if (!data.length || data.length > limit) throw new Error(`Choose a sheet with 1 to ${limit} rows of data.`);
  return data.map((row, i) => {
    if (row.slice(labels.length).some((v) => String(v ?? '').trim())) throw new Error(`Extra cells in data row ${i + 1}. Check the headings.`);
    return indexes.map((index) => {
      const value = row[index] ?? '';
      if (value instanceof Date || typeof value === 'boolean' || (typeof value === 'number' && Math.abs(value) > Number.MAX_SAFE_INTEGER)) throw new Error(`Check data row ${i + 1}. Format identifiers as text.`);
      return String(value).trim();
    });
  });
};

export const workbook = (spec, read, report, beforeRead) => {
  // Reset the native input for same-file retries, keeping the reviewed
  // filename visible even when a new file dialog is cancelled.
  const filename = h('bdi', { 'aria-live': 'polite' });
  const choose = button('Choose file', () => file.click(), { icon: 'folder' });
  const file = h('input', { type: 'file', hidden: true, accept: '.csv,.tsv,.xlsx', 'aria-label': spec.name, onchange: async () => {
    const chosen = file.files[0]; if (!chosen) return;
    filename.textContent = chosen.name;
    choose.disabled = true;
    beforeRead?.();
    try { await read(await readTable(chosen)); } catch (error) { report(error.message); }
    finally { file.value = ''; choose.disabled = false; }
  } });
  const csv = [spec.columns, spec.example].map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(',')).join('\r\n');
  const sample = h('a', { download: `${spec.name}.csv`, href: `data:text/csv;charset=utf-8,${encodeURIComponent(csv)}` }, 'Download example CSV');
  return h('div', { class: 'sheet-file' }, h('p', {}, spec.help), h('p', { class: 'help' }, 'CSV, TSV or Excel (.xlsx), first sheet. ', sample),
    h('p', { class: 'help' }, `Columns — ${spec.columns.join(' · ')}`), h('div', { class: 'row' }, choose, filename, file));
};

const referenceKey = ([name, phone, email, code]) => JSON.stringify(code ? [normalCode(code)] : [name, phone, email].map(normalCode));
export const compareList = (rows, kept = []) => {
  const previous = new Map(kept.map(values => [referenceKey(values), values]));
  const kinds = rows.map((values) => {
    const key = referenceKey(values), before = previous.get(key);
    previous.delete(key);
    return !before ? 'add' : before.every((v, i) => v === values[i]) ? 'same' : 'update';
  });
  return { kinds, removed: [...previous.values()] };
};
export const referenceRows = (grid, spec) => {
  const rows = mappedRows(grid, spec, 5000), used = new Set();
  for (const [i, values] of rows.entries()) {
    const [name, phone, email, code] = values;
    if ((!name && !code) || values.some((v) => v.length > 254 || /[\u0000-\u001f\u007f]/.test(v)) ||
        (email && !/^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(email))) throw new Error(`Check data row ${i + 1}. ${spec.help}`);
    const key = referenceKey(values);
    if (used.has(key)) throw new Error(`Duplicate details in data row ${i + 1}. Keep one row for each entry.`);
    used.add(key);
  }
  return rows;
};

function helpReplace(columns, rows, kept, { kinds, removed }) {
  const before = new Map(kept.map(values => [referenceKey(values), values]));
  const changed = rows.flatMap((values, i) => {
    if (kinds[i] !== 'update') return [];
    const old = before.get(referenceKey(values));
    const fields = columns.filter((_, j) => values[j] !== old[j]);
    return h('p', {}, 'Row ' + (i + 1) + ' · ' + fields.join(', ') + ' will change.');
  });
  const n = removed.length;
  if (!n && !changed.length) return null;
  return h('details', {}, h('summary', {}, changed.length + ' changed · ' + n + ' would be removed from this device'),
    h('p', { class: 'help' }, 'Replacing uses the whole new list, including blanks. Check omitted columns before continuing.'),
    h('div', { class: 'sheet-rows' }, changed, removed.map(values => h('p', {}, 'Only in old list · ' + values.filter(Boolean).join(' · ')))));
}

/** The reference list belongs to one signed-in device. Only the chosen row
 *  fills a draft. The regular form still validates and submits it. */
export const referenceButton = (ctx, fields, changed) => {
  const { app, screen, layoutId } = ctx;
  const spec = app.me?.layouts.find((one) => one.id === layoutId)?.reference;
  if (!spec?.runs.includes(screen.runs) || !spec.fields.every((key) => fields.names.includes(key))) return null;
  const id = app.me.id, key = ['reference', layoutId, id];
  const open = async () => {
    let entry = await app.store.get('kept', key).catch(() => null);
    let kept = Array.isArray(entry) ? entry : entry?.rows;
    if (app.me?.id !== id) return;
    const chosen = await sheet(spec.name, (close) => {
      const list = h('div', { class: 'form' }), status = h('p', { class: 'help', role: 'status' }), mapping = h('div', { class: 'file-review' });
      const report = (text) => { status.textContent = text; };
      const show = (rows, saved, skipped = []) => {
        if (app.me?.id !== id) return;
        const changes = !saved && compareList(rows, kept);
        const summary = changes && h('div', { class: 'file-review' }, skippedNotice(skipped),
          h('strong', {}, summaryOf(changes.kinds)), reportLink(changes.kinds),
          kept && helpReplace(spec.columns, rows, kept, changes));
        const results = h('div', { class: 'sheet-rows' });
        const search = h('input', { type: 'search', placeholder: 'Search the list', 'aria-label': 'Search the list', oninput: () => {
          const query = normalCode(search.value);
          const found = query ? rows.filter((values) => values.some((v) => normalCode(v).includes(query))) : rows;
          results.replaceChildren(...found.slice(0, 50).map((values) => button(values.filter(Boolean).join(' · '), () => {
            const before = fields.typed();
            const different = spec.fields.some((k, i) => before[k] && before[k] !== values[i]);
            if (different && !confirm(`Replace the details in these fields? ${spec.columns.join(', ')}`)) return;
            close(Object.fromEntries(spec.fields.map((k, i) => [k, values[i]])));
          })));
          report(`${found.length} matches${found.length > 50 ? ' · Showing the first 50. Narrow your search.' : ''}`);
        } });
        const keep = button(kept ? 'Replace saved list on this device' : 'Keep list on this device', () => working(keep, async () => {
          if (kept && !confirm('Replace the whole list saved on this device?')) return;
          if (app.me?.id !== id) return;
          try {
            picker.inert = true;
            mapping.inert = true;
            const next = await app.store.update('kept', key, (current) => {
              if (current?.at !== entry?.at || !!current !== !!entry) return;
              return { rows, before: kept, at: Date.now() };
            });
            if (!next) return report('The saved list changed. Open it again.');
            const latest = await app.store.get('kept', key).catch(() => null);
            if (app.me?.id !== id) return;
            mapping.replaceChildren();
            if (latest?.at !== next.at || JSON.stringify(latest.rows) !== JSON.stringify(rows)) {
              list.replaceChildren(); return report('Could not verify this list. Reopen it before trying again.');
            }
            entry = latest; kept = rows; show(rows, true); report(rows.length + ' saved and verified on this device.');
          }
          catch { report('Could not save here. You can still pick a row.'); }
          finally { picker.inert = false; mapping.inert = false; }
        }));
        const undo = button('Undo last import', () => working(undo, async () => {
          if (app.me?.id !== id || !confirm('Restore the previous list on this device? Drafts and submitted work stay unchanged.')) return;
          try {
            const prior = await app.store.update('kept', key, (current) => current?.at === entry.at ? current?.before : undefined);
            if (!prior) return report('The saved list changed. Open it again.');
            kept = entry = prior;
            show(kept, true); report('Restored the previous list.');
          } catch { report('Could not restore the previous list.'); }
        }));
        const remove = button('Forget saved list', () => working(remove, async () => {
          if (!confirm('Remove the saved list and its previous copy from this device?')) return;
          try { await app.store.remove('kept', key); close(); } catch { report('Could not remove the saved list.'); }
        }));
        list.replaceChildren(...(summary ? [summary] : []), h('div', { class: 'row' }, saved && entry?.at && h('small', {}, new Date(entry.at).toLocaleString()),
          saved && entry?.before && undo, saved ? remove : app.store.lasting && keep), search, results);
        search.dispatchEvent(new Event('input'));
      };
      const error = (message) => { list.replaceChildren(); report(message); };
      const picker = workbook(spec, (grid) => {
        const fields = columnChoices(grid, { ...spec, optional: spec.columns }, (table, skipped) => {
          try { show(referenceRows(table, spec), false, skipped); } catch (e) { error(e.message); }
        }, error);
        mapping.replaceChildren(fields.box); fields.update();
      }, error, () => { mapping.replaceChildren(); error('Reading the spreadsheet…'); });
      if (kept) show(kept, true);
      return h('div', { class: 'form' }, picker, mapping,
        h('p', { class: 'help' }, 'Up to 5,000 rows. Keep a list only on a private device. Replacing it keeps one previous copy for undo. Otherwise closing discards the list. Only the row you pick goes into the draft.'), status, list);
    }, { wide: true });
    if (chosen && app.me?.id === id) { fields.put(chosen); changed(); }
  };
  return h('div', { class: 'row' }, button(spec.name, open));
};
