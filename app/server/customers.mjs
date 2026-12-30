/** A directory search uses only this person's limited contact recipe.
 * Filter on the Workshop computer. No directory or search cache on disk. */
import { Refused } from './http.mjs';

const check = ok => { if (!ok) throw new Refused(400, { ok: false, why: 'page' }); };
const clean = value => String(value ?? '').trim().normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
const digits = value => clean(value).replace(/\D/g, '');
const text = (value, size = 256) => typeof value === 'string' && value.length <= size && !/[\x00-\x1f]/.test(value);
const key = value => text(value) && value.trim().length > 0;
const version = n => Number.isSafeInteger(n) && n >= 0;
const changed = () => ({ ok: false, say: 'The directory changed or could not be read in full. Check it again before continuing.' });
const card = record => record && key(record.id) && version(record.revision) && typeof record.name === 'string' ?
  { id: record.id, revision: record.revision, name: record.name, mobile: record.mobile ?? '', email: record.email ?? '' } : null;

export function matchCustomer(row, other) {
  const same = field => clean(row[field]) && clean(row[field]) === clean(other[field]);
  const mobile = digits(row.mobile);
  return [mobile && mobile === digits(other.mobile) && 'mobile', same('email') && 'email', same('name') && 'name'].filter(Boolean);
}

const contact = ({ name = '', mobile = '', email = '' }) => {
  check(text(name) && text(mobile, 80) && text(email, 254));
  return { name: name.trim(), mobile: mobile.trim(), email: email.trim() };
};

export function customerDirectory({ kit, config, run }) {
  const access = kit?.extras?.find(extra => extra.customers);
  if (!access) return null;
  const [list, add, read, link] = access.recipes;
  const can = me => me.as !== 'wall' && config.extras?.includes(list) && !config.halfway?.includes(list) &&
    access.recipes.every(name => me.person.tools.has(name));
  const handle = async (me, body) => {
    if (!can(me) || body?.layout !== kit.layout) throw new Refused(403, { ok: false, why: 'off' });
    const ask = async (recipe, args) => {
      const result = await run(me.person, recipe, args);
      // An owner can withdraw the grant while Recued is reading a page.
      if (!can(me)) throw new Refused(403, { ok: false, why: 'off' });
      return result;
    };
    const { action, id, tap, seen } = body;
    if (action === 'current') {
      check(key(id));
      const result = await ask(read, { id });
      if (!result.ok) return result;
      const answer = result.answer;
      if (!answer || (answer.seen != null && !version(answer.seen))) return changed();
      return { ok: true, seen: answer.seen ?? -1, linked: !!answer.linked, customer: card(answer.customer) };
    }
    if (action === 'find' || action === 'compare') {
      const { query = '', cursor = '' } = body;
      check(text(query) && text(cursor, 8192));
      const want = action === 'compare' ? contact(body) : null;
      const term = clean(query), number = /^[+\d\s().-]+$/.test(term) && digits(term);
      check(want ? want.mobile || want.name || want.email : term);
      const result = await ask(list, { cursor });
      if (!result.ok) return result;
      const { customers, cursor: next } = result.answer ?? {};
      if (!Array.isArray(customers) || (next && (!text(next, 8192) || next === cursor))) return changed();
      const matches = [];
      for (const row of customers) {
        const info = card(row);
        if (!info) return changed();
        const reasons = want && matchCustomer(info, want);
        if (want ? reasons.length : clean(info.name).includes(term) || clean(info.email).includes(term) ||
          (number && digits(info.mobile).includes(number))) matches.push(want ? { ...info, reasons } : info);
      }
      return { ok: true, matches, count: customers.length, cursor: next || '' };
    }
    check(typeof tap === 'string' && /^[a-f0-9]{24}$/.test(tap));
    if (action === 'create') {
      const data = contact(body);
      check(data.name && (!data.email || /^[^\s@]+@[^\s@]+$/.test(data.email)));
      const result = await ask(add, { ...data, tap });
      if (!result.ok) return result;
      const customer = card(result.answer?.customer);
      return customer ? { ok: true, customer } : changed();
    }
    check(action === 'link' && key(id) && (version(seen) || seen === -1) && version(body.revision) &&
      (key(body.customer) || (body.customer === '' && seen !== -1)));
    const result = await ask(link, { id, seen, customer: body.customer, revision: body.revision, tap });
    if (!result.ok) return result;
    return result.answer?.done ? { ok: true } : changed();
  };
  return { can, handle, layout: kit.layout, screens: access.customers, owns: recipe => access.recipes.includes(recipe) };
}

/** A separate owner choice and staff contract grant per source. The
 * requesting phone supplies a contact, never the id of a source record. */
export function linkedWork({ kit, config, run }) {
  const choices = kit?.extras?.filter(extra => extra.work);
  if (!choices?.length) return null;
  const allowed = (me, extra) => me.as !== 'wall' && config.extras?.includes(extra.recipe) &&
    !config.halfway?.includes(extra.recipe) && [extra.recipe, ...extra.work.requires].every(recipe => me.person.tools.has(recipe));
  const sources = me => choices.filter(extra => allowed(me, extra)).map(({ work: { kind, app } }) => ({ kind, app }));
  const handle = async (me, body) => {
    const extra = choices.find(one => one.work.kind === body?.source);
    const permit = () => {
      if (!extra || body.layout !== kit.layout || !allowed(me, extra)) throw new Refused(403, { ok: false, why: 'off' });
    };
    permit();
    const { id, cursor = '' } = body;
    check(key(id) && text(cursor, 8192));
    const result = await run(me.person, extra.recipe, { customer: id, cursor });
    permit();
    if (!result.ok) return { ok: false, why: result.why, asked: !!result.asked };
    const { items, cursor: next } = result.answer ?? {};
    if (!Array.isArray(items) || items.length > 5 || items.some(row => !row?.at || !Number.isFinite(new Date(row.at).getTime())) ||
      (next != null && (!text(next, 8192) || (next && next === cursor)))) return { ok: false, why: 'page' };
    return { ok: true, items: items.map(extra.work.describe), cursor: next || '' };
  };
  return { layout: kit.layout, sources, handle, owns: recipe => choices.some(extra => extra.recipe === recipe) };
}
