/** Only a one-use reference passes between apps. No Customer Desk read ever
 * runs with a marketing key. The issuing app rechecks the sample on demand. */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { discovery, recordEvent, validTrack, maxEvents, planAction } from '../page/blocks/prospect-model.js';
import { record, valuesOf } from '../page/blocks/register-model.js';
import { OPENED, TAP } from './door.mjs';
import { publicLink } from './shortlist.mjs';
import { segment } from '../page/blocks/audience-model.js';

const fail = message => ({ ok: false, message });
const unavailable = fail('This code is unavailable. Check access and ask for a fresh code.');
const changed = fail('The company or its history changed. Review the latest records before saving.');
const unknown = fail('Save not confirmed. Check the register and approvals in Recued before trying again.');
const canonical = domain => domain.toLowerCase().replace(/^www\./, '');
const hash = domain => createHash('sha256').update(canonical(domain)).digest('hex').slice(0, 40);
export const logId = domain => 'prospect-' + hash(domain);
const contactId = domain => 'company-' + hash(domain);

export function makeExchange(destination, now = Date.now, inbox, results) {
  const offers = new Map();
  let generation = 0;
  const remove = code => {
    clearTimeout(offers.get(code)?.timer);
    offers.delete(code);
  };
  return {
    inbox, results,
    ready: () => !!destination(),
    clear() { generation++; for (const code of offers.keys()) remove(code); inbox?.clear(); },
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
    async claim(code, key, actor) {
      if (actor && inbox && destination() && /^[a-f0-9]{32}$/.test(code)) {
        const claim = await inbox.claim(code, actor);
        if (!claim || !destination()) return;
        return reviewed(claim, claim);
      }
      const held = offers.get(code);
      const valid = () => held && offers.get(code) === held && held.site === destination() &&
        held.until > now() && (!held.key || held.key === key);
      if (!valid()) return;
      held.key = key;
      const company = await held.check();
      if (!company || !valid()) { remove(code); return; }
      return reviewed({ company, valid, finish: () => remove(code) }, held);
    },
  };
}

function reviewed({ company, valid, finish }, held) {
  return { company, valid, finish,
    preview(matches, other) {
      held.preview = { company: JSON.stringify(company), create: !matches.length,
        customers: new Map([...matches, ...other].filter(active).map(c => [c.id, c._record.revision])) };
    },
    confirmed(body) {
      return valid() && held.preview?.company === JSON.stringify(company) && (body.create === true ? held.preview.create :
        held.preview.customers.has(body.client) && held.preview.customers.get(body.client) === body.seen);
    } };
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
export function offeredCompany(sample, { id, campaign, revision, reporting }) {
  if (!sample.ok || sample.campaign !== campaign || sample.revision !== revision || sample.access !== 'decide') return;
  const company = sample.companies.find(r => r.id === id && r.decision === 'keep');
  if (!company) return;
  const { name, domain, fit } = company;
  const source = company.evidence.find(e => e.url && e.field === 'identity') ?? company.evidence.find(e => e.url);
  // Only the cited fields projected by companyScope may cross with this
  // handoff. The original sample and individual signals stay in Marketing.
  const audience = reporting && { campaign, name: sample.name, industry: company.industry,
    location: company.location, size: segment(company, 'employees') };
  return { name, domain: canonical(domain), fit, at: sample.at, url: source?.url, ...(audience && { audience }) };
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

function activity(row, client) {
  const stored = row.data.prospect;
  if (row.kind !== 'log' || !active(row) || !active(client) || !validTrack(stored) || row.id !== logId(stored.domain)) return;
  // The board has no use for the owner's sealed reference. Edits always
  // start from the full activity in the register, preserving the reference.
  const { attribution, ...track } = stored;
  const { assignee, bell } = row;
  return { id: row.id, seen: row._record.revision, customer: customer(client), track,
    plan: { assignee, bell, action: row.data.action, awaiting: row.data.awaiting === true } };
}

export function makeProspects(door, exchange, notify, now = Date.now) {
  const pending = new Map(), busy = new Set();
  // Two managers may have separate codes for the same domain. Keep the
  // register check and the two possible writes together in this Workshop.
  let accepting = false;
  return async function handle(actor, body) {
    const { person, tools, by, authorized } = actor;
    const key = person.id, { action, code } = body ?? {};
    const inbox = exchange?.inbox;
    if (busy.has(key)) return fail('Another request is still running.');
    const held = pending.get(key) ?? inbox?.pending(key);
    if (held && action !== 'status') return { ok: false, asked: true };
    if (action === 'accept' && accepting) return fail('Another handoff is in progress. Review again in a moment.');
    if (action === 'accept') accepting = true;
    busy.add(key);
    const waiting = (result, id) => {
      if (!result.ref) return unknown;
      if (pending.size >= 200) pending.delete(pending.keys().next().value);
      const request = { ref: result.ref, id,
        ...(action === 'accept' && id?.startsWith('prospect-') && code?.length === 32 && { handoff: code }) };
      pending.set(key, request);
      inbox?.remember(key, request);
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
        if (!held) return unknown;
        const { ref, id } = held;
        const result = await door.follow(person.key, ref);
        if (result.asked || ['silent', 'busy'].includes(result.why)) return { ok: false, asked: true };
        pending.delete(key);
        inbox?.remember(key);
        if (!result.ok || (id && (result.answer?.done !== true || result.answer.id !== id))) return unknown;
        if (held.handoff) inbox?.close(held.handoff, actor, false);
        if (id) notify();
        return { ok: true, message: 'Request completed. Check the register. Review any unfinished handoff again.' };
      }
      if (inbox && (action === 'dismiss' || action === 'release') && body.confirm === true)
        return inbox.close(code, actor, action === 'release');
      if (!['list', 'documents', 'event', 'plan', 'preview', 'accept'].includes(action)) return unavailable;
      // Refresh the same complete, per-account office read as the register.
      // A preview must see current revisions without reloading every old activity.
      const data = await (actor.read ? actor.read() : door.run(person.key, tools.read, {}, OPENED));
      if (data.asked) return waiting(data);
      if (!data.ok || !Array.isArray(data.answer?.clients) || !Array.isArray(data.answer?.items) || !authorized())
        return fail('Cannot verify the full customer register. Refresh and check access.');
      if (action === 'documents') {
        const item = data.answer.items.find(r => r.id === body.id);
        const client = item && data.answer.clients.find(c => c.id === item.client);
        const found = client && activity(record(item), record(client));
        const input = body.document;
        if (!found || found.seen !== body.seen || found.customer.id !== body.client ||
            found.customer.seen !== body.customerSeen || !found.customer.name?.trim()) return changed;
        if (input?.source || !['list', 'history', 'reviewList', 'preview', 'issue', 'submit'].includes(input?.action))
          return unavailable;
        // Keep only a stable link to this discovery. No campaign data or
        // confidential CRM notes enter a document or a customer review link.
        const id = hash(found.id + ':' + found.track.events[0].at);
        return actor.documents?.(input, { id, customer: found.customer.name.trim() }) ?? unavailable;
      }
      const clients = new Map(data.answer.clients.map(c => [c.id, record(c)]));
      const entries = data.answer.items.filter(r => r.id.startsWith('prospect-')).map(record);
      const people = actor.people?.() ?? [];
      if (action === 'list') {
        const history = new Set(entries.map(e => e.id));
        // A confirmed contact can predate an interrupted activity write.
        // This is a recovery hint only. Finishing still requires a live offer.
        const unfinished = [...clients.values()].filter(c => active(c) && typeof c.data.prospectDomain === 'string' &&
          c.id === contactId(c.data.prospectDomain) && !history.has(logId(c.data.prospectDomain)))
          .map(c => ({ name: c.name, domain: c.data.prospectDomain }));
        const requests = await inbox?.list(actor) ?? [];
        if (!authorized()) return unavailable;
        return { ok: true, people, requests, unfinished, prepare: actor.prepare, activities: entries.map(e => activity(e, clients.get(e.client))).filter(Boolean) };
      }
      if (action === 'event' || action === 'plan') {
        const row = entries.find(e => e.id === body.id);
        if (!row || !activity(row, clients.get(row.client)) || row._record.revision !== body.seen) return changed;
        if (action === 'plan') {
          const plan = planAction(body, people);
          if (!plan) return fail('Choose a current office team member, next action and due date.');
          const { assignee, bell, action: next } = plan;
          const args = valuesOf({ ...row, assignee, bell, data: { ...row.data, action: next, awaiting: false } });
          return await write(tools.edit, { ...args, id: row.id, seen: body.seen, tap: randomUUID() });
        }
        if (row.data.prospect.events.length >= maxEvents) return fail('History is full. Use a separate Customer Desk activity for further evidence.');
        const track = recordEvent(row.data.prospect, body, by, now());
        if (!track || (body.source && !publicLink(body.source))) return fail('Check the date, evidence and optional public HTTPS link. Corrections need a reason.');
        const args = valuesOf({ ...row, data: { ...row.data, prospect: track } });
        return await write(tools.edit, { ...args, id: row.id, seen: body.seen, tap: randomUUID() });
      }
      const offer = await exchange.claim(code, key, actor);
      if (!offer || !authorized()) return code?.length === 32 ?
        fail('This handoff is unavailable. Refresh the inbox and check the reviewer’s access and saved sample.') : unavailable;
      // Never disclose campaign details or segment membership to the receiver.
      const { audience, ...company } = offer.company;
      const existing = entries.find(r => r.id === logId(company.domain));
      if (existing) {
        const found = activity(existing, clients.get(existing.client));
        offer.finish();
        return found ? { ok: true, existing: found } : fail('A previous handoff is archived or unavailable. Check the existing contact and activity.');
      }
      const all = [...clients.values()], matches = all.filter(c => match(c, company));
      if (action === 'preview') {
        const term = lower(body.search);
        const other = term ? all.filter(c => active(c) && !matches.includes(c) &&
          [c.name, c.data.company].some(v => lower(v).includes(term))).slice(0, 20) : [];
        offer.preview(matches, other);
        return { ok: true, company, reporting: !!audience, matches: matches.map(customer), other: other.map(customer) };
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
        const refreshed = await exchange.claim(code, key, actor);
        if (!refreshed?.confirmed(body) || !authorized())
          return fail('Company saved. Sharing or the sample changed before the discovery log could be added.');
      } else if (!active(client) || body.seen !== client._record.revision) return changed;
      if (!offer.valid()) return unavailable;
      const track = discovery(company, by, now());
      if (audience) {
        const tag = exchange.results?.seal(track, audience);
        if (!tag) return changed;
        // One approved write. A rejected or unfinished discovery cannot count.
        track.attribution = tag;
      }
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
