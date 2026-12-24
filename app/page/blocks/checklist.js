/** Points to go through, each with a mark, a reading, a note and pictures. A mark is on the phone the moment it is tapped, and
 *  goes to the shop when it can; two people can work on one list at once. */
import { newTap } from '../fields.js';
import { strip, takePictures } from '../pictures.js';
import { button, h, icon, note, sure, working } from '../ui.js';

export const checklist = (ctx) => {
  const { app, say, layout, layoutId, screen, id } = ctx, name = screen.checklist, groups = layout.checklists[name] ?? [], marks = screen.marks ?? [];
  const keyOf = (point) => JSON.stringify([layoutId, id, name, point]), of = (point) => `${name}/${point}`;
  const mine = () => new Map(app.waiting.checks.filter((c) => c.layout === layoutId && c.thing === id).map((c) => [c.key, c]));
  const theirs = () => new Map((ctx.thing()?.marks ?? []).filter((m) => m.checklist === name).map((m) => [m.point, m]));

  /** Each change goes on top of the one before, sent or not. `seen` is the version of the point the person had in front of them: what a colleague
   *  marked while their finger was down (`over` is the point as it was drawn), they have not seen. What they did themselves, they have. */
  const set = async (group, { point, label }, change, { now = true, over } = {}) => {
    try {
      await app.store.update('checks', keyOf(point), (before) => {
        const there = theirs().get(point), kept = over === undefined || there?.mine ? there : over.kept, was = before?.args ?? { mark: kept?.mark ?? '', note: kept?.note ?? '', reading: kept?.reading ?? '', seen: kept?.revision }, { seen = was.seen, ...values } = change;
        return { key: keyOf(point), stamp: newTap(), at: before?.at ?? Date.now(), layout: layoutId, thing: id, runs: screen.runs, state: 'waiting', ...(before?.held ? { held: before.held } : {}), ...(before?.tried && change.seen === undefined ? { tried: before.tried } : {}),
          args: { id, checklist: name, point, label, group: group.group, mark: was.mark, note: was.note, reading: was.reading, ...values, ...(seen === undefined ? {} : { seen }) } };
      });
      await app.waitingChanged();
      if (now) app.sender.kick();
    } catch { note(say('phone_full'), 'danger'); }
  };
  const place = (point) => { const at = `${location.hash.split('?')[0]}?${new URLSearchParams({ point })}`; if (location.hash !== at) { history.replaceState(null, '', at); app.place(at); } };

  const rows = groups.flatMap((group) => group.points.map((one) => {
    const { point, label } = one;
    let idle = 0, opened = false, shown = {};
    const typed = (field, el) => { place(point); clearTimeout(idle); void set(group, one, { [field]: el.value }, { now: false }); idle = setTimeout(() => app.sender.kick(), 900); };
    const reading = h('input', { type: 'text', 'aria-label': `${label}: ${say('reading')}`, placeholder: say('reading'), oninput: () => typed('reading', reading), onblur: () => app.sender.kick() });
    const text = h('textarea', { rows: 2, 'aria-label': `${label}: ${say('note')}`, placeholder: say('note'), oninput: () => typed('note', text), onblur: () => app.sender.kick() });
    const buttons = marks.map((mark) => h('button', { type: 'button', class: `mark ${mark.tone ?? 'info'}`, onclick: () => { place(point); void set(group, one, { mark: shown.mark === mark.value ? '' : mark.value }, { over: shown }); } }, mark.name));
    const more = h('div', { class: 'point-more' }, h('div', { class: 'point-typed' }, reading, text)), pictures = h('div', {}), told = h('div', {}), status = h('span', { class: 'point-state' });
    const camera = layout.pictures && screen.pictures && h('button', { type: 'button', class: 'button icon-only', 'aria-label': `${label}: ${say('picture_take')}`, onclick: async () => { place(point); await takePictures(app, { title: label, about: () => ({ layout: layoutId, thing: id, of: of(point), caption: label }), count: async () => (await app.store.all('pictures')).filter((p) => p.thing === id && p.of === of(point)).length }); await app.waitingChanged(); } }, icon('camera'));
    // A point that is fine needs no words, and opening the fields under every tap would move the next point away from the thumb.
    const write = h('button', { type: 'button', class: 'button icon-only', 'aria-label': `${label}: ${say('write')}`, onclick: () => { place(point); opened = true; update(); reading.focus(); } }, icon('write'));
    const el = h('li', { class: 'point', data: { point } }, h('div', { class: 'point-top' }, h('strong', {}, label), status, write, camera), h('div', { class: 'marks', role: 'group', 'aria-label': label }, buttons), told, more, pictures);
    const state = () => { const waiting = mine().get(keyOf(point)); const kept = theirs().get(point); return waiting ? { ...waiting.args, waiting } : { mark: kept?.mark ?? '', note: kept?.note ?? '', reading: kept?.reading ?? '', by: kept?.by }; };
    let drawn = '';
    const update = () => {
      const now = state(); shown = { mark: now.mark, kept: theirs().get(point) }; const kept = (ctx.thing()?.pictures ?? []).filter((p) => p.of === of(point)), local = ctx.waiting().pictures.filter((p) => p.of === of(point));
      if (document.activeElement !== reading) reading.value = now.reading; if (document.activeElement !== text) text.value = now.note;
      const print = JSON.stringify([now, opened, kept, local.map((p) => [p.id, p.state])]); if (print === drawn) return; drawn = print;
      buttons.forEach((one, i) => one.setAttribute('aria-pressed', String(now.mark === marks[i].value)));
      const tone = marks.find((mark) => mark.value === now.mark)?.tone;
      el.dataset.tone = tone ?? ''; more.hidden = !(opened || now.note || now.reading || (tone && tone !== 'success')); write.hidden = !more.hidden;
      status.replaceChildren(...(now.waiting ? [icon(['first', 'refused'].includes(now.waiting.state) ? 'warn' : 'waiting')] : now.mark ? [icon('check')] : [])); status.title = now.by ?? '';
      const first = now.waiting?.state === 'first' ? now.waiting.other : null;
      told.replaceChildren(...(first ? [h('div', { class: 'conflict' }, h('p', {}, say('theirs', { who: first.who ?? '', mark: marks.find((m) => m.value === first.mark)?.name ?? '–' }), first.note && ` · ${first.note}`), h('div', { class: 'row' },
        button(say('keep_theirs'), async () => { await app.store.remove('checks', keyOf(point)); await ctx.reload(); await app.waitingChanged(); }), button(say('use_mine'), async () => { await set(group, one, { seen: first.revision }); }, { kind: 'main' })))]
        : now.waiting?.state === 'refused' ? [h('div', { class: 'conflict' }, h('p', {}, now.waiting.say ?? app.reason(now.waiting.why)), button(say('try_again'), () => void set(group, one, {})))] : []));
      pictures.replaceChildren(...[strip(ctx, kept, local)].filter(Boolean));
    };
    return { group, point, el, state, update };
  }));

  const count = h('p', { class: 'progress-count' }), bar = h('progress', { max: rows.length, value: 0 });
  const then = screen.then && button(screen.then.name, () => void working(then, async () => {
    const thing = ctx.thing(), open = rows.filter((row) => !row.state().mark).length;
    if (open > 0 && !(await sure(say, say('not_marked', { count: open }), screen.then.name))) return;
    // What was marked goes first: the next person must not start from half of it.
    if (ctx.waiting().checks.length + ctx.waiting().pictures.length > 0) { app.sender.kick(); note(say('send_first')); for (let i = 0; i < 60 && ctx.waiting().checks.length + ctx.waiting().pictures.length > 0; i += 1) await new Promise((done) => { setTimeout(done, 500); }); if (ctx.waiting().checks.length + ctx.waiting().pictures.length > 0) return; }
    const did = await ctx.tap({ recipe: screen.then.runs, args: { id, seen: ctx.thing()?.revision ?? thing.revision, tap: newTap(), stage: screen.then.stage }, what: screen.then.name });
    if (did.done) app.back(); else if (did.first) await ctx.reload();
  }), { kind: 'main large' });
  const end = h('div', { class: 'checklist-end' }, h('div', {}, count, bar), then);
  const el = h('div', { class: 'checklist' }, groups.map((group) => h('section', {}, h('h2', {}, group.group), h('ul', {}, rows.filter((row) => row.group === group).map((row) => row.el)))), end);

  // A note that is being typed is written down before the phone may close the page.
  const hidden = () => { if (document.hidden) app.sender.kick(); };
  document.addEventListener('visibilitychange', hidden);
  let placed = false;
  const update = () => {
    const thing = ctx.thing(); if (thing) app.title(thing.title);
    // Not before it is known what others marked, or that nobody can say now.
    el.inert = !thing && !ctx.problem();
    for (const row of rows) row.update();
    const done = rows.filter((row) => row.state().mark).length;
    count.textContent = say('marked', { count: done, all: rows.length }); bar.value = done;
    if (then) then.hidden = !thing || (screen.then.stages !== undefined && !screen.then.stages.includes(thing.counts_as) && !screen.then.stages.includes(thing.stage));
    if (!placed && (thing || ctx.problem())) { placed = true; const at = rows.find((row) => row.point === ctx.query.get('point')); if (at) requestAnimationFrame(() => at.el.scrollIntoView({ block: 'center' })); }
  };
  return { el, update, leave: () => document.removeEventListener('visibilitychange', hidden) };
};
