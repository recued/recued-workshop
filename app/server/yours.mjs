/** What a shop makes its own once the app runs: what it fills in, its name, colour and logo, its words, stages and lists, and the
 *  addresses people reach it at. All of it goes the way it would in Recued: its recipes, run as the owner. */
import { randomBytes } from 'node:crypto';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import QRCode from 'qrcode';
import { letRun, runAsOwner, savedList, savedNow } from './install.mjs';
import { appNeeds, layoutProblems, mergeLayout, parsed, recipesOf } from './layout.mjs';
import { OwnerError, whyOf } from './owner.mjs';
import { appearanceOf } from './setup-progress.mjs';
import { accentChoice } from '../page/look.js';
import { makeSecrets } from './secrets.mjs';
import { businessApi } from './business.mjs';

const LOGOS = { 'image/svg+xml': 'svg', 'image/png': 'png', 'image/jpeg': 'jpg' };
const NAMES = Object.values(LOGOS).map((type) => `logo.${type}`);
export const logoIn = (folder) => NAMES.map((name) => join(folder, name)).find((path) => existsSync(path));
/** What an AI sends back often has a fence around it, and a word before it. */
const jsonIn = (text) => { const found = /```(?:json)?\s*([\s\S]*?)```/.exec(text)?.[1] ?? text, from = found.indexOf('{'), to = found.lastIndexOf('}'); return from === -1 || to < from ? undefined : parsed(found.slice(from, to + 1)) ?? undefined; };

/** A recipe of ours has a yes or no, or a choice, that can also stay as it was, and takes the names of the fields somebody emptied: to it, one left empty is one
 *  nobody spoke of. The page has a box to tick, and shows what is saved, so there every field says what it should be. */
const isYesNo = ({ options }) => options?.includes('yes') === true && options.includes('no'), EMPTIED = 'clear';
/** What a run says it did, by name, from the card it ends with. */
const factsOf = (run) => Object.fromEntries((run.output?.render ?? []).flatMap(({ data }) => data?.fields ?? []).map(({ label, value }) => [label, value]));

/** The times to choose from for what runs by itself each day. */
const HOURS = ['06:00', '06:30', '07:00', '07:30', '08:00', '08:30', '09:00', '09:30', '10:00'];
/** The time of day a schedule in Recued has, where it has one: the owner can give it any there. */
const timeOf = (cron) => { const [minute, hour] = cron.split(' '); return /^\d+$/.test(minute) && /^\d+$/.test(hour) ? `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}` : undefined; };

export const makeYours = ({ settings, kitNow, shop, format, folder, save, tailscale, get = fetch }) => {
  const layoutNow = () => shop()?.layouts().get(kitNow().layout)?.layout ?? kitNow().pack.layout;
  const rowOf = (line) => savedNow(line, kitNow(), { pack: 'shop-app', entity: 'layout', id: kitNow().layout });
  const change = (line, action, more = {}) => runAsOwner(line, kitNow(), 'change-shop-layout', { layout: kitNow().layout, action, ...more });
  const askAt = (i) => { const ask = kitNow().asks[Number(i)]; if (ask === undefined) throw new OwnerError('other'); return ask; };
  const recipeOf = async (line, { recipe: recipe_id }) => { const { recipe } = await line.call('recipe.get', { recipe_id }); if (recipe === null) throw new OwnerError('pack'); return recipe.recipe; };
  const fieldsOf = ({ fields, list }, variables) => (fields ?? Object.keys(variables)).filter((name) => name !== EMPTIED && name !== list?.as);
  /** What a field can be, by its name, where another service knows that, such as the accounts of the shop's books. `null` is not an empty list: there, the shop has
   *  nothing to say. When it cannot be read now, the form is there all the same, and says why. */
  const choicesOf = async (line, { known, connection }) => {
    if (known === undefined) return {};
    try {
      const [{ data }] = (await runAsOwner(line, kitNow(), known.recipe, {}, connection)).output.render;
      return { choices: Object.fromEntries(Object.entries(known.of).map(([name, from]) => [name, data[from] === null ? null : (data[from] ?? []).map((one) => (typeof one === 'string' ? { value: one } : one))])) };
    } catch (error) { if (!(error instanceof OwnerError) || error.why === 'silent') throw error; return { unread: whyOf(error) }; }
  };
  /** The schedules the owner's Recued has for a recipe that runs by itself each day, and the one to show and to change. Recued skips one that is on
   *  while the recipe itself is paused there, so both are looked at. */
  const dailyOf = async (line, { recipe: recipe_id }) => {
    const all = (await line.call('schedules.list', { recipe_id })).schedules.filter((one) => one.publisher_id === kitNow().publisher && one.mode !== 'one_shot'), one = all.find((each) => each.enabled) ?? all[0];
    return { all, one, paused: one?.enabled === true && await pausedIn(line, recipe_id, one) };
  };
  /** Recued's own app shows a notification when it is open, or the next time it is opened. An owner who has nothing else there would wait for their phone
   *  to say it. A Recued that does not say goes without the warning. */
  const arrives = async (line) => ((await line.call('notifications.describe').catch(() => undefined))?.reaches_phone === false
    ? 'As your Recued is now, you see it when you open the Recued app. To get it on your phone, turn on a channel there, such as Telegram: Settings → Notifications.' : 'It comes wherever you get notifications from Recued.');
  const pausedIn = async (line, recipe_id, { dish_id }) => (await line.call('dishes.list', { recipe_id })).dishes.some((each) => each.dish_id === dish_id && !each.enabled);
  const setDaily = async (line, ask, { on, at }) => {
    if (typeof on !== 'boolean' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(at)) throw new OwnerError('other');
    const { all, one } = await dailyOf(line, ask), [hour, minute] = at.split(':').map(Number);
    if (!on) { for (const { schedule_id } of all.filter((each) => each.enabled)) await line.call('schedules.update', { schedule_id, enabled: false }); return; }
    // A computer that was off at that time still says it once it is on, also when it was off for days.
    const { schedule } = one === undefined ? await line.call('schedules.create', { recipe_id: ask.recipe, publisher_id: kitNow().publisher, mode: 'recurring', cron_expression: `${minute} ${hour} * * *`, enabled: true, missed_policy: 'catch_up' })
      // Another time stays on the days it has in Recued.
      : await line.call('schedules.update', { schedule_id: one.schedule_id, enabled: true, ...(timeOf(one.cron_expression) === at ? {} : { cron_expression: [minute, hour, ...one.cron_expression.split(' ').slice(2)].join(' ') }) });
    if (await pausedIn(line, ask.recipe, schedule)) await line.call('dishes.update', { dish_id: schedule.dish_id, enabled: true });
  };
  /** By the same rules as the draft page, so what passes here is not refused there. */
  const problemsIn = (changes) => { const { layout } = kitNow().pack; return layoutProblems(changes, { pack: layout, strict: true, recipes: new Set([...(shop()?.recipesKnown() ?? []), ...recipesOf(mergeLayout(layout, {}))]) }); };

  /** What the app's own two keys cannot run yet and the layout of now needs. A layout may be an AI's work, so it never turns anything on
   *  by itself: the owner sees what it is, and says so. */
  const lacking = async (line) => {
    const { board, page } = appNeeds([layoutNow()]), { screens, customers } = settings.current.contracts ?? {}, found = [];
    for (const [who, contract_id, recipes] of [['screens', screens, board], ['customers', customers, page]]) {
      if (contract_id === undefined || recipes.length === 0) continue;
      const { grants } = await line.call('contract.grant.read', { contract_id }), on = new Set(grants.filter((one) => one.granted).map((one) => one.entry_key.split('/').at(-1)));
      for (const id of recipes.filter((recipe) => !on.has(recipe))) {
        const { recipe } = await line.call('recipe.get', { recipe_id: id });
        if (recipe !== null) found.push({ who, contract_id, id, publisher: recipe.publisher_id ?? kitNow().publisher, name: recipe.recipe.metadata?.name ?? id });
      }
    }
    return found;
  };
  const shown = (found) => found.map(({ who, name }) => ({ who, name }));

  /** Whether an address leads to the door it should. Each door proves itself with the app's secret, so nothing else can pass for it. */
  const reaches = async (origin, door, ms = 8000) => {
    const n = randomBytes(12).toString('hex');
    try { const said = await (await get(`${origin}/here?n=${n}`, { redirect: 'manual', signal: AbortSignal.timeout(ms) })).json(); return said.here === makeSecrets(settings.current.secret).here(door, n) ? 'yes' : 'other'; } catch { return 'no'; }
  };
  /** This computer's Tailscale, and the door it is asked about: never another one. */
  const funnel = () => { if (tailscale === null) throw new OwnerError('no_tailscale'); const { port } = settings.current.customer_listen; return { port, look: () => tailscale.look(port), on: () => tailscale.on(port), off: () => tailscale.off(port) }; };
  const addressOf = (typed, door) => { try { const { protocol, origin, pathname } = new URL(typed); return protocol === 'https:' ? origin + (door === 'customer' ? pathname.replace(/\/+$/, '') : '') : null; } catch { return null; } };

  const api = {
    ...businessApi({ kitNow, rowOf, change, shop, problemsIn }),
    /** A form for one of the recipes the shop fills in: its fields as the recipe has them, with what is saved now. Where it is for several of a
     *  kind, first which there are, and then the form of one of them, or an empty one. */
    'GET /api/setup/ask': async ({ owner, url }) => {
      const ask = askAt(url.searchParams.get('i')), { list } = ask, id = url.searchParams.get('id'), line = await owner(), { variables, metadata } = await recipeOf(line, ask), about = { name: ask.name ?? metadata.name, why: ask.why };
      if (ask.daily) {
        const { one, paused } = await dailyOf(line, ask), at = (one && timeOf(one.cron_expression)) ?? ask.daily;
        return { ...about, fields: [{ name: 'on', label: metadata.name, type: 'boolean', help: await arrives(line), value: one?.enabled === true && !paused }, { name: 'at', label: 'At', type: 'string', options: [...new Set([...HOURS, at])].sort(), value: at }] };
      }
      if (list && id === null) return { ...about, rows: (await savedList(line, kitNow(), list)).map((record) => ({ id: record.id, ...list.row(record) })), add: list.add, none: list.none, undo: list.undo?.name };
      const from = list ? id !== '' && { ...list, id } : ask.saved, saved = from ? await savedNow(line, kitNow(), from) : null; if (list && id !== '' && saved === null) throw new OwnerError('other');
      const { choices, unread } = await choicesOf(line, ask);
      // What was saved before is shown all the same, or nobody could empty it.
      return { ...about, unread, fields: fieldsOf(ask, variables).filter((name) => choices?.[name] !== null || (saved?.[name] ?? '') !== '').map((name) => {
        const one = variables[name], { label, help } = one, yes = isYesNo(one), usual = ask.usual?.[name] ?? (yes ? false : one.default);
        // Of a few to choose from, the recipe's own default is “as it was” wherever something else is usual.
        return { name, label, help, type: yes ? 'boolean' : one.type, options: yes ? undefined : one.options?.filter((option) => option === usual || option !== one.default), choices: choices?.[name] ?? undefined, value: saved?.[name] ?? usual ?? '' };
      }) };
    },
    'POST /api/setup/ask': async ({ owner, body: { i, id = '', undo, values = {} } }) => {
      const ask = askAt(i), { list } = ask, line = await owner(), { variables } = await recipeOf(line, ask), given = {}, emptied = [];
      if (ask.daily) { await setDaily(line, ask, values); return {}; }
      if (undo === true) {
        const record = list?.undo ? await savedNow(line, kitNow(), { ...list, id }) : null; if (record === null) throw new OwnerError('other');
        await runAsOwner(line, kitNow(), ask.recipe, list.undo.values(record)); shop()?.refresh(); return {};
      }
      for (const name of fieldsOf(ask, variables).filter((one) => Object.hasOwn(values, one))) {
        const one = variables[name], value = typeof values[name] === 'string' ? values[name].trim() : values[name];
        // The page has read what was typed, in the shop's own language. A text in the place of a number would be a guess here.
        if (one.type === 'number' && value !== '' && !Number.isFinite(value)) throw new OwnerError('number', one.label);
        if (value === '' && Object.hasOwn(variables, EMPTIED)) emptied.push(name); else given[name] = isYesNo(one) ? (value === true ? 'yes' : 'no') : value;
      }
      const run = await runAsOwner(line, kitNow(), ask.recipe, { ...given, ...(emptied.length > 0 ? { [EMPTIED]: emptied } : {}), ...(list?.as && id !== '' ? { [list.as]: id } : {}), ...ask.fill?.(given) }, ask.connection); shop()?.refresh();
      return { says: ask.says?.(factsOf(run)) };
    },

    /** The shop's name and colour, on top of whatever else it changed. A draft that waits is somebody's work, so it is left alone. */
    'POST /api/setup/keep-look': () => {
      if (settings.current.pendingLook) save({ pendingLook: null });
      return {};
    },
    'POST /api/setup/look': async ({ owner, body }) => {
      const { name, accent, ...style } = body.appearance ? appearanceOf(body.appearance) : { name: body.name, accent: body.accent };
      const line = await owner(), row = await rowOf(line); if (row?.draft) throw new OwnerError('draft_waits');
      const current = parsed(row?.changes);
      if (current === undefined) throw new OwnerError('layout', 'Review the saved layout in Recued before changing the appearance.');
      const own = current ?? {}, base = mergeLayout(kitNow().pack.layout, own).look;
      const next = { ...own, name: String(name ?? '').trim() || own.name || kitNow().pack.layout.name,
        look: { ...own.look, ...style, ...accentChoice(base, accent), logo: logoIn(folder) !== undefined } };
      const wrong = problemsIn(next); if (wrong.length > 0) throw new OwnerError('layout', wrong.join(' '));
      await change(line, 'Save a draft', { changes: JSON.stringify(next), note: 'Name and colour, in the app’s setup' }); await change(line, 'Publish the draft'); await shop()?.readLayouts();
      if (settings.current.pendingLook) save({ pendingLook: null });
      return {};
    },
    /** The logo is a file beside the settings, so an update of the app leaves it alone. */
    'POST /api/setup/logo': async ({ body: { data } }) => {
      const [, type, base64] = /^data:([\w/+.-]+);base64,([A-Za-z0-9+/=]+)$/.exec(data ?? '') ?? [];
      if (data !== null && (!Object.hasOwn(LOGOS, type ?? '') || base64.length > 550_000)) throw new OwnerError('logo');
      for (const name of NAMES) rmSync(join(folder, name), { force: true });
      if (data !== null) writeFileSync(join(folder, `logo.${LOGOS[type]}`), Buffer.from(base64, 'base64'), { mode: 0o600 });
      return {};
    },

    /** Everything else about how it looks and speaks is one JSON object, which any AI can write: what to give it, and what waits. */
    'GET /api/setup/layout': async ({ owner }) => {
      const line = await owner(), row = await rowOf(line), kit = kitNow();
      return { layout: kit.layout, draft: Boolean(row?.draft), changed: Boolean(row?.changes), lacking: shown(await lacking(line)),
        text: `${format.trim()}\n\n## This shop\n\nThe layout its pack brings. The changes name what they change by the ids in it:\n\n\`\`\`json\n${JSON.stringify(kit.pack.layout, null, 1)}\n\`\`\`\n\nThe changes the shop has now:\n\n\`\`\`json\n${row?.draft || row?.changes || '{}'}\n\`\`\`\n\nAnswer with the whole new set of changes as one JSON object, and nothing else.\n\n## What I want\n\n` };
    },
    'POST /api/setup/layout': async ({ owner, body: { changes, note } }) => {
      const own = jsonIn(String(changes ?? '')); if (own === undefined) throw new OwnerError('not_json');
      const wrong = problemsIn(own); if (wrong.length > 0) return { problems: wrong };
      await change(await owner(), 'Save a draft', { changes: JSON.stringify(own), note: String(note ?? '').trim().slice(0, 300) }); await shop()?.readLayouts();
      return { problems: [] };
    },
    'POST /api/setup/layout/do': async ({ owner, body: { does } }) => {
      const action = { publish: 'Publish the draft', drop: 'Throw the draft away', back: 'Bring back the one before' }[does]; if (action === undefined) throw new OwnerError('other');
      const line = await owner(); await change(line, action); await shop()?.readLayouts(); return { lacking: shown(await lacking(line)) };
    },
    'POST /api/setup/layout/allow': async ({ owner }) => { const line = await owner(); for (const { contract_id, id, publisher } of await lacking(line)) await letRun(line, contract_id, { recipes: [id], publisher }); await shop()?.readLayouts(); shop()?.refresh(); return {}; },

    /** The names on the internet. One that this computer cannot reach may still work from outside, so the person can keep it. */
    'POST /api/setup/address': async ({ body: { door, url: typed, sure }, hide }) => {
      if (door !== 'staff' && door !== 'customer') throw new OwnerError('other');
      if (door === 'customer' && String(typed ?? '').trim() === '') { save({ customer_url: '' }); return {}; }
      const origin = addressOf(typed, door); if (origin === null) throw new OwnerError('not_https');
      if (sure !== true) { const said = await reaches(origin, door); if (said !== 'yes') throw new OwnerError(said === 'other' ? 'other_door' : 'unreached'); }
      save({ [`${door}_url`]: origin });
      // The code on the screen leads to the old address.
      if (door === 'staff') hide(); return {};
    },
    /** The address that Tailscale has for the customers' door, or none: whether it is on is Tailscale's to say, whatever address was saved here. */
    'GET /api/setup/tailscale': async () => { const { look, port } = funnel(); return { url: await look() ?? null, port }; },
    'POST /api/setup/tailscale': async ({ body: { on } }) => {
      const its = funnel(); if (on !== true) { const was = await its.look(); await its.off(); if (was === settings.current.customer_url) save({ customer_url: '' }); return {}; }
      // It is on now, so it is the address, also before it answers: Tailscale gets its certificate when the first one asks, and its name takes some minutes to be known.
      const url = await its.on(); save({ customer_url: url }); return { url, answers: await reaches(url, 'customer', 20_000) === 'yes' };
    },
  };
  /** Where the layout has a page on which anybody can book, its address is the customers' own, and the code is there to be printed. */
  const about = async () => {
    const { name, look, screens } = layoutNow(), { customer_url: url } = settings.current, books = screens.some((screen) => screen.block === 'book');
    return { asks: kitNow().asks.map(({ recipe, name: called, why, before, list, extra, daily }) => ({ ...(daily && { daily: true }), name: called ?? kitNow().nameOf(recipe), why, before, several: list !== undefined, extra })), look: { name, accent: look?.accent, logo: logoIn(folder) !== undefined },
      design: { ...look, name, screens: screens.slice(0, 3).map((screen) => screen.name) },
      ...(books ? { book: url ? { url, svg: await QRCode.toString(url, { type: 'svg', margin: 1 }) } : {} } : {}) };
  };
  const schedule = async (owner, ask) => {
    const { one, all, paused } = await dailyOf(owner, ask);
    if (!one) return { state: 'off' };
    if (all.length > 1 || !timeOf(one.cron_expression)) return { state: 'custom' };
    return { state: !one.enabled ? 'off' : paused ? 'paused' : 'on', at: timeOf(one.cron_expression) };
  };
  return { api, about, reaches, schedule };
};
