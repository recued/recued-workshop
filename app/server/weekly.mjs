/** A day number in the Workshop computer's calendar. Elapsed hours alone
 * cannot distinguish the boundaries of a short or long local day. */
export function civil(at) {
  const d = new Date(at);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
}
const date = day => new Date(day * 86400000).toISOString().slice(0, 10);

export function firstWeek(installedAt, at) {
  if (!Number.isSafeInteger(installedAt) || installedAt <= 0 || installedAt > at) return;
  const day = 1 + civil(at) - civil(installedAt);
  if (day >= 1 && day <= 7) return { day, activeDays: null };
}

// Called only by the Manager snapshot, during validation of the same local
// log as the daily report. No record fields or extra live reads are needed.
export function weeklyActivity(at, installedAt, week) {
  const end = civil(at), start = end - 14;
  const active = new Set(), categories = new Map();
  const counts = Array(14).fill(0);
  const known = Number.isSafeInteger(installedAt) && installedAt > 0 && installedAt <= at;
  let oldest = Infinity, cutoff = -Infinity;
  const period = offset => {
    const from = start + offset, days = counts.slice(offset, offset + 7);
    const midnight = new Date(at);
    midnight.setHours(0, 0, 0, 0);
    midnight.setDate(midnight.getDate() - (end - from));
    const coverage = cutoff >= from ? 'limited' : known ?
      (installedAt > midnight.getTime() ? 'new' : 'recorded') : oldest > midnight.getTime() ? 'unknown' : 'recorded';
    return { from: date(from), to: date(from + 6), coverage, days, total: days.reduce((sum, n) => sum + n, 0) };
  };
  return {
    record({ at: when, what }) {
      const day = civil(when);
      if (week && when >= installedAt) active.add(day);
      oldest = Math.min(oldest, when);
      if (day < start || day >= end) return;
      counts[day - start]++;
      const row = categories.get(what) ?? { name: what, recent: 0, previous: 0 };
      row[day < end - 7 ? 'previous' : 'recent']++;
      categories.set(what, row);
    },
    limited(earliest) { cutoff = Math.max(cutoff, civil(earliest)); },
    finish(present) {
      if (week) week.activeDays = active.size;
      if (!present) return null;
      const previous = period(0), recent = period(7);
      const change = recent.coverage === 'recorded' && previous.coverage === 'recorded' ?
        recent.total - previous.total : null;
      return { previous, recent, change, activity: [...categories.values()]
        .sort((a, b) => b.recent - a.recent || b.previous - a.previous || a.name.localeCompare(b.name)) };
    },
  };
}
