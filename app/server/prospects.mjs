/** Only a one-use reference passes between apps. No Customer Desk read ever
 * runs with a marketing key. The issuing app rechecks the sample on demand. */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { discovery, recordEvent, validTrack, maxEvents } from '../page/blocks/prospect-model.js';
import { record, valuesOf } from '../page/blocks/register-model.js';
import { OPENED, TAP } from './door.mjs';
import { publicLink } from './shortlist.mjs';

const fail = message => ({ ok: false, message });
const unavailable = fail('This code is unavailable. Check access and ask for a fresh code.');
const changed = fail('The company or its history changed. Review the latest records before saving.');
const unknown = fail('Save not confirmed. Check the register and approvals in Recued before trying again.');
const canonical = domain => domain.toLowerCase().replace(/^www\./, '');
const hash = domain => createHash('sha256').update(canonical(domain)).digest('hex').slice(0, 40);
const logId = domain => 'prospect-' + hash(domain);
const contactId = domain => 'company-' + hash(domain);

export function makeExchange(destination, now = Date.now) {
  const offers = new Map();
  let generation = 0;
  const remove = code => {
    clearTimeout(offers.get(code)?.timer);
    offers.delete(code);
  };
  return {
    ready: () => !!destination(),
    clear() { generation++; for (const code of offers.keys()) remove(code); },
    async offer(check) {
      const site = destination(), started = generation;
      if (!site || !await check() || destination() !== site || generation !== started) return unavailable;
      if (offers.size >= 100) remove(offers.keys().next().value);
      const code = randomBytes(12).toString('hex'), duration = 5 * 60_000, until = now() + duration;
      const timer = setTimeout(() => remove(code), duration);
      timer.unref();
      offers.set(code, { site, check, timer, until });
      return { ok: true, code, until };
    },
    async claim(code, key) {
      const held = offers.get(code);
      const valid = () => held && offers.get(code) === held && held.site === destination() &&
        held.until > now() && (!held.key || held.key === key);
      if (!valid()) return;
      held.key = key;
      const company = await held.check();
      if (!company || !valid()) { remove(code); return; }
      return { company, valid, finish: () => remove(code),
        preview(matches, other) {
          held.preview = { create: !matches.length, customers: new Map([...matches, ...other].filter(active).map(c => [c.id, c._record.revision])) };
        },
        confirmed(body) {
          return valid() && held.preview && (body.create === true ? held.preview.create :
            held.preview.customers.has(body.client) && held.preview.customers.get(body.client) === body.seen);
        } };
    },
  };
}

export function prospectRole(kit, config, job, person) {
  const spec = kit?.prospects;
  if (!spec || job?.id !== spec.role || !config.extras?.includes(spec.permission)) return;
  const tools = {};
  for (const key of ['read', 'create', 'add', 'edit']) {
    const name = spec[key], tool = person.tools.get(name);
    if (tool?.name !== kit.publisher + '/' + name || !job.recipes.includes(name)) return;
    tools[key] = tool;
  }
  return tools;
}

// A share is about one kept row and revision. Never accept a name, domain,
// outcome or source URL from the offering browser.
export function offeredCompany(sample, { id, campaign, revision }) {
  if (!sample.ok || sample.campaign !== campaign || sample.revision !== revision || sample.access !== 'decide') return;
  const company = sample.companies.find(r => r.id === id && r.decision === 'keep');
  if (!company) return;
  const { name, domain, fit } = company;
  const source = company.evidence.find(e => e.url && e.field === 'identity') ?? company.evidence.find(e => e.url);
  return { name, domain: canonical(domain), fit, at: sample.at, url: source?.url };
}

const active = row => row && !row.archived && !row.merged_into;
const lower = text => String(text ?? '').trim().normalize('NFKC').toLowerCase();
function match(row, company) {
  const domain = company.domain;
  return row.id === contactId(domain) || lower(row.data.prospectDomain) === domain ||
    lower(row.email).endsWith('@' + domain) || [row.name, row.data.company].some(s => lower(s) === lower(company.name));
}
function customer(row) {
  return { id: row.id, name: row.name, company: row.data.company, email: row.email,
    seen: row._record.revision, inactive: !active(row) };
}

function activity(row, clients) {
  const track = row.data.prospect, client = clients.get(row.client);
  if (row.kind !== 'log' || !active(row) || !active(client) || !validTrack(track) || row.id !== logId(track.domain)) return;
  return { id: row.id, seen: row._record.revision, customer: customer(client), track };
}

export function makeProspects(door, exchange, notify, now = Date.now) {
  const pending = new Map(), busy = new Set();
  // Two managers may have separate codes for the same domain. Keep the
  // register check and the two possible writes together in this Workshop.
  let accepting = false;
  return async function handle(actor, body) {
    const { person, tools, by, authorized } = actor;
    const key = person.id, { action, code } = body ?? {};
    if (busy.has(key)) return fail('Another request is still running.');
    if (pending.has(key) && action !== 'status') return { ok: false, asked: true };
    if (action === 'accept' && accepting) return fail('Another handoff is in progress. Review again in a moment.');
    if (action === 'accept') accepting = true;
    busy.add(key);
    const waiting = (result, id) => {
      if (!result.ref) return unknown;
      if (pending.size >= 200) pending.delete(pending.keys().next().value);
      pending.set(key, { ref: result.ref, id });
      return { ok: false, asked: true };
    };
    const write = async (tool, args) => {
      if (!authorized() || !Object.keys(args).every(k => Object.hasOwn(tool.fields, k))) return changed;
      const result = await door.run(person.key, tool, args, TAP);
      if (result.asked) return waiting(result, args.id);
      if (!result.ok || result.answer?.done !== true || result.answer.id !== args.id) return unknown;
      notify();
      return { ok: true };
    };
    try {
      if (!authorized()) return unavailable;
      if (action === 'status') {
        if (!pending.has(key)) return unknown;
        const { ref, id } = pending.get(key);
        const result = await door.follow(person.key, ref);
        if (result.asked || ['silent', 'busy'].includes(result.why)) return { ok: false, asked: true };
        pending.delete(key);
        if (!result.ok || (id && (result.answer?.done !== true || result.answer.id !== id))) return unknown;
        if (id) notify();
        return { ok: true, message: 'Request completed. Check the register. Review any unfinished handoff again.' };
      }
      if (!['list', 'event', 'preview', 'accept'].includes(action)) return unavailable;
      // The regular office reader follows every cursor and rejects partial lists.
      const data = await door.run(person.key, tools.read, {}, OPENED);
      if (data.asked) return waiting(data);
      if (!data.ok || !Array.isArray(data.answer?.clients) || !Array.isArray(data.answer?.items) || !authorized())
        return fail('Cannot verify the full customer register. Refresh and check access.');
      const clients = new Map(data.answer.clients.map(c => [c.id, record(c)]));
      const entries = data.answer.items.filter(r => r.id.startsWith('prospect-')).map(record);
      if (action === 'list') return { ok: true, activities: entries.map(e => activity(e, clients)).filter(Boolean) };
      if (action === 'event') {
        const row = entries.find(e => e.id === body.id);
        if (!row || !activity(row, clients) || row._record.revision !== body.seen) return changed;
        if (row.data.prospect.events.length >= maxEvents) return fail('History is full. Use a separate Customer Desk activity for further evidence.');
        const track = recordEvent(row.data.prospect, body, by, now());
        if (!track || (body.source && !publicLink(body.source))) return fail('Check the date, evidence and optional public HTTPS link. Corrections need a reason.');
        const args = valuesOf({ ...row, data: { ...row.data, prospect: track } });
        return await write(tools.edit, { ...args, id: row.id, seen: body.seen, tap: randomUUID() });
      }
      const offer = await exchange.claim(code, key);
      if (!offer || !authorized()) return unavailable;
      const { company } = offer;
      const existing = entries.find(r => r.id === logId(company.domain));
      if (existing) {
        const found = activity(existing, clients);
        offer.finish();
        return found ? { ok: true, existing: found } : fail('A previous handoff is archived or unavailable. Check the existing contact and activity.');
      }
      const all = [...clients.values()], matches = all.filter(c => match(c, company));
      if (action === 'preview') {
        const term = lower(body.search);
        const other = term ? all.filter(c => active(c) && !matches.includes(c) &&
          [c.name, c.data.company].some(v => lower(v).includes(term))).slice(0, 20) : [];
        offer.preview(matches, other);
        return { ok: true, company, matches: matches.map(customer), other: other.map(customer) };
      }
      if (body.confirm !== true || !offer.confirmed(body)) return unavailable;
      let client = clients.get(body.client);
      if (body.create === true) {
        if (matches.length || body.client) return changed;
        client = { id: contactId(company.domain), name: company.name, category: 'Prospect',
          data: { company: company.name, prospectDomain: company.domain } };
        const saved = await write(tools.create, { ...valuesOf(client), id: client.id, tap: randomUUID() });
        if (!saved.ok) return saved;
        // Never continue a multi-step save on the strength of an earlier share.
        if (!await exchange.claim(code, key) || !authorized()) return fail('Company saved. Sharing ended before the discovery log could be added.');
      } else if (!active(client) || body.seen !== client._record.revision) return changed;
      if (!offer.valid()) return unavailable;
      const track = discovery(company, by, now());
      const row = { kind: 'log', state: 'Recorded', subject: 'Prospect discovery · ' + company.name,
        client: client.id, when_at: new Date(company.at).toISOString(),
        data: { channel: 'Prospect', prospect: track, notes: company.domain } };
      const result = await write(tools.add, { ...valuesOf(row), id: logId(company.domain), tap: randomUUID() });
      if (result.ok) offer.finish();
      if (body.create && !result.ok && !result.asked) return fail('Company saved. Discovery log unconfirmed. Check the register before continuing.');
      return result;
    } finally {
      busy.delete(key);
      if (action === 'accept') accepting = false;
    }
  };
}
