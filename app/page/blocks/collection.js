/** The same decision drives the list on the phone, the review screen and the exact set being shared.
 *  Notes are explicit requests. A new suggestion can never clear one, or count as an approval. */
export const collection = ({ people = [], pictures = [], scan: saved, scanned }, suggestions = {}) => {
  const roster = new Map(people.map((person) => [person.id, { ...person, approved: [], pending: [] }]));
  let local;
  if (saved) {
    try { local = JSON.parse(saved); } catch { /* A damaged scan cannot prevent manual review. */ }
  }
  const list = (value) => Array.isArray(value) ? value : [];
  const excluded = new Set(list(local?.excluded)), blank = new Set(list(local?.blank)), unknown = new Set(list(local?.unknown));
  const batch = local?.matches && typeof local.matches === 'object' ? local.matches : {};
  for (const id of excluded) if (roster.has(id)) roster.get(id).unusable = true;
  const scans = new Map((suggestions?.photos ?? []).map((one) => [one.file, one]));
  const matches = new Map();
  for (const { ref, person } of suggestions?.matches ?? []) {
    if (!matches.has(ref)) matches.set(ref, []);
    matches.get(ref).push(person);
  }
  const shots = pictures.map((photo) => {
    const scan = scans.get(`${photo.id}.jpg`), fresh = photo.state === 'new';
    // A completed local scan, even one with zero matches, supersedes previous suggestions
    // for the files it actually read. A manual review always wins over either source.
    const read = Object.hasOwn(batch, photo.id) && Array.isArray(batch[photo.id]);
    const suggested = read ? batch[photo.id] : matches.get(scan?.ref) ?? [];
    const ids = fresh ? [photo.suggestion, ...suggested.filter((id) => !excluded.has(id))] : (photo.recipients ?? '').split('|');
    const names = [...new Set(ids)].filter((id) => roster.has(id));
    const one = { ...photo, state: photo.blocked ? 'held' : photo.state, names, caption: (fresh ? scan?.caption : photo.caption) ?? '', key: `${photo.id}-r${photo.seen}` };
    if (read) {
      one.matched = suggested.some((id) => roster.has(id) && !excluded.has(id));
      if (fresh) one.warning = blank.has(photo.id) ? 'No face detected' : unknown.has(photo.id) ? 'Unrecognised face' : !one.matched ? 'No match' : '';
    }
    for (const id of names) {
      const person = roster.get(id);
      if (one.state === 'approved') person.approved.push(one);
      if (one.state === 'new') person.pending.push(one);
    }
    return one;
  });
  for (const person of roster.values()) {
    const afterNote = (shot) => shot.updated && person.marked && shot.updated > person.marked;
    const outstanding = person.notice && !person.approved.some(afterNote) && !(person.notice === 'taken' && person.pending.some(afterNote));
    person.status = outstanding ? (person.notice === 'taken' ? 'taken' : 'again') : person.approved.length ? 'covered' : person.pending.length ? 'pending' : 'missing';
    person.preview = person.approved.map((photo) => photo.key).join(',');
    person.current = Boolean(person.release && person.selection === person.preview);
    person.delivery = !person.preview ? 'empty' : person.current && person.sent ? 'sent' : person.current && person.attempting ? 'check' : !person.email ? 'address' : person.current ? 'shared' : 'ready';
  }
  const latest = [...scans.values()].map((one) => one.at).filter(Boolean).sort().at(-1);
  const checked = shots.filter((one) => one.matched !== undefined);
  const result = scanned && checked.length ? { at: scanned, total: checked.length, matched: checked.filter((one) => one.matched).length,
    unscanned: shots.filter((one) => one.state === 'new' && one.matched === undefined).length } : null;
  return { shots, roster, people: [...roster.values()], latest, result };
};
