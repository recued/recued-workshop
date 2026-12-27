/** The same decision drives the list on the phone, the review screen and the exact set being shared.
 *  Notes are explicit requests. A new suggestion can never clear one, or count as an approval. */
export const collection = ({ people = [], pictures = [] }, suggestions = {}) => {
  const roster = new Map(people.map((person) => [person.id, { ...person, approved: [], pending: [] }]));
  const scans = new Map((suggestions?.photos ?? []).map((one) => [one.file, one]));
  const matches = new Map();
  for (const { ref, person } of suggestions?.matches ?? []) {
    if (!matches.has(ref)) matches.set(ref, []);
    matches.get(ref).push(person);
  }
  const shots = pictures.map((photo) => {
    const scan = scans.get(`${photo.id}.jpg`), fresh = photo.state === 'new';
    const ids = fresh ? [photo.suggestion, ...(matches.get(scan?.ref) ?? [])] : (photo.recipients ?? '').split('|');
    const names = [...new Set(ids)].filter((id) => roster.has(id));
    const one = { ...photo, state: photo.blocked ? 'held' : photo.state, names, caption: (fresh ? scan?.caption : photo.caption) ?? '', key: `${photo.id}-r${photo.seen}` };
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
  return { shots, roster, people: [...roster.values()], latest };
};
