/** A row number always counts non-empty data rows, excluding the header.
 * Reports contain only those numbers and fixed outcomes, never file contents. */
import { h } from './ui.js';

export const outcomes = {
  add: 'New', update: 'Change', same: 'Already matches', conflict: 'Conflict', duplicate: 'Repeated in file',
  possible: 'Possible duplicate', invalid: 'Check details', skipped: 'Not selected', verified: 'Verified',
  uncertain: 'Check saved data', pending: 'Not attempted',
};
export function rowReport(kinds) {
  return ['Data row,Result', ...kinds.map((k, i) => (i + 1) + ',' + (Object.hasOwn(outcomes, k) ? outcomes[k] : outcomes.uncertain))].join('\r\n');
}
export const reportLink = (kinds) => h('a', {
  download: 'Workshop-row-report.csv', href: 'data:text/csv;charset=utf-8,' + encodeURIComponent(rowReport(kinds)),
}, 'Download row report');
export const summaryOf = (kinds) => {
  const counts = new Map();
  for (const k of kinds) counts.set(k, (counts.get(k) ?? 0) + 1);
  return [...counts].map(([k, n]) => outcomes[k] + ' · ' + n).join('   /   ');
};

export const skippedNotice = (columns) => columns.length ? h('p', { class: 'banner warning' },
  'These columns will be skipped · ', columns.join(', ')) : null;
