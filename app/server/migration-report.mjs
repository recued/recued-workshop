/** A short review for a phone. All source IDs and reasons remain in the
 * protected report. Neither download needs the original source files. */
export function reviewOf(report) {
  const { losses, changes } = report;
  return { ...report, changes: changes.slice(0, 15), suggestions: report.suggestions?.slice(0, 15), losses: { ...losses,
    tables: losses.tables.map(({ changedRows, excluded, links, ...table }) => ({
      ...table, links: links?.slice(0, 20), excluded: excluded.slice(0, 20), excludedCount: excluded.length,
    })) } };
}

// A plain text receipt also works for someone without spreadsheet software.
// Keep untrusted headings and IDs on one line, including leading zeroes.
const clean = value => String(value).replace(/[\u0000-\u001f\u007f]/g, ' ');
export function lossReport(info) {
  const { transfer, losses } = info;
  const rows = ['Import comparison', [transfer?.provider || info.source, info.user].map(clean).join(' · '),
    info.completed ? 'Verified on ' + info.completed : 'Preview before verification'];
  if (transfer) {
    rows.push('Started on ' + transfer.started, 'Transfer ' + transfer.id);
    if (transfer.via === 'connection') {
      rows.push('Connected account · ' + transfer.pages + ' pages received');
      for (const [name, item] of Object.entries(transfer.received))
        rows.push(name + ' · ' + item.count + ' received · ' + (item.expected ?? 'unknown') + ' expected');
    } else {
      for (const file of transfer.files ?? []) rows.push([file.section, file.name, file.bytes + ' bytes', file.copy].map(clean).join(' · '));
      if (transfer.utc) rows.push('Times without offsets were read as UTC.');
    }
  }
  rows.push('', 'Compared with the register');
  for (const part of losses.parts ?? []) rows.push('Combined · ' + clean(part.name) + ' · ' + part.count + ' rows');
  for (const r of info.counts) rows.push([r.type, r.source + ' compared', r.saved + ' saved this run', r.matched + ' matching',
    r.changed + ' different', r.pending + ' missing', r.outsideFile + ' outside the file'].join(' · '));
  for (const name of info.suggestions ?? []) rows.push('New shared category · ' + clean(name));
  for (const [id, name, visible] of info.fields ?? [])
    rows.push(['Shared field', id, name, visible ? 'Visible' : 'Hidden'].map(clean).join(' · '));
  for (const table of losses.tables) {
    rows.push('', clean(table.label) + ' · ' + table.included + ' of ' + table.source + ' included in the comparison');
    for (const mapping of table.mapped) rows.push('  Mapped · ' + clean(mapping));
    for (const { field, populated } of table.archiveDetails ?? table.archive.map(field => ({ field })))
      rows.push('  Source only · ' + clean(field) + (populated == null ? '' : ' · ' + populated + (populated === 1 ? ' non-empty cell' : ' non-empty cells')));
    for (const [reason, n] of Object.entries(table.changed)) rows.push('  ' + n + ' · ' + clean(reason));
    for (const r of table.changedRows ?? []) rows.push(['  Adjusted', r.id, r.field, r.reason].map(clean).join(' · '));
    for (const r of table.links ?? []) rows.push(['  Matched', r.id, 'Contact ' + r.client].map(clean).join(' · '));
    for (const r of table.excluded) rows.push(['  Excluded', r.id, r.reason].map(clean).join(' · '));
  }
  for (const [name, list] of [['Outside the import', losses.ignored], ['Simplified', losses.simplified],
    ['Unavailable or unverified', losses.unavailable], ['Existing values kept', info.changes.map(c => [c.type, c.id, ...c.fields].join(' · '))]]) {
    if (list.length) rows.push('', name);
    for (const line of list) rows.push('  ' + clean(line));
  }
  return rows.join('\r\n') + '\r\n';
}
