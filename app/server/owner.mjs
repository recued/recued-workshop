/** The setup's own line to Recued. It is paired as a device of the owner's, with a one-time code, and may do what the owner may. So it lives
 *  as long as the setup page is open and takes itself off the owner's devices at the end. The app that runs all day never has it. */
import { randomUUID } from 'node:crypto';
import { WebSocket, fetch } from 'undici';
import { Withheld, exactly, makeWay } from './listener.mjs';

/** `pack`: the name of the one in Recued that it is about, where the owner has to open it. */
export class OwnerError extends Error { constructor(why, say, pack, wants) { super(say ?? why); this.why = why; this.pack = pack; this.wants = wants; } }
/** Why, for the page to put into words, and what Recued itself said about it. */
export const whyOf = (error) => (error instanceof OwnerError ? { why: error.why, ...(error.message !== error.why ? { say: error.message } : {}), ...(error.pack ? { pack: error.pack } : {}), ...(error.wants ? { wants: error.wants } : {}) } : { why: 'app' });

/** Recued closes a line with this when its device was taken off the owner's list. */
const TAKEN_OFF = 4003;

/** `why` it did not work: `silent` nothing answers there · `stranger` a program of another account on this computer does · `unknown` this computer does not say whose does · `sent_on` that address only sends one on to another · `code_wrong` the code is wrong,
 *  used or too old · `new` this Recued has no owner yet, so its first device has to come first · `other` anything else, in Recued's own words.
 *  With a `device`, that one may be on the owner's list all the same: the code went out, and the rest did not come to its end. */
export const pairOwner = async ({ url, code, name = 'Workshop setup', seconds = 60, ...who }) => {
  const base = exactly(url).replace(/\/+$/, ''), instance_id = `workshop-setup-${randomUUID().slice(0, 8)}`; let sent = false;
  const way = makeWay({ ...who, opened: () => { sent = true; } }), failed = (why, say) => Object.assign(new OwnerError(why, say), sent ? { device: instance_id } : {});
  // The code is for the address the owner gave, and goes to no other that this one may name.
  const reply = await fetch(`${base}/auth/pair`, { dispatcher: way, method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/json', connection: 'close' }, signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({ code: code.trim(), instanceId: instance_id, displayName: name, clientKind: 'webclient' }) }).catch(({ cause }) => { throw cause instanceof Withheld && cause.why !== 'not_yet' ? failed(cause.why, String(cause.port)) : failed('silent'); });
  // Recued said no, or somebody only sent one on: then there is no device.
  if (reply.status >= 300 && reply.status < 500) sent = false;
  if (reply.status >= 300 && reply.status < 400) { const to = reply.headers.get('location') ?? '', on = URL.canParse(to, base) ? new URL(to, base).origin : base; throw on === new URL(base).origin ? failed('silent') : failed('sent_on', on); }
  const paired = { ok: reply.ok, ...(await reply.json().catch(() => ({}))) };
  if (!paired.ok || !paired.token_id || !paired.bearer) {
    const said = `${paired.error?.code ?? ''} ${paired.error?.message ?? ''}`.trim();
    throw failed(/recovery|enroll/i.test(said) ? 'new' : /code|expired/i.test(said) ? 'code_wrong' : 'other', said);
  }
  const bearer = `bearer.${Buffer.from(`${paired.token_id}.${paired.bearer}`).toString('base64url')}`;
  const socket = new WebSocket(`${base.replace(/^http/, 'ws')}/ws`, { protocols: ['recued.v1', bearer], dispatcher: way }), waiting = new Map(); let ended = null;
  await new Promise((done, fail) => {
    const late = setTimeout(() => { socket.close(); fail(failed('silent')); }, 20_000);
    socket.addEventListener('open', () => { clearTimeout(late); done(); }, { once: true });
    socket.addEventListener('close', ({ code: closed }) => { clearTimeout(late); fail(failed(closed === 4001 ? 'new' : 'silent')); }, { once: true });
    socket.addEventListener('error', () => {});
  });
  socket.addEventListener('message', ({ data }) => {
    let said; try { said = JSON.parse(String(data)); } catch { return; }
    const one = said.type === 'rpc_result' ? waiting.get(said.request_id) : undefined; if (one === undefined) return;
    waiting.delete(said.request_id); clearTimeout(one.late);
    if (said.error) one.fail(new OwnerError(said.error.code ?? 'other', said.error.message)); else one.done(said.result);
  });
  socket.addEventListener('close', ({ code: closed }) => { ended = closed; for (const one of waiting.values()) { clearTimeout(one.late); one.fail(new OwnerError('silent')); } waiting.clear(); });
  const call = (method, args = {}, wait = seconds) => new Promise((done, fail) => {
    if (socket.readyState !== WebSocket.OPEN) { fail(new OwnerError('silent')); return; }
    const request_id = randomUUID();
    waiting.set(request_id, { done, fail, late: setTimeout(() => { waiting.delete(request_id); fail(new OwnerError('silent', `${method}: no answer`)); }, wait * 1000) });
    socket.send(JSON.stringify({ type: 'rpc', request_id, method, args }));
  });
  return {
    id: instance_id, call, open: () => socket.readyState === WebSocket.OPEN,
    /** Off the owner's list of devices, and whether Recued said so: by an answer, or by closing the line over it before the answer. */
    leave: async () => { const gone = await call('pair.revoke', { instance_id }, 10).then(() => true, () => ended === TAKEN_OFF); socket.close(); return gone; },
  };
};
