/** One moment as a file that any calendar can take in. */

const written = (text) => String(text).replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
/** The format wants lines of at most 75 bytes, and a line that goes on starts with a space. */
const folded = (line) => { let out = '', long = 0; for (const letter of line) { const more = Buffer.byteLength(letter); if (long + more > 73) { out += '\r\n '; long = 1; } out += letter; long += more; } return out; };
const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '');

/** `id` stays the same when the time changes, so the calendar moves what it has, as long as the number of the file has grown. It counts seconds, and from
 *  2026 on: calendars take no number above two thousand million. `minutes` is how long it stands in the calendar. */
export const calendarOf = ({ id, starts_at, title, url, minutes = 15, now = Date.now() }) => [
  'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//recued-workshop//booking//EN', 'METHOD:PUBLISH', 'BEGIN:VEVENT', `UID:${id}`, `DTSTAMP:${stamp(now)}`, `SEQUENCE:${Math.max(0, Math.floor((now - Date.UTC(2026)) / 1000))}`, `DTSTART:${stamp(starts_at)}`, `DURATION:PT${minutes}M`,
  `SUMMARY:${written(title)}`, ...(url ? [`DESCRIPTION:${written(url)}`, `URL:${url}`] : []), 'END:VEVENT', 'END:VCALENDAR', ''].map(folded).join('\r\n');
