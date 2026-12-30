/** Each milestone needs its own dated evidence. Correcting or withdrawing
 * an event appends a new version, leaving the earlier statement available. */
export const stages = { discovery: 'Discovery', conversation: 'Conversation', trial: 'Trial', conversion: 'Conversion' };
export const maxEvents = 100;
export const dayOf = ms => new Date(ms).toISOString().slice(0, 10);
export const latest = (track, stage) => track.events.findLast(e => e.stage === stage);
export const recorded = (track, stage) => {
  const event = latest(track, stage);
  return event && !event.withdrawn ? event : undefined;
};
export const currentStage = track => Object.keys(stages).reverse().find(stage => recorded(track, stage));
export function discovery(company, by, now) {
  const { name, domain, at, url, fit } = company;
  return { name, domain, fit, events: [{ stage: 'discovery', day: dayOf(at), fact: name + ' · ' + domain + ' · saved sample',
    source: url || '', by, at: now }] };
}

const clean = (s, max) => typeof s === 'string' && s.length <= max && !/[\p{Bidi_Control}]/u.test(s) ? s.trim() : '';
const validDay = day => typeof day === 'string' && /^\d{4}-\d\d-\d\d$/.test(day) &&
  Number.isFinite(Date.parse(day)) && dayOf(Date.parse(day)) === day;

// Activities can also be restored or imported. Never let one broken history
// hide the remaining register or overwrite an unknown event.
export function validTrack(track) {
  return typeof track?.name === 'string' && typeof track.domain === 'string' &&
    ['match', 'unknown', 'mismatch'].includes(track.fit) && Array.isArray(track.events) &&
    track.events.length <= maxEvents && track.events[0]?.stage === 'discovery' &&
    track.events.every(e => e && typeof e.stage === 'string' && Object.hasOwn(stages, e.stage) &&
      Number.isSafeInteger(e.at) && e.at > 0 && Number.isFinite(new Date(e.at).valueOf()) &&
      typeof e.by === 'string' && (e.reason === undefined || typeof e.reason === 'string') &&
      (e.withdrawn === true ? e.stage !== 'discovery' && !!e.reason :
        !e.withdrawn && validDay(e.day) && typeof e.fact === 'string' && typeof e.source === 'string'));
}

export function recordEvent(track, input, by, now) {
  const { stage, day, withdraw } = input;
  if (typeof stage !== 'string' || !Object.hasOwn(stages, stage) || track.events.length >= maxEvents ||
      (withdraw !== undefined && typeof withdraw !== 'boolean')) return;
  const prior = recorded(track, stage);
  if (withdraw && (!prior || stage === 'discovery')) return;
  const reason = clean(input.reason, 400);
  if (prior && !reason) return;
  const change = { stage, at: now, by, ...(prior && { reason }) };
  if (withdraw) change.withdrawn = true;
  else {
    const fact = clean(input.fact, 800);
    if (!fact || !validDay(day) || day > dayOf(now)) return;
    const source = clean(input.source, 500);
    if (input.source && !source) return;
    Object.assign(change, { day, fact, source });
  }
  return { ...track, events: [...track.events, change] };
}
