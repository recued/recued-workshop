/** Pricing belongs to the first installation. The server chooses the
 * published revision and authorises the signed-in job on every calculation. */
import { randomUUID } from 'node:crypto';
import { calculatePrice, pricingProfile } from '../page/pricing.js';
import { hashOf } from './secrets.mjs';
import { OwnerError } from './owner.mjs';

const deny = message => { throw new OwnerError('said', message); };
const changed = () => deny('Pricing or staff roles changed. Refresh and check the profile again.');
const valid = (condition, message = 'Check the saved pricing profile.') => { if (!condition) deny(message); };
const calendars = new Map();
function day(zone, time) {
  if (!calendars.has(zone)) {
    if (calendars.size >= 32) calendars.clear();
    calendars.set(zone, new Intl.DateTimeFormat('sv-SE', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }));
  }
  return calendars.get(zone).format(time);
}
function dateOf(date) {
  valid(typeof date === 'string' && /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().startsWith(date), 'Choose a valid start date.');
  return date;
}

function versionOf(row) {
  valid(row && typeof row.zone === 'string' && row.zone.length < 100);
  day(row.zone, 0);
  valid(Array.isArray(row.roles) && row.roles.length <= 100 &&
    row.roles.every(r => typeof r === 'string' && /^[a-z0-9-]+\/[a-z0-9-]+$/.test(r) && r.length <= 160));
  return { profile: pricingProfile(row.profile), roles: [...new Set(row.roles)], zone: row.zone, start: dateOf(row.start) };
}

// Validate the entire history on restore. Neither drafts nor preview lines
// are a staff data source. A withdrawn version can never reactivate later.
export function pricingBook(data = []) {
  const known = new Set();
  valid(Array.isArray(data) && data.length <= 100 && JSON.stringify(data).length <= 4000000,
    'This pricing library is full. Remove unneeded drafts.');
  return data.map(entry => {
    const { id, draft, versions, withdrawn } = entry;
    valid(typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id) && !known.has(id) &&
      Array.isArray(versions) && (draft || versions.length) && Number.isInteger(withdrawn) && withdrawn >= 0 && withdrawn <= versions.length);
    known.add(id);
    return { id, withdrawn, draft: draft ? versionOf(draft) : null, versions: versions.map(versionOf) };
  });
}

function schedule(entry, now) {
  let active = 0;
  const pending = new Map();
  for (let i = entry.versions.length - 1; i >= entry.withdrawn; i--) {
    const v = entry.versions[i];
    if (v.start > day(v.zone, now)) {
      if (!pending.has(v.start)) pending.set(v.start, i + 1);
    } else if (!active || v.start > entry.versions[active - 1].start) active = i + 1;
  }
  return { active, pending: [...pending.values()].sort((a, b) =>
    entry.versions[a - 1].start.localeCompare(entry.versions[b - 1].start)) };
}

export function makePricing({ settings, save, kits, list, now = Date.now }) {
  const library = () => settings.current?.pricing ?? [];
  const view = () => {
    const installed = list().filter(a => a.port).map(a => a.id);
    const apps = kits.filter(k => installed.includes(k.id)).map(k => ({ name: k.name, roles: k.jobs
      .filter(j => j.as === 'phone').map(j => ({ id: k.id + '/' + j.id, name: j.name })) }));
    const { company, secret } = settings.current;
    const zone = company?.profile?.zone || Intl.DateTimeFormat().resolvedOptions().timeZone;
    const time = now(), today = day(zone, time);
    const profiles = library().map(entry => ({ ...entry, ...schedule(entry, time) }));
    const version = hashOf(JSON.stringify([secret, apps, profiles, zone, today]));
    return { profiles, apps, version, today, zone, currency: company?.profile?.currency ?? 'USD' };
  };
  const manage = body => {
    const snapshot = view();
    if (body.action === 'read') return snapshot;
    if (body.version !== snapshot.version) changed();
    const entries = [...library()], index = entries.findIndex(e => e.id === body.id);
    if (body.id !== undefined && index < 0) changed();
    const entry = index >= 0 ? { ...entries[index] } : { id: randomUUID(), versions: [], withdrawn: 0, draft: null };
    const { action } = body;
    if (action === 'withdraw' || action === 'discard') {
      if (index < 0 || body.confirmed !== true) changed();
      if (action === 'withdraw') entry.withdrawn = entry.versions.length;
      else entry.draft = null;
    } else {
      if (action !== 'draft' && action !== 'publish') changed();
      let version;
      try {
        version = versionOf({ profile: body.profile, roles: body.roles, start: body.start || snapshot.today, zone: snapshot.zone });
      } catch (e) { deny(e.message); }
      const roles = new Set(snapshot.apps.flatMap(app => app.roles.map(r => r.id)));
      if (version.roles.some(r => !roles.has(r))) changed();
      if (action === 'publish') {
        if (body.confirmed !== true || !version.roles.length) deny('Confirm which staff roles may use these prices.');
        if (version.start < snapshot.today) deny('Choose today or a later date.');
        entry.versions = [...entry.versions, version];
        entry.draft = null;
      } else entry.draft = version;
    }
    if (index < 0) entries.push(entry);
    else if (!entry.draft && !entry.versions.length) entries.splice(index, 1);
    else entries[index] = entry;
    const names = new Set();
    for (const item of entries) {
      const { active, pending } = schedule(item, now());
      const versions = [item.draft, ...[active, ...pending].map(n => item.versions[n - 1])].filter(Boolean);
      const unique = new Set(versions.map(v => v.profile.name.toLowerCase()));
      for (const name of unique) {
        valid(!names.has(name), 'Choose a different pricing profile name.');
        names.add(name);
      }
    }
    save({ pricing: pricingBook(entries) });
    return view();
  };
  const staff = (app, job, body) => {
    const visible = [], time = now();
    for (const entry of library()) {
      const { active: number } = schedule(entry, time), v = entry.versions[number - 1];
      if (!v?.roles.includes(app + '/' + job)) continue;
      if (!body) return true;
      const { name, currency, mode, categories } = v.profile;
      const summary = { id: entry.id, number, name, currency, mode, categories, ...(v.profile.services && { services: v.profile.services }), start: v.start };
      if (body.action === 'calculate' && body.id === entry.id && body.number === number) {
        try {
          return { ok: true, summary, result: calculatePrice(v.profile, body.items) };
        } catch (e) { return { ok: false, why: 'said', say: e.message }; }
      }
      visible.push(summary);
    }
    if (!body) return false;
    if (body.action === 'list' && visible.length) return { ok: true, profiles: visible };
    return { ok: false, why: 'said', say: 'These prices are no longer available. Reopen Prices to check your access.' };
  };
  return { manage, staff };
}
