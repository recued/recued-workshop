/** Parse only the organiser's selection. A name is never a lookup key for a
 *  spreadsheet or a Recued record. Leading zeroes in text IDs matter. */
const text = (value) => String(value ?? '').trim();
export const normalCode = (value) => text(value).normalize('NFKC').toLowerCase();
const clean = (s, max) => typeof s === 'string' && s === s.trim() && s.length <= max && !/[\u0000-\u001f\u007f]/.test(s);
export const validDetails = ({ code, name, email = '' }) => Boolean(clean(code, 100) && code && clean(name, 100) && name &&
  clean(email, 254) && (!email || /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(email)));

export const validEmployee = (p) => validDetails(p) && clean(p.department ?? '', 100) && clean(p.branch ?? '', 100);

export const parseCsv = (csv) => {
  const source = csv.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const head = source.split('\n', 1)[0];
  const separator = [',', ';', '\t'].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const rows = [];
  let row = [], value = '', quoted = false, closed = false;
  for (let i = 0; i <= source.length; i++) {
    const c = source[i] ?? '\n';
    if (quoted) {
      if (c !== '"') value += c;
      else if (source[i + 1] === '"') { value += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (c === separator || c === '\n') {
      row.push(value.trim()); value = ''; closed = false;
      if (c === '\n') { if (row.some(Boolean)) rows.push(row); row = []; }
    } else if (c === '"' && !value && !closed) quoted = true;
    else if (c === '"' || (closed && c.trim())) throw new Error('Check the double quotes in the spreadsheet.');
    else value += c;
  }
  if (quoted) throw new Error('A quoted cell in the spreadsheet is unfinished.');
  return rows;
};

export const peopleSheet = ([header, ...rows], staff = false) => {
  const names = (header ?? []).map((s) => normalCode(s).replace(/[_-]+/g, ' '));
  const column = (...choices) => {
    const hits = names.flatMap((v, i) => choices.includes(v) ? [i] : []);
    if (hits.length > 1) throw new Error(`More than one ${choices[0]} column. Keep one and try again.`);
    return hits[0];
  };
  const key = column('id', 'key', 'member id', 'roster key', 'employee number', 'employee id', 'staff id', 'employee no'), name = column('name', 'friendly name'), full = column('full name', 'real name');
  const email = column('email', 'email address', 'contact email'), photo = column('photo', 'filename', 'file name', 'file');
  const department = column('department', 'dept'), branch = column('branch', 'location');
  if (key === undefined || (name ?? full) === undefined) throw new Error('Put ID and Name in the first row. Email and Photo are optional.');
  const used = [key, name, full, email, ...(staff ? [department, branch] : [photo])];
  const skipped = header.flatMap((value, i) => used.includes(i) ? [] : [text(value) || 'Column ' + (i + 1)]);
  return { skipped, rows: rows.filter((row) => row.some((v) => text(v))).map((row) => ({
    department: text(row[department]), branch: text(row[branch]),
    code: text(row[key]), name: text(row[name]) || text(row[full]), email: text(row[email]), filename: text(row[photo]),
    error: row.length > names.length ? 'Extra cells in row' : row[key] instanceof Date || (typeof row[key] === 'number' && !Number.isSafeInteger(row[key])) ? 'Use a text ID' : '',
  })) };
};
export const tablePeople = (grid) => peopleSheet(grid).rows;

export const readTable = async (file) => {
  if (!file || file.size > 5_000_000) throw new Error('Choose an Excel or CSV file up to 5 MB.');
  if (/\.xlsx$/i.test(file.name)) {
    // Read the first worksheet on the organiser's device. No workbook upload.
    if (!globalThis.readXlsxFile) await import('../read-excel-file.min.js');
    const rows = await globalThis.readXlsxFile(file).catch(() => null);
    if (!rows?.length) throw new Error('Could not read the workbook. Save the first sheet as CSV and try again.');
    return rows[0].data ?? rows;
  }
  if (!/\.(csv|tsv)$/i.test(file.name)) throw new Error('Save your spreadsheet as XLSX or CSV first.');
  return parseCsv(await file.text());
};

export const readPeople = async (file, staff) => peopleSheet(await readTable(file), staff);

const image = /\.(jpe?g|png|webp)$/i;
export const headshots = (files) => [...files].filter((file) => image.test(file.name) &&
  !(file.webkitRelativePath || file.name).split('/').some((part) => part.startsWith('.')));
const fromFile = (file) => {
  const stem = file.name.replace(image, '').trim();
  const pair = /^(.+?)\s+-\s+(.+)$/.exec(stem);
  return { code: (pair?.[1] ?? stem).trim(), name: (pair?.[2] ?? stem).trim(), email: '', file };
};
const indexBy = (items, key) => {
  const index = new Map();
  for (const item of items) {
    const id = normalCode(key(item));
    if (!index.has(id)) index.set(id, []);
    index.get(id).push(item);
  }
  return (value) => index.get(normalCode(value)) ?? [];
};

export const pairPeople = (records, files, library) => {
  const pictures = headshots(files);
  const byFile = indexBy(pictures, (file) => file.name), byCode = indexBy(pictures, (file) => fromFile(file).code);
  const byStem = indexBy(pictures, (file) => file.name.replace(image, ''));
  const source = records ?? pictures.map(fromFile);
  if (!source.length) throw new Error('No people found. Choose a list or a folder with JPEG, PNG or WebP headshots.');
  const counts = indexBy(source, (p) => p.code), old = indexBy(library, (p) => p.code);
  const paired = source.map((row) => {
    const { code, name, email = '', filename, stem } = row;
    let candidates = row.file ? [row.file] : filename ? byFile(filename) : byCode(code);
    if (!candidates.length && !filename && stem) candidates = byStem(stem);
    const file = candidates.length === 1 ? candidates[0] : null;
    const error = row.error || (!validDetails({ code, name, email }) ? 'Check ID, name or email'
      : counts(code).length > 1 ? 'Duplicate ID' : old(code).length ? 'Already in library'
        : candidates.length > 1 ? 'Several photos for this ID' : !file ? 'Missing photo' : '');
    return { code, name, email, file, error };
  });
  const used = indexBy(paired.filter((p) => p.file), (p) => p.file.webkitRelativePath || p.file.name);
  for (const p of paired) if (!p.error && used(p.file.webkitRelativePath || p.file.name).length > 1) p.error = 'Photo used twice';
  return paired;
};

// Reject both sides of a conflict. Never let order decide who owns a picture.
export const flagCopies = (rows, library) => {
  const existing = new Map(library.map((p) => [p.digest, p.id]));
  const candidates = rows.filter((p) => p.digest);
  const copies = indexBy(candidates, (p) => p.digest);
  for (const p of candidates) {
    if (copies(p.digest).length > 1) p.error = 'Duplicate photo';
    else if (existing.has(p.digest) && existing.get(p.digest) !== p.id) p.error = 'Photo already in library';
  }
};

// Re-read the destination. The same code with the wrong photo or a changed
// address cannot count as a verified save, even if the write was accepted.
export const checkedPhotos = (expected, profiles) => {
  const byCode = indexBy(profiles, p => p.code);
  return expected.map(p => {
    const found = byCode(p.code), current = found[0];
    return found.length === 1 && (!p.id || current.id === p.id) && current.photo && p.digest && current.digest === p.digest &&
      current.name === p.name && (current.email || '') === (p.email || '') ? 'verified' : 'uncertain';
  });
};

export const directoryResults = (changes, size, attempted) => changes.slice(0, size).map((p, i) => {
  const expected = attempted?.get(i);
  if (expected) return p.kind === 'same' && (!expected.id || expected.id === p.id) &&
    ['code', 'name', 'email', 'department', 'branch'].every(key => p.prior[key] === expected[key] || (!p.prior[key] && !expected[key]))
    ? 'verified' : 'uncertain';
  if (p.kind === 'same') return 'same';
  if (p.error) return p.error === 'Duplicate employee number' ? 'duplicate' : 'conflict';
  return attempted ? 'skipped' : p.kind === 'hire' ? 'add' : 'update';
});

// Suggest changes only by stable employee number. A partial or ambiguous file
// cannot produce a list of departures. Blanks never erase existing details.
export const staffChanges = (rows, profiles, retired = [], complete = false) => {
  if (!rows.length) throw new Error('No employees found. Choose a spreadsheet with at least one person.');
  const listed = indexBy(rows, (p) => p.code), existing = indexBy(profiles, (p) => p.code);
  const unavailable = new Set(retired.map(normalCode));
  const changes = rows.map((row) => {
    const { code } = row, [prior] = existing(code);
    const error = row.error || (!validEmployee(row) ? 'Check employee details'
      : listed(code).length > 1 || existing(code).length > 1 ? 'Duplicate employee number'
        : unavailable.has(normalCode(code)) ? 'Retired number' : '');
    if (error) return { ...row, kind: 'conflict', error };
    const next = { code: prior?.code ?? code, name: row.name, email: row.email || prior?.email || '',
      department: row.department || prior?.department || '', branch: row.branch || prior?.branch || '' };
    const fields = prior ? ['name', 'email', 'department', 'branch'].filter((key) => (prior[key] ?? '') !== next[key]) : [];
    const kind = !prior ? 'hire' : prior.left ? 'return' : !prior.since ? 'link' : fields.length ? 'edit' : 'same';
    return { ...next, id: prior?.id, seen: prior?.seen, kind, prior, fields };
  });
  if (complete && !changes.some((p) => p.error)) {
    for (const p of profiles) if (p.since && !p.left && !listed(p.code).length) changes.push({ ...p, kind: 'leave' });
  }
  return changes;
};

const day = 86_400_000;
export const staffFlags = (p, now = Date.now()) => {
  if (!p.since) return ['guest'];
  if (p.left) return ['former'];
  const flags = ['active'];
  if (Date.parse(p.since) >= now - 30 * day) flags.push('new');
  if (!p.photo) flags.push('missing');
  else if (!Number.isFinite(Date.parse(p.checked)) || Date.parse(p.checked) <= now - 365 * day) flags.push('refresh');
  return flags;
};
