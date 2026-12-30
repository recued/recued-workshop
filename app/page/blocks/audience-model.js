/** The sample is the denominator. Never extrapolate or classify a company
 * from the campaign's search terms. */
export const fits = { match: 'Match', unknown: 'Unknown fit', mismatch: 'Mismatch' };
export const states = { keep: 'Kept', dismiss: 'Dismissed', open: 'Undecided' };
export const dimensions = { fit: 'Fit', employees: 'Team size', industry: 'Industry', location: 'Location',
  technology: 'Technology', decision: 'Review status' };
export function segment(row, key) {
  if (key === 'fit') return fits[row.fit];
  if (key === 'decision') return states[row.decision ?? 'open'];
  const value = row[key];
  if (value == null) return 'Unknown';
  if (key !== 'employees') return value;
  return value < 10 ? 'Under 10' : value <= 50 ? '10–50' : value <= 250 ? '51–250' : 'Over 250';
}
export function distribution(rows, key) {
  const groups = new Map();
  for (const row of rows) {
    const label = segment(row, key);
    if (!groups.has(label)) groups.set(label, { label, total: 0, match: 0, unknown: 0, mismatch: 0, signals: 0 });
    const group = groups.get(label);
    group.total++;
    group[row.fit]++;
    if (row.evidence.some(e => e.field === 'signal')) group.signals++;
  }
  return [...groups.values()].sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));
}

// Run only the frozen selection. Even an accepted result is a stopping
// point until the sample can be read back with exactly that one change.
export async function decideSelection(sample, ids, decision, send, active, progress) {
  const { campaign } = sample;
  let review = sample, accepted = 0;
  const stop = (why, asked) => ({ accepted, why, asked });
  const read = () => send({ action: 'review', campaign });
  const same = (a, b) => b.ok && b.access === 'decide' && a.campaign === b.campaign && a.at === b.at &&
    a.name === b.name && a.revision === b.revision && JSON.stringify(a.companies) === JSON.stringify(b.companies);
  if (sample.access !== 'decide' || !['keep', 'dismiss'].includes(decision) ||
      !ids.length || new Set(ids).size !== ids.length || ids.some(id => !sample.companies.some(c => c.id === id && !c.decision))) return stop('changed');
  const initial = await read();
  if (!same(sample, initial)) return stop('changed', initial.asked);
  for (const id of ids) {
    if (!active()) return stop('left');
    progress(accepted, id);
    const reply = await send({ action: 'decide', campaign, revision: review.revision, id, decision });
    if (!reply.ok || !reply.accepted) return stop(reply.why ?? 'uncertain', reply.asked);
    accepted++;
    if (!active()) return stop('left');
    const current = await read();
    const expected = { ...review, revision: reply.revision,
      companies: review.companies.map(c => c.id === id ? { ...c, decision } : c) };
    // Ignore JSON key insertion order for the decision field.
    const normalize = r => ({ ...r, companies: r.companies?.map(({ decision, ...row }) => ({ ...row, decision })) });
    if (reply.revision === review.revision || !same(normalize(expected), normalize(current))) return stop('changed', current.asked);
    review = current;
  }
  return { accepted, review };
}
