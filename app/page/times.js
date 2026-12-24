/** A day and a time, chosen from what is free. The same for a customer on the page and for whoever writes a call down at the shop. */
import { button, h } from './ui.js';

/** The times of one day, each with whether there is a place then. What it is for can have full days and a last time of its own. */
export const placesOf = (day, service) => {
  const none = day.closed === true || (day.left !== null && day.left !== undefined && Number(day.left) <= 0) || (service?.full ?? []).includes(day.day), full = new Set(day.full ?? []);
  return (day.times ?? []).map((time) => ({ time, free: !none && !full.has(time) && !(service?.until && time > service.until) }));
};
/** So many days are shown at first, and more when a person asks, or when none of these has a place. */
const FIRST = 10;

/** `show` takes what the recipe answered, or null when it could not be read; `put` says what the time is for, and whether a full one may be chosen
 *  too. `value` is the choice as "2026-12-28 08:30", or nothing, also while there is no list to see it in. */
export const makeTimes = ({ say, fmt, id, onchange = () => {}, again }) => {
  let given, service, over = false, day = '', time = '', all = false, gone = false;
  const days = h('div', { role: 'radiogroup', 'aria-label': say('times_day') }), times = h('div', { class: 'slots', role: 'radiogroup', 'aria-label': say('times_time') }), word = h('p', { class: 'help', role: 'status' }), more = button(say('times_more'), () => { all = true; drawDays(); }, { kind: 'quiet' });
  const el = h('div', { class: 'times', id, tabindex: -1 }, h('div', { class: 'slots days' }, days, more), times, word);
  const usable = (place) => place.free || over, daysNow = () => given?.days ?? [], dayNow = () => daysNow().find((one) => one.day === day), value = () => (given && day !== '' && time !== '' ? `${day} ${time}` : '');
  const slot = (group, one, { chosen, off, label, onpick }, ...inside) => h('label', { class: 'slot' }, h('input', { type: 'radio', name: `${id}-${group}`, value: one, checked: chosen, disabled: off, 'aria-label': label, onchange: onpick }), h('span', { class: 'slot-face' }, inside));

  const drawTimes = () => {
    const one = dayNow(), places = one ? placesOf(one, service) : [];
    times.replaceChildren(...places.map((place) => slot('time', place.time, { chosen: place.time === time, off: !usable(place), label: `${fmt.clock(place.time)}${place.free ? '' : `, ${say('times_full')}`}`, onpick: () => { time = place.time; gone = false; tell(); onchange(); } }, fmt.clock(place.time), !place.free && over && h('small', {}, say('times_full')))));
    tell();
  };
  const drawDays = () => {
    const with_places = daysNow().map((one) => ({ one, places: placesOf(one, service) })).filter(({ places }) => places.length > 0), open = with_places.findIndex(({ places }) => places.some(usable)), chosen = with_places.findIndex(({ one }) => one.day === day), last = Math.max(FIRST, open + 1, chosen + 1);
    const shown = all ? with_places : with_places.slice(0, last); more.hidden = shown.length === with_places.length;
    days.replaceChildren(...shown.map(({ one, places }) => {
      const off = !places.some(usable), why = places.some((place) => place.free) ? '' : one.closed === true ? one.why || say('times_closed') : say('times_full');
      return slot('day', one.day, { chosen: one.day === day, off, label: `${fmt.date(one.day)}${why ? `, ${why}` : ''}`, onpick: () => { day = one.day; if (!places.some((place) => place.time === time && usable(place))) time = ''; gone = false; drawTimes(); onchange(); } }, h('span', {}, fmt.weekday(one.day)), h('strong', {}, fmt.date(one.day, true)), why && h('small', {}, why));
    }));
    drawTimes();
  };
  const tell = () => { word.textContent = given === undefined ? say('wait') : given === null ? say('times_unread') : gone ? say('times_gone') : !daysNow().some((one) => placesOf(one, service).some(usable)) ? say('times_none') : ''; };
  /** What was chosen goes when it is not to be had any more, and the person is told. */
  const draw = () => {
    if (given) { const one = dayNow(), still = one && placesOf(one, service).some((place) => (time === '' || place.time === time) && usable(place)); if (!still && value() !== '') gone = true; if (!still) { day = ''; time = ''; } }
    const retry = given === null && again ? button(say('try_again'), () => { given = undefined; draw(); again(); }) : null;
    for (const old of el.querySelectorAll('.retry')) old.remove(); if (retry) { retry.classList.add('retry'); el.append(retry); }
    drawDays();
  };
  draw();
  return {
    el, value,
    show: (next) => { given = next; draw(); },
    // The same service comes anew with each list. What was just said about the time stays, then.
    put: ({ service: next, over: also = false }) => { if (next === service && also === over) return; if (next?.id !== service?.id || also !== over) gone = false; service = next; over = also; draw(); },
    set: (wanted) => { [day = '', time = ''] = String(wanted ?? '').split(' '); gone = false; draw(); },
    /** The first one that can be chosen takes the focus, so a person who left it out is led there. */
    focus: () => { const first = (day === '' ? days : times).querySelector('input:not(:disabled)'); (first ?? el).focus(); },
  };
};
