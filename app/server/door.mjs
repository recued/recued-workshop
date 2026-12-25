/** Recued's door, the one AI apps use: `tools/list` and `tools/call` over HTTP with a key. What a key may do is decided behind that
 *  door; nothing here can add to it. */
import { fetch } from 'undici';
import { Withheld, exactly, makeWay } from './listener.mjs';

/** The door lets one address make 20 calls at once and then 2 a second. Everything this app asks goes through one line, a
 *  person's tap first, so a busy shop waits a moment instead of being refused. After a tap comes a page someone opened, then a
 *  board that somebody's change is to show on, and last what the app reads by itself now and then. */
export const TAP = 0, OPENED = 1, CHANGED = 2, OWN = 3;
export const makeLine = ({ burst = 18, per_second = 1.9, at_once = 8, kept_for_taps = 4 } = {}) => {
  const waiting = [[], [], [], []];
  let left = burst, last = performance.now(), running = 0, timer = null;
  const refill = () => { const now = performance.now(); left = Math.min(burst, left + (now - last) / 1000 * per_second); last = now; };
  const needs = (rank) => (rank === OWN ? kept_for_taps : 1);
  const pump = () => {
    refill();
    for (;;) {
      const rank = waiting.findIndex((calls) => calls.length > 0);
      if (rank === -1 || running >= at_once) return;
      if (left < needs(rank)) {
        // Set anew each time: whoever is first now may need fewer calls than the one it was set for.
        clearTimeout(timer); timer = setTimeout(pump, Math.ceil((needs(rank) - left) / per_second * 1000) + 5);
        return;
      }
      left -= 1; running += 1;
      void waiting[rank].shift()().finally(() => { running -= 1; pump(); });
    }
  };
  return {
    run: (task, rank = OPENED) => new Promise((done, fail) => { waiting[rank].push(() => task().then(done, fail)); pump(); }),
    /** The door said "not yet": nobody goes before that moment. */
    hold: (ms) => { refill(); left = Math.min(left, 1 - ms / 1000 * per_second); },
    waiting: () => waiting.reduce((n, calls) => n + calls.length, 0),
    /** Whether a call of the app's own would go at once. */
    room: () => { refill(); return running < at_once && left >= needs(OWN); },
  };
};

const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
/** Someone else changed the same row in that very instant: once more, and now the recipe sees who was first. Several can want the last places
 *  of one day at the same moment, and each time one of them gets through, so it is tried a few times, each a little later. */
export const untilSettled = async (once, tries = 5) => {
  for (let n = 1; ; n += 1) { const outcome = await once(); if (outcome.why !== 'moved' || n >= tries) return outcome; if (n > 1) await wait(Math.random() * 100 * n); }
};
const short = (tool) => tool.slice(tool.indexOf('/') + 1);
/** A recipe's answer is the first part of its output that holds anything. */
const answerOf = (run) => (run.output?.render ?? []).map((part) => part.data).find((data) => data !== null && data !== undefined) ?? null;

/** A key whose contract the owner ended, or that ran out. A call says so. The list does not: it is empty, as it is for a key with nothing on. */
const ENDED = /contract bound to this token is no longer live/i;
/** Who asks for the list. To an AI app Recued names each recipe in the few signs every AI service takes, `recued-workshop_shop-layouts`, and
 *  shortens a long one. Only to a program that says it is one of Recued's own does it give the full name, `recued-workshop/shop-layouts`, by
 *  which this app knows its recipes. Up to 26.12.14 everybody got that one. */
export const WHO = { _meta: { 'io.modelcontextprotocol/clientInfo': { name: 'recued-workshop', version: '1' } } };
/** A recipe that nobody has. Calling it does nothing, and tells whether the key still counts. */
const NOTHING = { name: 'none/none', arguments: {} };

/** The connection by which Recued comes to this app, for a file that goes out with an email. The setup makes it. */
export const APP = 'shop-app';
/** What another service came back with when a recipe asked it for something, such as the one the shop keeps its books in, or null when it was no such
 *  call. Its own reason is `said`, without the name of a connection before it. Otherwise it is one of these: `account` it did not let the shop in, or
 *  nobody connected it · `unsure` it was told, and no answer came, so it may be done · `busy` · `there` it did not do it, and gave no reason ·
 *  `unreached` Recued did not get through to this app. */
export const ofService = ({ code, message = '' } = {}) => {
  if (message.startsWith(`connection.api call to '${APP}' `) || message.includes(`needs a connection for '${APP}'`)) return { why: 'unreached' };
  // Each sign-in is renewed about every hour, before a call goes out. That it was refused is not the same as that nobody was reached.
  if (code === 'TOKEN_REFRESH_FAILED') return { why: / returned 4(?!29)\d\d| refused: /.test(message) ? 'account' : 'there' };
  if (code === 'OAUTH_EXPIRED' || /needs a connection for '/.test(message)) return { why: 'account' };
  if (code === 'ACTION_DELIVERY_UNCERTAIN') return { why: 'unsure' };
  if (code === 'API_RATE_LIMITED') return { why: 'busy' };
  const reason = /^\S+ returned \d{3}[^:]*: (.+)$/s.exec(message)?.[1]; if (reason !== undefined) return { why: 'said', say: reason };
  return /^\S+ (?:returned|server error:) \d{3}|^connection\.api call to /.test(message) ? { why: 'there' } : null;
};

/** What one call came to. `ok` with an `answer`; `asked` with a `ref`, when the owner has to say yes first; or `why` it did
 *  not happen: `out` the key is off · `off` this recipe is not turned on for it · `paused` · `silent` no answer from Recued ·
 *  `busy` · `moved` someone changed the same row in that instant · `gone` Recued no longer knows this `ref` · `said` the
 *  recipe's own reason, in `say` · `ai` its AI gave nothing that can be used · `no` the owner said no · and those of `ofService`. */
export const outcomeOf = ({ status, body }) => {
  if (status === 401) return { ok: false, why: 'out' };
  if (status === 429) return { ok: false, why: 'busy' };
  if (status !== 200 || body === null) return { ok: false, why: 'silent' };
  if (body.error !== undefined) return { ok: false, why: 'said', say: String(body.error.message ?? 'Recued refused this.') };
  const text = body.result?.content?.[0]?.text ?? '';
  if (text.includes('(server_paused)')) return { ok: false, why: 'paused' };
  if (body.result?.isError === true && /^Async action not found/i.test(text)) return { ok: false, why: 'gone' };
  if (body.result?.isError === true && !text.startsWith('{')) return ENDED.test(text) ? { ok: false, why: 'out' } : /not available for this contract|unknown tool/i.test(text) ? { ok: false, why: 'off' } : { ok: false, ...(ofService({ message: text }) ?? { why: 'said', say: text }) };
  let run = body.result?.structuredContent;
  if (run === undefined) try { run = JSON.parse(text); } catch { return { ok: false, why: 'said', say: text }; }
  // The first answer says `awaiting_approval`. Asked about later, Recued says only that it is not over yet.
  if (run.awaiting_approval === true || run.terminal === false) return { ok: false, asked: true, ref: run.action_ref };
  if (run.status === 'denied') return { ok: false, why: 'no' };
  const did = run.result ?? run;
  if (did.success === true) return { ok: true, answer: answerOf(did) };
  const error = did.errors?.[0];
  if (/revision|conflict/i.test(`${error?.code ?? ''} ${error?.details?.code ?? ''} ${error?.details?.reason ?? ''}`)) return { ok: false, why: 'moved' };
  // The recipe is on, and a switch one of its steps needs is not, such as "Your mail" for an email. The owner reads which in Logs.
  if (error?.code === 'RECIPE_POLICY_DENIED') return { ok: false, why: 'off' };
  // The pack itself may only read in Recued, whatever this key has. Only the owner can change that.
  if (/\(operation_not_granted\)$/.test(error?.message ?? '')) return { ok: false, why: 'level' };
  // No model, none that answers, or an answer nobody can use: Recued says which in the owner's Logs, in words for them.
  if (String(error?.code).startsWith('AI_')) return { ok: false, why: 'ai' };
  // It is over, and what came of it was not kept. The same call may be made again: nothing is done twice.
  if (error === undefined && run.terminal === true) return { ok: false, why: 'gone' };
  return { ok: false, ...(ofService(error) ?? { why: 'said', say: error?.message ?? 'Recued did not do this.' }) };
};

/** What stands in Recued's place, for the app's window. */
const WAITS = {
  stranger: (port) => `At port ${port}, where Recued should be, a program of another account on this computer answers. The app tells it nothing. Close that program, then start Recued.`,
  unknown: (port) => `This computer does not say whose program answers at port ${port}, where Recued should be. So the app tells it nothing. Write Recued's https address in the app's settings, as “recued”.`,
};

export const makeDoor = ({ url, line = makeLine(), patience = 4, log = () => {}, way = makeWay() }) => {
  const address = `${exactly(url).replace(/\/+$/, '')}/mcp`;
  let id = 0, told;
  /** Said once, and again only after something else came of a call. */
  const tell = ({ why, port } = {}) => { if (why !== told) WAITS[why] && log(WAITS[why](port)); told = why; };
  const once = async (key, method, params, seconds) => {
    try {
      // A connection of its own for each call: a Recued that stood still for some seconds ends one that is kept, with the call
      // on it unread, and a person would be told to try again.
      // A key goes to Recued's own address and to no other that this one may name, and there to no program but Recued.
      const reply = await fetch(address, { dispatcher: way, method: 'POST', redirect: 'error', signal: AbortSignal.timeout(seconds * 1000),
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream', connection: 'close' },
        body: JSON.stringify({ jsonrpc: '2.0', id: (id += 1), method, params }) });
      tell(); const text = await reply.text();
      const data = text.startsWith('{') ? text : text.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5)).at(-1);
      let body = null; try { body = JSON.parse(data); } catch { /* not an answer */ }
      return { status: reply.status, body, later: Number(body?.retry_after_ms) || Number(reply.headers.get('retry-after')) * 1000 || 0 };
    } catch (error) { tell(error.cause instanceof Withheld ? error.cause : undefined); return { status: 0, body: null, later: 0 }; }
  };
  /** Refused at the door, before anything ran, a call may simply be made again. One that got no answer is not repeated here:
   *  it may have been done. */
  const ask = async (key, method, params, rank, seconds) => {
    for (let tries = 1; ; tries += 1) {
      const reply = await line.run(() => once(key, method, params, seconds), rank);
      if ((reply.status !== 429 && reply.status !== 503) || tries >= patience) return reply;
      line.hold(reply.later || 1000);
      await wait(reply.later || 1000);
    }
  };
  return {
    line,
    room: line.room,
    /** The recipes a key may run now, by their short name. The shop's own copy of a recipe goes before the pack's. */
    tools: async (key, rank = OWN) => {
      const reply = await ask(key, 'tools/list', WHO, rank, 20);
      if (reply.status === 401) return { ok: false, why: 'out' };
      if (reply.status !== 200 || !Array.isArray(reply.body?.result?.tools)) return { ok: false, why: reply.status === 429 ? 'busy' : 'silent' };
      const tools = new Map();
      for (const tool of reply.body.result.tools.filter((t) => t.name.includes('/'))) {
        if (tools.has(short(tool.name)) && !tool.name.startsWith('kitchen/')) continue;
        tools.set(short(tool.name), { name: tool.name, title: tool.annotations?.title ?? short(tool.name), fields: tool.inputSchema?.properties ?? {}, required: tool.inputSchema?.required ?? [] });
      }
      if (tools.size === 0 && outcomeOf(await ask(key, 'tools/call', NOTHING, rank, 20)).why === 'out') return { ok: false, why: 'out' };
      return { ok: true, tools };
    },
    /** Runs a recipe with exactly the fields it declares: the door refuses a call that names any other. */
    run: async (key, tool, args, rank = TAP, seconds = 45) => {
      const known = Object.fromEntries(Object.entries(args).filter(([name, value]) => Object.hasOwn(tool.fields, name) && value !== undefined && value !== null));
      return outcomeOf(await ask(key, 'tools/call', { name: tool.name, arguments: known }, rank, seconds));
    },
    /** How a call that waits for the owner stands now. */
    follow: async (key, ref) => outcomeOf(await ask(key, 'tools/call', { name: 'recued_actionStatus', arguments: { action_ref: ref } }, OPENED, 20)),
  };
};
