/** Visit one explicitly filtered group, validating every cursor and the
 * full count before the caller can publish any totals. No page cache. */
const check = ok => { if (!ok) throw new Error('Incomplete records list'); };

export async function readGroup({ kit, entity, filters, field, matches, read, live, visit }) {
  const wanted = filters[field];
  const cursors = new Set(), ids = new Set();
  let cursor, total;
  do {
    check(live());
    const query = { owner: { publisher: kit.publisher, pack_slug: kit.pack.slug }, entity, filters,
      sort: 'id', limit: 200, ...(cursor ? { cursor } : { group_by: field }) };
    const page = await read(query);
    check(Array.isArray(page?.records));
    if (!cursor) {
      const count = page.group_counts;
      check(count?.complete === true && count.group_by === field && Array.isArray(count.groups) &&
        count.groups.length <= 1 && count.groups.every(g => g.key === wanted && Number.isSafeInteger(g.count) && g.count >= 0));
      total = count.groups[0]?.count ?? 0;
    }
    for (const item of page.records) {
      check(typeof item?.id === 'string' && item.id && !ids.has(item.id) && ids.size < total && matches(item));
      ids.add(item.id);
      visit(item);
    }
    cursor = page.next_cursor;
    if (cursor !== undefined) {
      check(typeof cursor === 'string' && cursor && !cursors.has(cursor) && page.records.length && ids.size < total);
      cursors.add(cursor);
    }
  } while (cursor);
  check(ids.size === total && live());
}
