/** A request is a pointer, never a copy of the campaign or a saved staff key.
 * After a restart the original reviewer must reopen the explorer before a
 * manager can see any details. Never persist a preview or resume a write. */
import { existsSync, readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { writePrivately } from './config.mjs';
import { makeSecrets } from './secrets.mjs';

const lifetime = 24 * 60 * 60_000;
const fail = message => ({ ok: false, message });
const unavailable = fail('Sharing changed. Check the saved sample before trying again.');

export function makeInbox({ file, identity, direct, now = Date.now }) {
  const issuers = new Map(), previews = new Map();
  let opened, state, generation = 0;
  function save(next) {
    if (file) writePrivately(file, makeSecrets(opened).seal(next));
    state = next;
    for (const id of previews.keys()) if (!state.requests.some(r => r.id === id)) previews.delete(id);
    for (const key of issuers.keys()) if (!state.requests.some(r => r.issuer === key)) issuers.delete(key);
  }
  function load() {
    const key = identity();
    if (!key) return;
    if (opened !== key) {
      const loaded = file && existsSync(file) && makeSecrets(key).unseal(readFileSync(file, 'utf8'));
      state = loaded || { requests: [], approvals: [] };
      opened = key;
      generation++;
      issuers.clear();
      previews.clear();
    }
    const requests = state.requests.filter(r => r.until > now());
    if (requests.length !== state.requests.length) save({ ...state, requests });
    return state;
  }
  const remove = item => save({ ...state, requests: state.requests.filter(r => r !== item) });
  const visible = (item, actor) => (!item.recipient || item.recipient === actor.contract) &&
    (!item.key || item.key === actor.person.id);
  const valid = (item, actor) => !!load()?.requests.includes(item) && visible(item, actor);
  const check = async (item, group = new Map()) => {
    const read = issuers.get(item.issuer);
    if (!read) return;
    const k = item.issuer + ':' + item.campaign;
    if (!group.has(k)) group.set(k, read(item.campaign));
    const review = await group.get(k);
    if (review?.ok && issuers.has(item.issuer)) return review.company(item);
  };
  const setClaim = (item, key) => {
    const updated = { ...item, key };
    save({ ...state, requests: state.requests.map(r => r === item ? updated : r) });
    previews.delete(item.id);
    return updated;
  };
  return {
    // Read just the local inbox. Do not wake issuers, claim, prune or
    // invalidate somebody's live preview while assembling a snapshot.
    summary(at = now()) {
      const key = identity();
      if (!key) return null;
      const book = opened === key ? state : file && existsSync(file)
        ? makeSecrets(key).unseal(readFileSync(file, 'utf8')) : { requests: [], approvals: [] };
      if (!book) return null;
      const open = book.requests.filter(r => r.until > at);
      return { open: open.length, reserved: open.filter(r => r.key).length,
        expiring: open.filter(r => r.until - at <= 2 * 60 * 60_000).length, approvals: book.approvals.length };
    },
    clear() {
      generation++;
      issuers.clear();
      previews.clear();
      if (load()?.requests.length) save({ ...state, requests: [] });
    },
    connect(issuer, read) {
      if (load()?.requests.some(r => r.issuer === issuer)) issuers.set(issuer, read);
    },
    direct,
    async send({ issuer, read, member, remote }, selection, personal) {
      const current = load(), epoch = generation;
      if (!current) return unavailable;
      const { campaign, revision, id: row } = selection;
      const target = personal && direct(member, remote);
      if (personal && !target) return unavailable;
      const review = await read(campaign);
      const recipient = target?.contract;
      if (!review?.ok || !review.company(selection) || !load() || epoch !== generation ||
          (personal && direct(member, remote)?.contract !== recipient)) return unavailable;
      const reporting = selection.reporting === true;
      const same = state.requests.find(r => r.issuer === issuer && r.campaign === campaign &&
        r.row === row && r.revision === revision && r.recipient === recipient && !!r.reporting === reporting);
      const at = now(), item = same ?? { issuer, campaign, revision, row, recipient, reporting,
        id: randomBytes(16).toString('hex'), at, until: at + lifetime };
      if (!same) {
        if (state.requests.length >= 100) return fail('The handoff inbox is full. Ask a manager to review it first.');
        save({ ...state, requests: [...state.requests, item] });
      }
      issuers.set(issuer, read);
      return { ok: true, until: item.until, ...(personal && { link: target.link + item.id }) };
    },
    async list(actor) {
      const result = [], group = new Map();
      for (const item of load()?.requests ?? []) {
        if (!valid(item, actor)) continue;
        const company = await check(item, group);
        if (valid(item, actor)) result.push({ id: item.id, at: item.at, until: item.until,
          personal: !!item.recipient, reserved: !!item.key, ...(company && { name: company.name, domain: company.domain }) });
      }
      return result;
    },
    async claim(id, actor) {
      let item = load()?.requests.find(r => r.id === id);
      if (!item || !visible(item, actor)) return;
      const company = await check(item);
      if (!company || !valid(item, actor)) return;
      if (!item.key) item = setClaim(item, actor.person.id);
      return { company, valid: () => valid(item, actor), finish: () => { if (valid(item, actor)) remove(item); },
        get preview() { return previews.get(id); }, set preview(value) { previews.set(id, value); } };
    },
    close(id, actor, release) {
      const item = load()?.requests.find(r => r.id === id);
      if (!item || !visible(item, actor)) return unavailable;
      if (release) setClaim(item, undefined);
      else remove(item);
      return { ok: true };
    },
    pending(key) { return load()?.approvals.find(a => a.key === key); },
    remember(key, request) {
      if (!load()) return;
      const approvals = state.approvals.filter(a => a.key !== key);
      if (request) approvals.push({ key, ...request });
      save({ ...state, approvals });
    },
  };
}
