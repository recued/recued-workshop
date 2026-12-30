/** A named staff contract reads one shared review. Recued owns the groups,
 * their revisions and all choices. Never retry a decision or store a review. */
import { isIP } from 'node:net';
import { OPENED, TAP } from './door.mjs';

const unavailable = { ok: false, why: 'off' };
const invalid = { ok: false, why: 'changed' };
const publicSources = new Set(['hn', 'dev', 'forum', 'github', 'podcasts', 'feed']);
const reasons = new Set(['keep', 'answered', 'audience', 'commercial', 'nothing', 'expertise']);
const text = v => typeof v === 'string' && v.trim() && !/[\p{Cc}\p{Bidi_Control}]/u.test(v);
const campaignId = v => text(v) && v !== 'list';
const revision = v => Number.isSafeInteger(v) && v > 0;

export function publicLink(value) {
  if (!text(value) || value.length > 500 || !/^https:\/\//i.test(value) || /[\s\\#]/u.test(value)) return;
  try {
    const url = new URL(value);
    const host = url.hostname.replace(/\.$/, '');
    if (url.username || url.password || !host.includes('.') || isIP(host) ||
        /(^|\.)(localhost|local|internal)$/.test(host) ||
        [...url.searchParams.keys()].some(k => /token|password|secret|signature|^key$|api[_-]?key|auth/i.test(k))) return;
    return url.href;
  } catch { return; }
}

// Do not offer any partial group. A link the browser should not open still
// has a visible title and excerpt, so the scope of Keep stays explicit.
function groupFinds(finds) {
  if (!Array.isArray(finds)) return;
  const rows = new Map();
  for (const f of finds) {
    if (!text(f?.id) || rows.has(f.id) || !text(f.title) || !publicSources.has(f.source) ||
        typeof f.excerpt !== 'string' || !Array.isArray(f.group) || !f.group.includes(f.id) ||
        new Set(f.group).size !== f.group.length) return;
    rows.set(f.id, f);
  }
  const groups = [], used = new Set();
  for (const f of rows.values()) {
    if (used.has(f.id)) continue;
    const members = new Set(f.group), group = [];
    for (const id of f.group) {
      const item = rows.get(id);
      if (!item || used.has(id) || item.group.length !== members.size || !item.group.every(key => members.has(key))) return;
      used.add(id);
      const { source, title, excerpt, published } = item;
      group.push({ id, source, title, excerpt, url: publicLink(item.url),
        ...(Number.isFinite(published) && Number.isFinite(new Date(published).getTime()) && { published }) });
    }
    groups.push(group);
  }
  return groups;
}

function project(value, { action, campaign }, mayDecide, scope) {
  const access = a => a === 'decide' && mayDecide ? 'decide' : 'read';
  const valid = row => text(row?.name) && ['read', 'decide'].includes(row.access);
  if (action === 'list') {
    const rows = value?.campaigns;
    if (!Array.isArray(rows) || !rows.every(r => valid(r) && scope.campaign(r.id)) ||
        new Set(rows.map(r => r.id)).size !== rows.length) return unavailable;
    return { ok: true, campaigns: rows.map(({ id, name, access: a }) => ({ id, name, access: access(a) })) };
  }
  if (!revision(value?.revision)) return invalid;
  if (action === 'decide') return value.accepted === true ?
    { ok: true, accepted: true, revision: value.revision } : invalid;
  if (value.campaign !== campaign || !valid(value)) return unavailable;
  const data = scope.project(value);
  if (!data) return invalid;
  return { ok: true, campaign, name: value.name, access: access(value.access), revision: value.revision, ...data };
}

const questions = {
  campaign: campaignId, id: text, reasons, tools: kit => kit?.shortlist,
  project(value) {
    const groups = groupFinds(value.finds);
    return groups && { groups };
  },
};

export function makeShortlist(door, scope = questions) {
  // Only the opaque status reference and request kind survive a pending call.
  // They stay with this person's key on this server, including across page reloads.
  const pending = new Map(), busy = new Set();
  return async (kit, job, person, input) => {
    const spec = scope.tools(kit);
    if (!spec || !job || job.as === 'wall') return unavailable;
    const granted = name => {
      const tool = person.tools.get(name.split('/')[1]);
      return tool?.name === name && job.also?.includes('recipe.' + name) ? tool : null;
    };
    const read = granted(spec.read), decide = granted(spec.decide);
    const key = person.id;
    if (!read) { pending.delete(key); return unavailable; }
    const held = pending.get(key);
    const { action, campaign, revision: seen, id, decision } = input ?? {};
    if (busy.has(key)) return { ok: false, why: 'busy' };
    if (held && action !== 'status') return { ok: false, asked: true };
    const write = action === 'decide';
    if (action === 'status') {
      if (!held) return { ok: false, why: 'gone' };
      if (held.action === 'decide' && !decide) { pending.delete(key); return unavailable; }
    } else if (action !== 'list') {
      if (!scope.campaign(campaign) || (!write && action !== 'review')) return invalid;
      if (write && (!decide || !revision(seen) || !scope.id(id) || !scope.reasons.has(decision))) return unavailable;
    }
    if (write || held) busy.add(key);
    try {
      const args = write ? { campaign, revision: seen, id, decision } : { campaign: action === 'list' ? 'list' : campaign };
      const tool = write ? decide : read;
      if (!held && !Object.keys(args).every(k => Object.hasOwn(tool.fields, k))) return unavailable;
      const reply = held ? await door.follow(person.key, held.ref) :
        await door.run(person.key, tool, args, write ? TAP : OPENED);
      if (reply.asked) {
        if (!held) {
          if (!reply.ref) return { ok: false, why: 'gone' };
          if (pending.size >= 500) pending.delete(pending.keys().next().value);
          pending.set(key, { action, ref: reply.ref });
        }
        return { ok: false, asked: true };
      }
      if (held && ['silent', 'busy'].includes(reply.why)) return { ok: false, asked: true };
      if (held) pending.delete(key);
      if (!reply.ok) return { ok: false, why: ['no', 'out', 'silent', 'busy', 'paused', 'gone', 'off'].includes(reply.why) ?
        reply.why : (held?.action ?? action) === 'decide' ? 'changed' : 'off' };
      // Never redisplay a previous read from a completed approval. Read it afresh.
      if (held && held.action !== 'decide') return { ok: true, refresh: true };
      return project(reply.answer, held ?? { action, campaign }, !!decide, scope);
    } finally { if (write || held) busy.delete(key); }
  };
}
