/** One contract for the complete read. A caller must never see an incomplete
 * list as a successful report, automation input or import comparison. */
export async function registerPages(call, { previous, progress } = {}) {
  const first = await call('first', '');
  if (!first.ok) return first;
  const { continuation, ...answer } = first.answer ?? {};
  const failed = { ok: false, why: 'said', say: 'The register could not be read in full. Refresh before continuing.' };
  if (!answer.who || !continuation || typeof continuation !== 'object' || Array.isArray(continuation)) return failed;
  if (previous && previous.who !== answer.who) return failed;
  const lists = ['mine', 'shared', 'clients', 'links', 'files', 'notes', 'items'];
  for (const name of lists) if (Array.isArray(answer[name])) progress?.(answer[name].length);
  const pending = [];
  for (const [name, cursor] of Object.entries(continuation)) {
    if (!lists.includes(name) || !Array.isArray(answer[name])) return failed;
    if (!cursor) continue;
    const rows = answer[name] = answer[name].slice(), ids = new Set(rows.map(r => r?.id));
    if (!rows.length || ids.size !== rows.length || ids.has(undefined)) return failed;
    pending.push({ name, cursor, rows, ids, seen: new Set() });
  }
  // Recued retains a bounded set of cursors per pack. Take one page at
  // a time from each list so a long list cannot expire the others.
  while (pending.length) {
    const part = pending.shift();
    const { name, cursor, rows, ids, seen } = part;
    if (typeof cursor !== 'string' || seen.has(cursor)) return failed;
    // Only the office server supplies a previous read. Its recipe orders
    // newest edit first and archives in place. Cross all same-time edits
    // and require an unchanged boundary before reusing the older tail.
    const prior = previous?.[name], newest = prior?.[0]?._record?.updated_at, last = rows.at(-1);
    if (rows[0]._record?.updated_at >= newest && last._record?.updated_at < newest) {
      const at = prior.findIndex(r => r.id === last.id && r._record.revision === last._record.revision);
      if (at >= 0) {
        for (let i = at + 1; i < prior.length; i++) if (!ids.has(prior[i].id)) rows.push(prior[i]);
        continue;
      }
    }
    seen.add(cursor);
    const page = await call(name, cursor);
    if (!page.ok) return page.asked ? failed : page;
    const data = page.answer;
    if (data?.who !== answer.who || !data.continuation || !Array.isArray(data[name]) || !data[name].length ||
        data.item?.id !== answer.item?.id || data.item?._record?.revision !== answer.item?._record?.revision) return failed;
    for (const row of data[name]) {
      if (!row?.id || ids.has(row.id)) return failed;
      rows.push(row); ids.add(row.id);
    }
    progress?.(data[name].length);
    part.cursor = data.continuation[name];
    if (part.cursor) pending.push(part);
  }
  return { ok: true, answer };
}

// Every activity is linked to an existing contact, including archived
// contacts. Use their IDs to plan disjoint index ranges. A single import
// can share a long prefix. Split at the first differing character, never
// between an ID and other IDs that start with that entire ID.
function prefixes(clients) {
  const visit = (ids, prefix) => {
    if (ids.length <= 4096) return [prefix];
    const last = ids.at(-1);
    let length = prefix.length;
    while (length < ids[0].length && ids[0][length] === last[length]) length++;
    if (length === ids[0].length) return [prefix];
    const groups = new Map();
    for (const id of ids) {
      const end = length + (id.codePointAt(length) > 0xffff ? 2 : 1);
      const part = id.slice(0, end);
      if (!groups.has(part)) groups.set(part, []);
      groups.get(part).push(id);
    }
    if (groups.size === 1 || groups.size > 64) return [prefix];
    return [...groups].flatMap(([part, values]) => visit(values, part));
  };
  return visit(clients.map(c => c.id).sort(), '');
}

/** The large office read only. Field workers never receive a directory or
 * control which contacts their assigned-job recipe reads. */
export async function officePages(read, { previous, progress, order = '-_record.created_at' } = {}) {
  const failure = { ok: false, why: 'said', say: 'The register changed while opening. Refresh before continuing.' };
  const call = (register_part, register_cursor, register_prefix = '') =>
    read({ register_part, register_cursor, register_prefix, register_order: order });
  const result = await registerPages(async (part, cursor) => {
    if (part !== 'first') return call(part, cursor);
    const first = await call('directory', '');
    if (!first.ok) return first;
    const a = first.answer;
    // Completed lists have no property in the continuation object.
    if (!Array.isArray(a?.clients)) return failure;
    return { ok: true, answer: { ...a, items: [] } };
  }, { previous, progress });
  if (!result.ok) return result;
  const { answer } = result;
  if (!Array.isArray(answer.clients) || answer.clients.some(c => !c?.id) ||
      new Set(answer.clients.map(c => c.id)).size !== answer.clients.length) return failure;
  const items = new Map();
  for (const prefix of prefixes(answer.clients)) {
    const group = await registerPages(async (_, cursor) => {
      const page = await call('items', cursor, prefix);
      if (!page.ok) return page;
      const a = page.answer;
      if (a?.who !== answer.who || !a.continuation || !Array.isArray(a.items)) return failure;
      return { ok: true, answer: { who: a.who, items: a.items, continuation: { items: a.continuation.items } } };
    }, { previous: previous && { who: answer.who, items: previous.items.filter(r => r.client.startsWith(prefix)) }, progress });
    if (!group.ok) return group;
    for (const row of group.answer.items) {
      if (!row.id || !row.client?.startsWith(prefix)) return failure;
      // A merge moves an activity to the retained contact. The new revision
      // supersedes the old one if it was reused from a different range.
      const prior = items.get(row.id);
      if (prior && prior._record.revision === row._record.revision) return failure;
      if (!prior || prior._record.revision < row._record.revision) items.set(row.id, row);
    }
  }
  const time = order === '-_record.updated_at' ? 'updated_at' : 'created_at';
  answer.items = [...items.values()].sort((a, b) => b._record[time] - a._record[time] || (a.id < b.id ? 1 : -1));
  return result;
}
