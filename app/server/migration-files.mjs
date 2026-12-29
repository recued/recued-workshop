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
  const sections = profile.sections;
  check(Array.isArray(files) && files.length && files.length <= (sections?.length ?? 2),
    sections ? 'Choose one file for each list.' : 'Choose contacts and optionally one history file.');
  const seen = new Set();
  let total = 0;
  return files.map(({ name, bytes, section }, i) => {
    check(typeof name === 'string' && name.length <= 255 && !/[\\/\x00-\x1f]/.test(name) &&
      (formats.test(name) || /\.zip$/i.test(name)) && typeof bytes === 'string');
    const data = Buffer.from(bytes, 'base64');
    total += data.length;
    check(data.length && data.toString('base64') === bytes && total <= MAX, 'Choose files up to 20 MB in total.');
    if (sections) {
      check(sections.includes(section) && (i || section === sections[0]) && !seen.has(section), 'Choose one file for each list, starting with contacts.');
      check(data.length <= 5_000_000 && /\.(csv|tsv|xlsx)$/i.test(name), 'Choose CSV, TSV or Excel files up to 5 MB each.');
      seen.add(section);
    }
    return { name, data, section: sections ? section : /\.zip$/i.test(name) ? 'archive' : i ? 'activities' : 'contacts' };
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

export async function readSourceFiles(input, profile) {
  const files = sourceFiles(input, profile), budget = { left: 50_000_000 };
  const ignored = [], tables = {};
  const add = async ({ name, data }, key) => {
    if (!key || !formats.test(name)) { ignored.push(name); return; }
    check(!tables[key], 'More than one file matches ' + key + '. Select the files individually.');
    if (/\.xlsx$/i.test(name)) {
      await contents(data, budget, true);
      tables[key] = await readSheet(data);
      ignored.push(name + ' · only the first sheet is read');
    } else {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(data);
      if (/\.json$/i.test(name)) {
        const rows = JSON.parse(text);
        check(Array.isArray(rows) && rows.length && rows.length <= 50000 &&
          rows.every((r) => r && typeof r === 'object' && !Array.isArray(r)), 'Choose a JSON array of flat records.');
        const header = [...new Set(rows.flatMap(Object.keys))];
        check(header.length <= 500 && rows.length * header.length <= 3_000_000, 'Choose fewer columns.');
        tables[key] = [header, ...rows.map((r) => header.map((k) => Object.hasOwn(r, k) ? r[k] : ''))];
      } else tables[key] = parseCsv(text);
    }
  };
  if (/\.zip$/i.test(files[0].name)) {
    check(files.length === 1, 'Choose one ZIP or separate files.');
    const entries = await contents(files[0].data, budget);
    for (const file of entries) await add(file, profile.table(file.name));
  } else {
    for (const file of files) await add(file, file.section);
  }
  check(tables.contacts, 'No contact list found. Choose the contacts file separately.');
  return { tables, ignored };
}
