/** Read only selected tabular data, never extract paths onto disk. Keep the
 * original bytes separately, including files and columns outside the mapping. */
import { Open } from 'unzipper-esm';
import { readSheet } from 'read-excel-file/node';
import { parseCsv } from '../page/blocks/roster.js';
import { crc32 } from 'node:zlib';

const MAX = 20_000_000;
const formats = /\.(csv|tsv|xlsx|json)$/i;
const check = (ok, message = 'Check the file format and size.') => { if (!ok) throw new Error(message); };

export function sourceFiles(files, profile = {}) {
  const sections = profile.sections ?? profile.files?.map(file => file.section) ?? ['contacts', 'activities'];
  check(Array.isArray(files) && files.length && files.length <= sections.length, 'Choose one file for each list.');
  const seen = new Set();
  let total = 0;
  return files.map(({ name, bytes, section }, i) => {
    check(typeof name === 'string' && name.length <= 255 && !/[\\/\x00-\x1f]/.test(name) &&
      (formats.test(name) || /\.zip$/i.test(name)) && typeof bytes === 'string');
    const data = Buffer.from(bytes, 'base64');
    total += data.length;
    check(data.length && data.toString('base64') === bytes && total <= MAX, 'Choose files up to 20 MB in total.');
    // Older saved exports used positional contacts and history. New ones can
    // supply a later optional list without the one before it.
    if (!profile.sections) section ??= sections[i];
    check(sections.includes(section) && (i || section === sections[0]) && !seen.has(section), 'Choose one file for each list, starting with contacts.');
    seen.add(section);
    if (profile.sections) {
      check(data.length <= 5_000_000 && /\.(csv|tsv|xlsx)$/i.test(name), 'Choose CSV, TSV or Excel files up to 5 MB each.');
    }
    return { name, data, section };
  });
}

async function contents(data, budget, sheet = false) {
  const { files } = await Open.buffer(data);
  check(files.length <= 250, 'Choose a smaller export with up to 250 files.');
  const entries = [];
  for (const file of files) {
    if (file.type !== 'File') continue;
    check(file.uncompressedSize <= budget.left && !(file.flags & 1), 'Choose an unlocked archive up to 50 MB expanded.');
    const chunks = [];
    for await (const chunk of file.stream()) {
      budget.left -= chunk.length;
      check(budget.left >= 0, 'Choose an archive up to 50 MB expanded.');
      chunks.push(chunk);
    }
    const bytes = Buffer.concat(chunks);
    check(bytes.length === file.uncompressedSize && crc32(bytes) === file.crc32, 'The archive is incomplete or damaged.');
    if (!sheet) entries.push({ name: file.path.split(/[\\/]/).at(-1), data: bytes });
  }
  return entries;
}

// Numbered parts are one export only when both their sequence and headings
// agree. Never silently combine unrelated contact lists from a backup.
function ordered(files, key) {
  if (files.length === 1) return files;
  const parts = files.map(file => {
    const match = /^(.*?)[_ -](?:part[_ -]?)?(\d{1,4})(\.[^.]+)$/i.exec(file.name);
    check(match, 'More than one file matches ' + key + '. Select one export or consecutive numbered parts.');
    return { file, number: Number(match[2]), stem: match[1] + match[3] };
  }).sort((a, b) => a.number - b.number);
  check(parts.every((part, i) => part.number === i + 1 && part.stem === parts[0].stem),
    'Check the numbered ' + key + ' files. Use one set of consecutive parts starting at 1.');
  return parts.map(part => part.file);
}

async function readList({ name, data }, budget, ignored) {
  if (/\.xlsx$/i.test(name)) {
    await contents(data, budget, true);
    ignored.push(name + ' · only the first sheet is read');
    return readSheet(data);
  }
  const text = new TextDecoder('utf-8', { fatal: true }).decode(data);
  if (!/\.json$/i.test(name)) return parseCsv(text);
  const rows = JSON.parse(text);
  check(Array.isArray(rows) && rows.length && rows.length <= 50000 &&
    rows.every((r) => r && typeof r === 'object' && !Array.isArray(r)), 'Choose a JSON array of flat records.');
  const header = [...new Set(rows.flatMap(Object.keys))];
  check(header.length <= 500 && rows.length * header.length <= 3_000_000, 'Choose fewer columns.');
  return [header, ...rows.map((r) => header.map((k) => Object.hasOwn(r, k) ? r[k] : ''))];
}

export async function readSourceFiles(input, profile) {
  const files = sourceFiles(input, profile), budget = { left: 50_000_000 };
  const ignored = [], tables = {}, parts = [];
  for (const file of files) {
    const groups = new Map();
    if (/\.zip$/i.test(file.name)) {
      for (const entry of await contents(file.data, budget)) {
        const key = profile.table(entry.name);
        if (!key || entry.name.startsWith('._') || !formats.test(entry.name)) { ignored.push(entry.name); continue; }
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(entry);
      }
      check(groups.has(file.section), 'No ' + file.section + ' list found in ' + file.name + '. Choose the spreadsheet inside the ZIP.');
    } else groups.set(file.section, [file]);
    for (const [key, entries] of groups) {
      check(!tables[key], 'Two uploads contain ' + key + '. Choose that list only once.');
      for (const entry of ordered(entries, key)) {
        const [header, ...rows] = await readList(entry, budget, ignored);
        check(header?.length && header.length <= 500, 'Choose a list with headings and up to 500 columns.');
        const grid = tables[key] ??= [header];
        check(header.length === grid[0].length && header.every((name, i) => name === grid[0][i]),
          'The columns in ' + entry.name + ' differ from the first part. Choose matching exports.');
        check(grid.length + rows.length <= 50001, 'Choose up to 50,000 rows per list across all parts.');
        for (const row of rows) grid.push(row);
        if (entries.length > 1) parts.push({ section: key, name: entry.name, count: rows.length });
      }
    }
  }
  check(tables.contacts, 'No contact list found. Choose the contacts file separately.');
  return { tables, ignored, parts };
}
