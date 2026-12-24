/** What people do on the repair shop's screens, tap by tap, so a test reads as the day goes. */
import { untilTrue } from '../../../test/helpers/browser.mjs';

const settled = (page) => page.waitForSelector('dialog.sheet', { state: 'detached' });
/** A change of address is answered a moment later: until then the page still shows, and would take taps for, the thing before. */
const goTo = async (page, base, screen, id, shows) => { await page.goto(`${base}/#/auto-repair/${screen}${id ? `/${id}` : ''}`); await page.waitForFunction(([screen, id, shows]) => globalThis.shopApp?.at.screen === screen && shopApp.at.id === id && document.querySelector(shows) !== null, [screen, id ?? null, shows]); };

/** A page shows at first what this device had in its memory. A person looks at what comes before they tap; so does this. */
const look = async (page, base, screen, id, shows) => {
  const there = await page.evaluate(([screen, id]) => globalThis.shopApp?.at.screen === screen && shopApp.at.id === id, [screen, id]);
  const fresh = there ? null : page.waitForResponse((reply) => reply.url().endsWith('/api/run') && (reply.request().postData() ?? '').includes(id) && reply.request().postDataJSON().reads === true, { timeout: 30_000 });
  await goTo(page, base, screen, id, shows); if (fresh) { await (await fresh).finished(); await page.waitForTimeout(50); }
};

/** A day and a time among those that are free, such as "2026-12-28 08:30". Days further away come with a tap. */
const pickTime = async (page, when, where = '') => {
  const slot = (value) => page.locator(`${where} .slot input[value="${value}"]`), [day, time] = when.split(' '); await page.waitForSelector(`${where} .days .slot`);
  if (await slot(day).count() === 0) await page.click(`${where} .days > .button`); await slot(day).check(); await slot(time).check();
};

export const hands = (page, base) => {
  const shows = () => page.evaluate(() => JSON.stringify({ at: location.hash, stage: document.querySelector('.thing-top .chip.accent')?.textContent, buttons: [...document.querySelectorAll('.thing button')].map((each) => each.textContent), says: [...document.querySelectorAll('dialog.sheet, .note, .banner')].map((each) => each.textContent) }));
  const at = {
    page,
    board: () => goTo(page, base, 'cars', null, '.board'),
    open: (id) => look(page, base, 'car', id, '.thing-title'),
    quotation: (id) => look(page, base, 'quotation', id, '.work section'),
    fill: async (values, where = '') => { if (where === '.form-pane') await page.waitForSelector('.form-pane .form:not([inert])'); for (const [name, value] of Object.entries(values)) { if (name === 'when') { await pickTime(page, value, where); continue; } const field = page.locator(`${where} #field-${name}`); if (await field.evaluate((el) => el.tagName) === 'SELECT') await field.selectOption(value); else await field.fill(String(value)); } },
    receive: async (values) => {
      await goTo(page, base, 'receive', null, '#field-plate'); await at.fill(values, '.form-pane'); await page.click('.form-end button');
      await page.waitForFunction((plate) => document.querySelector('.thing-title')?.textContent.startsWith(plate), values.plate.toUpperCase());
      return page.evaluate(() => decodeURIComponent(location.hash.split('/')[3].split('?')[0]));
    },
    /** A car that somebody books in by phone. */
    book: async (values) => {
      await goTo(page, base, 'book', null, '#field-when .slot'); const { service, anyway, ...rest } = values; if (anyway) await page.locator('.form-pane #field-anyway').check(); if (service) await page.selectOption('.form-pane #field-service', { label: service }); await at.fill(rest, '.form-pane'); await page.click('.form-end button');
      await page.waitForFunction((plate) => document.querySelector('.thing-title')?.textContent.startsWith(plate), values.plate.toUpperCase()); return page.evaluate(() => decodeURIComponent(location.hash.split('/')[3].split('?')[0]));
    },
    bookings: () => goTo(page, base, 'bookings', null, '.board'),
    booking: (id) => look(page, base, 'booking', id, '.thing-title'),
    contact: () => goTo(page, base, 'contact', null, '.board'),
    /** One driver to contact, once the shop's words for them are there with all their links. */
    message: async (id) => { await look(page, base, 'message', id, '.thing-title'); await page.waitForFunction(() => document.querySelector('.write')?.hidden === true || /\S/.test(document.querySelector('#message-text')?.value ?? '')); },
    /** Marks points: `{ 'Front pads': ['Now', '2 mm', 'Worn down'] }`. */
    inspect: async (id, marks) => {
      await goTo(page, base, 'inspect', id, '.checklist:not([inert])');
      for (const [point, [mark, reading, note]] of Object.entries(marks)) { const el = page.locator(`.point[data-point="${point}"]`); await el.locator('.mark', { hasText: mark }).click(); if (mark === 'OK' && (reading || note)) await el.locator('[aria-label$="Add a reading or a note"]').click(); if (reading) await el.locator('input').fill(reading); if (note) await el.locator('textarea').fill(note); }
    },
    film: async (point, seconds) => {
      await page.locator(`.point[data-point="${point}"] [aria-label$="Take a picture"]`).click(); await page.waitForFunction(() => document.querySelector('.camera video')?.videoWidth > 0);
      await page.click('.camera >> text=Video'); await page.waitForTimeout(1500); await page.click('.shutter'); await page.waitForSelector('.camera[data-recording]'); await page.waitForTimeout(seconds * 1000); await page.click('.shutter'); await page.waitForSelector('.camera:not([data-recording])');
      await page.click('.camera >> text=Done'); await page.waitForSelector('.camera', { state: 'detached' });
    },
    photo: async (point) => { await page.locator(`.point[data-point="${point}"] [aria-label$="Take a picture"]`).click(); await page.waitForFunction(() => document.querySelector('.camera video')?.videoWidth > 0); const before = await page.textContent('.camera-count'); await page.click('.shutter'); await page.waitForFunction((was) => document.querySelector('.camera-count').textContent !== was, before); await page.click('.camera >> text=Done'); await page.waitForSelector('.camera', { state: 'detached' }); },
    sent: async () => {
      const left = () => page.evaluate(async () => [...await shopApp.store.all('checks'), ...await shopApp.store.all('pictures')].map(({ still, args, ...one }) => ({ ...one, mark: args?.mark, point: args?.point })));
      try { await untilTrue(page, async () => (await shopApp.store.all('checks')).length + (await shopApp.store.all('pictures')).length === 0, undefined, 60_000); } catch { throw new Error(`still on the phone: ${JSON.stringify(await left())}`); }
    },
    /** The button at the end of a checklist, with the points left open confirmed. */
    inspected: async () => { await at.sent(); await page.click('.checklist-end button'); await page.locator('dialog.sheet .main').click({ timeout: 3000 }).catch(() => undefined); await page.waitForSelector('.thing-title'); },
    /** Work or a part, from what was found when `from` names a point. */
    line: async (id, kind, values, { from } = {}) => {
      await at.quotation(id);
      const before = await page.locator('.work .line').count();
      await (from ? page.locator('.idea', { hasText: from }).locator('button', { hasText: kind }) : page.locator('button', { hasText: `Add: ${kind}` })).click();
      await page.waitForSelector('dialog.sheet'); await at.fill(values, 'dialog.sheet'); await page.click('dialog.sheet >> text=Save'); await settled(page); await page.waitForFunction((n) => document.querySelectorAll('.work .line').length > n, before);
    },
    reprice: async (id, what, price) => { await at.quotation(id); await page.locator('.line-open').filter({ has: page.getByText(what, { exact: true }) }).click(); await page.waitForSelector('dialog.sheet'); await at.fill({ price }, 'dialog.sheet'); await page.click('dialog.sheet >> text=Save'); await settled(page); },
    /** Sends what is on the list and gives the customer's link, as the sheet after it shows. */
    send: async (id, note) => {
      await at.quotation(id); await page.click('.work .actions .main'); await page.waitForSelector('dialog.sheet #offer-note'); if (note) await page.fill('#offer-note', note);
      await page.click('dialog.sheet .main'); await page.waitForSelector('.share .link', { timeout: 60_000 }); const link = await page.textContent('.share .link'); await page.click('dialog.sheet [aria-label="Close"]'); await settled(page); return link;
    },
    /** A step of a line after the yes, such as "Ordered". */
    step: async (id, what, step) => { await at.quotation(id); const line = page.locator('.line').filter({ has: page.getByText(what, { exact: true }) }); await line.locator('button', { hasText: step }).click(); await line.locator('button', { hasText: step }).waitFor({ state: 'detached' }); },
    /** A button on a car's page, with what its sheet asks for. */
    action: async (id, name, values) => {
      await at.open(id); const one = page.locator('.thing button', { hasText: name }).first();
      await one.click().catch(async () => { throw new Error(`no “${name}” to tap: ${await shows()}`); });
      // Without a form it is done when the page says so, as a person sees it.
      if (values === undefined) { await page.waitForFunction((label) => document.querySelector('dialog.sheet, .note.danger') || ![...document.querySelectorAll('.thing button')].some((each) => each.textContent.includes(label)), name, { timeout: 60_000 }).catch(() => {}); if (await page.locator('dialog.sheet, .note.danger').count() || await one.count()) throw new Error(`“${name}” was not done: ${await shows()}`); return; }
      await page.waitForSelector('dialog.sheet'); await at.fill(values, 'dialog.sheet'); await page.click('dialog.sheet .main'); await settled(page);
    },
    /** An answer given at the counter or by phone, without the lines in `leave`. */
    record: async (id, { yes = true, leave = [], how = 'at the counter' } = {}) => {
      await at.quotation(id); await page.locator('.with-customer button', { hasText: 'Record the answer' }).click(); await page.waitForSelector('dialog.sheet .choose');
      for (const what of leave) await page.locator('dialog.sheet .choose li').filter({ has: page.getByText(what, { exact: true }) }).locator('input').uncheck();
      await at.fill({ how }, 'dialog.sheet'); await page.locator('dialog.sheet button', { hasText: yes ? 'They said yes' : 'They said no' }).click(); await settled(page);
    },
    /** What the page says at the bottom when something is refused. */
    refused: async (words) => { const one = page.locator('.note.danger', { hasText: words }); await one.waitFor(); return one.textContent(); },
    stage: () => page.textContent('.thing-top .chip.accent'),
    note: () => page.textContent('.note').catch(() => null),
  };
  return at;
};

/** The customer on their own phone, with the link and nothing else. */
export const customer = (page) => ({
  page,
  open: async (link) => { await page.goto(link); await page.waitForSelector('.offer .offer-lines'); },
  /** Fills in the page where anybody books, and presses its button. */
  book: async ({ service, when, ...values } = {}) => {
    await page.waitForSelector('.offers .choice'); if (service) await page.locator('.choice', { has: page.getByText(service, { exact: true }) }).click(); if (when) await pickTime(page, when);
    for (const [name, value] of Object.entries(values)) await page.fill(`#field-${name}`, value); await page.click('.offer-answer .main');
  },
  /** They looked something up, and see the page again after more than a minute. */
  comesBack: () => page.evaluate(() => { const now = Date.now; Date.now = () => now() + 61_000; document.dispatchEvent(new Event('visibilitychange')); }),
  /** On their own page, once it is there. */
  booked: async () => { await page.waitForURL(/\/q\//); await page.waitForSelector('.booked .when'); return { link: page.url(), when: await page.textContent('.booked .when'), told: await page.textContent('.booked .told') }; },
  move: async (when) => { await page.click('text=Choose another time'); await pickTime(page, when, 'dialog.sheet'); await page.click('dialog.sheet .main'); await settled(page); },
  refused: async (words) => { const one = page.locator('.note.danger', { hasText: words }); await one.waitFor(); return one.textContent(); },
  total: () => page.textContent('.offer-sum'),
  leaveOut: (what) => page.locator('.offer-lines li').filter({ has: page.getByText(what, { exact: true }) }).locator('input').uncheck(),
  yes: async (name) => { if (name) await page.fill('#signed', name); await page.locator('.offer-answer .main').click(); },
  no: async () => { await page.click('text=No, thank you'); await page.click('dialog.sheet .main'); },
  ask: async (question) => { await page.click('text=Ask a question'); await page.fill('dialog.sheet textarea', question); await page.click('dialog.sheet .main'); await settled(page); },
  /** What the page tells them on top, once it has something to say. */
  told: async (matching) => { const one = page.locator('.told', { hasText: matching }).first(); await one.waitFor({ timeout: 45_000 }); return one.textContent(); },
  /** The same, once the shop has said yes or no: until then the page looks again every ten seconds, and here its clock (`page.clock`) runs ahead. */
  later: async (matching) => {
    for (const end = Date.now() + 30_000; await page.locator('.told', { hasText: matching }).count() === 0;) {
      if (Date.now() > end) throw new Error(`the page never said “${matching}”: ${await page.textContent('main')}`);
      const look = page.waitForResponse((reply) => reply.url().endsWith('/offer')); await page.clock.runFor(10_000); await (await look).finished(); await page.waitForTimeout(50);
    }
  },
});
