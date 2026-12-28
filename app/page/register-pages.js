/** One contract for the complete read. A caller must never see an incomplete
 * list as a successful report, automation input or import comparison. */
export async function registerPages(call) {
  const first = await call('first', '');
  if (!first.ok) return first;
  const { continuation, ...answer } = first.answer ?? {};
  const failed = { ok: false, why: 'said', say: 'The register could not be read in full. Refresh before continuing.' };
  if (!answer.who || !continuation || typeof continuation !== 'object' || Array.isArray(continuation)) return failed;
  for (const [name, start] of Object.entries(continuation)) {
    if (!['mine', 'shared', 'clients', 'links', 'files', 'notes', 'items'].includes(name) || !Array.isArray(answer[name])) return failed;
    if (!start) continue;
    const rows = answer[name].slice(), seen = new Set(), ids = new Set(rows.map(r => r.id));
    let cursor = start;
    while (cursor) {
      if (!rows.length || typeof cursor !== 'string' || seen.has(cursor)) return failed;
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
      cursor = data.continuation[name];
    }
    answer[name] = rows;
  }
  return { ok: true, answer };
}
