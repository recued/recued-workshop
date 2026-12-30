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
    const ask = (recipe, args) => run(me.person, recipe, args);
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
