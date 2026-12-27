/** A visit can stop for a part or a return trip. Keep each stretch of work separate.
 * Occurrence times come from the phone. Recued also keeps its own receipt time. */
export const when = (n) => n.occurred || n._record?.created_at;
export const ends = ['Waiting for parts', 'Waiting for customer', 'Waiting for approval', 'Return visit', 'Completed'];
export function visits(notes, until) {
  const segments = [];
  let start;
  for (const n of notes.filter((r) => r.event === 'Working' || ends.includes(r.event))
    .sort((a, b) => new Date(when(a)) - new Date(when(b)))) {
    if (n.event === 'Working') start = n;
    else if (start) { segments.push({ start: when(start), end: when(n), by: start.changed_by }); start = null; }
  }
  if (start && until) segments.push({ start: when(start), end: until, by: start.changed_by });
  const elapsed = segments.reduce((sum, r) => sum + new Date(r.end).valueOf() - new Date(r.start).valueOf(), 0);
  return { segments, minutes: Math.round(elapsed / 60000) };
}

/** Allow only the visible completion fields across the customer boundary. */
export function reportOf(value) {
  if (!value || typeof value !== 'string' || value.length > 60000) return null;
  try {
    const { summary, completed, minutes, name, ink } = JSON.parse(value);
    if (typeof summary !== 'string' || !summary.trim() || summary.length > 2000 ||
        typeof completed !== 'string' || !Number.isFinite(Date.parse(completed)) ||
        !Number.isSafeInteger(minutes) || minutes < 0 || typeof name !== 'string' || name.length > 100 ||
        !Array.isArray(ink) || ink.length > 120 || (ink.length && !name.trim()) ||
        ink.some((path) => !Array.isArray(path) || path.length < 4 || path.length % 2 ||
          path.some((n, i) => !Number.isInteger(n) || n < 0 || n > (i % 2 ? 180 : 600)))) return null;
    return { summary, completed, minutes, name, ink };
  } catch { return null; }
}
export const priceLabel = (visit) => visit.price == null ? '' : visit.currency + ' ' + (visit.price / 100).toFixed(2);
export function unreviewed(notes) {
  const handled = new Set(notes.map((n) => n.reviewed).filter(Boolean));
  return notes.filter((n) => n.event === 'customer' && !handled.has(n.id));
}
