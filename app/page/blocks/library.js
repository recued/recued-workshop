/** Organiser-only, online views. The browser keeps a batch only while its
 *  sheet is open. Storing a reference and using it for an event are two choices. */
import { h, icon, note, sheet, working } from '../ui.js';
import { collection } from './collection.js';
import { newTap } from '../fields.js';
import { action, agree, check, field, help, row } from './library-ui.js';
import { staffDirectory } from './directory.js';
import { pictureOf } from './signup.js';
import { checkedPhotos, flagCopies, headshots, normalCode, pairPeople, readPeople, validDetails } from './roster.js';
import { reportLink, skippedNotice, summaryOf } from '../file-review.js';

const initials = (name) => name.split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase();
const quality = { none: 'No face found', many: 'Several faces', small: 'Face too small', edge: 'Face cut off', light: 'Check lighting',
  blur: 'Blurry photo', busy: 'Checker busy', offline: 'Scanner unavailable', unreadable: 'Unreadable photo', retired: 'Retired ID · skipped' };
const photoOf = async (file) => (await pictureOf(file))?.split(',')[1];
const details = (p) => [p.code, p.department, p.branch, p.email, p.file?.name].filter(Boolean).join(' · ');

export const openLibrary = async ({ ctx, event, deliveryTab, active, directory = false }) => {
  const title = directory ? 'Staff Directory' : 'People Library';
  const { app, screen, layoutId, layout } = ctx;
  const root = h('div', { class: 'library' });
  const here = () => active() && root.closest('dialog')?.open;
  const url = (action, more = {}) => './api/album?' + new URLSearchParams({ layout: layoutId, ...(event ? { album: event.id } : {}), action: 'library-' + action, ...more });
  const request = async (task, args = {}) => {
    if (!here()) throw new Error('Reopen this event to continue.');
    const result = await app.post(url(task), args);
    if (result.asked) {
      const finished = await ctx.settle(result, title);
      if (finished.done) return finished.answer;
      throw new Error('Could not confirm this step. Check the library before retrying.');
    }
    if (!result.ok || result.answer?.done === false) throw new Error(result.say || result.answer?.say || app.reason(result.why));
    return result.answer ?? result;
  };
  const paths = new Set();
  const release = () => { for (const src of paths) URL.revokeObjectURL(src); paths.clear(); };
  const show = (...items) => {
    root.replaceChildren(...items.flat().filter(Boolean));
    root.closest('dialog')?.scrollTo(0, 0);
  };
  const avatar = (p) => {
    let src;
    if (p.file) { src = URL.createObjectURL(p.file); paths.add(src); }
    else if (p.photo) src = url('picture', { file: p.photo });
    if (!src) return h('span', { class: 'album-avatar' }, initials(p.name || '?'));
    return h('img', { class: 'album-avatar', src, alt: '', loading: 'lazy', onerror: (e) => e.target.replaceWith(h('span', { class: 'album-avatar' }, '?')) });
  };
  const person = (p, message) => h('span', { class: 'library-person' }, avatar(p),
    h('span', {}, h('strong', {}, p.name || 'Missing name'), help(details(p)), message && h('small', { class: p.error ? 'library-error' : '' }, message)));
  let library = [];
  // A receipt keeps only opaque record IDs on this device. Resolve the person
  // from a fresh authorised library before offering a reversal.
  const key = ['library-imports', layoutId, app.me.id, event?.id || ''];
  const receipts = () => app.store.get('kept', key).then((r) => r || []).catch(() => []);
  const remember = async (result, kind, batch) => {
    if (!result?.id || directory || app.me?.id !== key[2]) return;
    await app.store.update('kept', key, (entries = []) => [{ id: result.id, kind, batch }, ...entries].slice(0, 500))
      .catch(() => note('Saved, but this device could not keep the receipt.', 'danger'));
  };
  const back = () => action(directory ? 'Back to directory' : 'Back to library', () => home(), 'quiet', { icon: 'back' });
  // Take a new snapshot at each step. Search never silently adds people.
  const picker = (rows, { label, selected = false, choose, edit, message, allow = () => true, permission }) => {
    const available = (p) => !p.error && !p.state && allow(p);
    const picks = new Set(selected ? rows.filter(available) : []);
    const list = h('div', { class: 'library-list' }), count = h('strong', { role: 'status' }), ok = check();
    const send = action(label, async () => {
      if (permission && !ok.reportValidity()) return;
      await choose([...picks]);
    }, 'main');
    const sync = () => {
      count.textContent = `${picks.size} of ${rows.length} selected`;
      send.disabled = !picks.size;
    };
    const search = h('input', { type: 'search', 'aria-label': 'Find a profile', placeholder: 'Find by name, ID, department or email', oninput: () => paint() });
    const visible = () => rows.filter((p) => normalCode([p.name, details(p)].join(' ')).includes(normalCode(search.value)));
    const pickFile = (p) => {
      const input = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp' });
      input.onchange = () => {
        if (!input.files.length) return;
        p.file = input.files[0]; p.error = '';
        picks.add(p); ok.checked = false; paint();
      };
      input.click();
    };
    const paint = () => {
      release();
      const shown = visible();
      list.replaceChildren(...shown.map((p) => {
        const box = h('input', { type: 'checkbox', 'aria-label': `Choose ${p.name} · ${p.code}`, checked: picks.has(p), disabled: !available(p),
          onchange: () => { if (box.checked) picks.add(p); else picks.delete(p); sync(); } });
        return h('div', { class: 'library-entry' }, h('label', {}, box, person(p, message(p))),
          permission && p.error === 'Missing photo' && action('Add photo', () => pickFile(p), 'quiet', { 'aria-label': `Add photo for ${p.name}` }),
          p.file && action('View', () => sheet(p.name, () => h('div', { class: 'library-preview' }, avatar(p), help(details(p)))), 'quiet', { 'aria-label': `View photo of ${p.name}` }),
          edit && action('Manage', () => edit(p), 'quiet', { 'aria-label': `Manage ${p.name}` }));
      }));
      if (!shown.length) list.append(help('No matching profiles.'));
      sync();
    };
    paint();
    return h('div', { class: 'library-picker' },
      rows.length > 1 && search, row(choose && action('Select visible', () => { for (const p of visible().filter(available)) picks.add(p); paint(); }, 'quiet'),
        choose && action('Clear', () => { picks.clear(); paint(); }, 'quiet'), choose && count),
      list, permission && agree(permission, ok), choose && send);
  };
  // Work one picture at a time and stop at a record whose outcome is unclear.
  const process = async (rows, label, task) => {
    let stopped = false, n = 0, issue = '';
    const current = h('p', { role: 'status' }), meter = h('progress', { max: rows.length, value: 0 });
    show(h('h3', {}, label), current, meter, help('Keep this window open. A step in progress can still finish.'), action('Stop', () => { stopped = true; }));
    for (const p of rows) {
      if (stopped || !here()) break;
      current.textContent = `${n + 1} of ${rows.length} · ${p.name}`;
      try { await task(p); meter.value = ++n; }
      catch (err) { issue = `${p.name} · ${err.message}`; break; }
    }
    return { n, issue: issue || (stopped ? 'Stopped.' : '') };
  };
  const finish = (n, total, verb, issue) => home(`${n} of ${total} ${verb}. ${issue}`, !!issue);
  const enrol = (people) => {
    const yes = check();
    release();
    show(back(), h('h3', {}, `Check in for ${event.title}`),
      help(`${people.length} selected. A copy of each name, email and reference photo will stay with this event. Staff can see event references.`),
      h('div', { class: 'library-list' }, people.map((p) => person(p))), help(layout.fields.consent),
      agree('Everyone selected agreed to matching and sharing for this event.', yes),
      action('Confirm check-in', async () => {
        if (!yes.reportValidity()) return;
        const batch = Date.now();
        const { n, issue } = await process(people, 'Checking in', async (p) => {
          await remember(await request('enrol', { id: p.id, seen: p.seen, consent: true }), 'joined', batch);
        });
        // Recued revisions need not start at one. Seal the successful IDs
        // with their first confirmed event revisions. A partial batch with
        // no confirmation remains visible for manual review only.
        if (here() && n && deliveryTab.contacts) {
          const got = await ctx.look(deliveryTab.from, { album: event.id });
          if (got && here()) {
            const versions = new Map(got.people.filter((guest) => !guest.notice && !guest.release &&
              people.some((p) => p.guest === guest.id && p.name === guest.name && (p.email || '') === (guest.email || '')))
              .map((guest) => [guest.id, guest.seen]));
            await app.store.update('kept', key, (entries = []) => entries.map((e) =>
              e.batch === batch && e.kind === 'joined' ? { ...e, revision: versions.get(e.id) } : e)).catch(() => {});
          }
        }
        if (here()) await finish(n, people.length, 'checked in', issue);
      }, 'main'));
  };
  const save = async (rows) => {
    const batch = Date.now();
    const { n, issue } = await process(rows, 'Saving profiles', async (p) => {
      const photo = await photoOf(p.file);
      if (!photo || !here()) throw new Error('Choose the photo again.');
      const result = await request(p.id ? 'replace' : 'add', { id: p.id, seen: p.seen, code: p.code, email: p.email, name: p.name, photo, digest: p.digest, consent: true });
      await remember(result, p.id ? 'replaced' : 'created', batch);
    });
    if (here()) await home(n + ' of ' + rows.length + ' saved to the library. ' + issue, !!issue, (profiles) => {
      const results = checkedPhotos(rows, profiles);
      return h('div', {}, row(h('strong', {}, summaryOf(results)), reportLink(results)),
        help('The report follows the selected profiles in save order.'),
        results.includes('uncertain') && h('p', { class: 'banner warning' }, 'Check these IDs before retrying · ',
          rows.filter((_, i) => results[i] === 'uncertain').map(p => p.code).join(', ')));
    });
  };
  const inspect = async (people) => {
    const { n, issue } = await process(people, 'Checking headshots', async (p) => {
      const photo = await photoOf(p.file);
      if (!photo) { p.error = 'Choose a readable photo up to 25 MB'; return; }
      const result = await request('check', { code: p.code, photo, consent: true });
      if (result.quality !== 'ready') p.error = quality[result.quality] ?? 'Choose a clearer photo';
      else p.digest = result.digest;
    });
    if (!here()) return;
    const rows = people.slice(0, n);
    flagCopies(rows, library);
    const ready = rows.filter((p) => !p.error).length;
    show(back(), h('h3', {}, `${ready} ready · ${rows.length - ready} skipped`),
      issue && h('p', { class: 'banner warning' }, issue),
      help('Review each name and photo. Only selected profiles will be saved. Check-in is separate.'),
      picker(rows, { label: 'Save selected profiles', selected: true, choose: save, message: (p) => p.error || 'One clear face' }),
      ready < rows.length && help('Choose a clearer headshot or correct the list and import again. Existing IDs are skipped.'));
  };
  const preview = (rows, select = true, unused = 0, skipped = []) => {
    const issues = rows.filter((p) => p.error).length;
    show(back(), h('h3', {}, 'Review people and headshots'),
      skippedNotice(skipped),
      help(`Review ${rows.length} ${rows.length === 1 ? 'person' : 'people'}${unused ? ' · ' + unused + ' extra photos ignored' : ''}. Check the pairings before scanning.`),
      picker(rows, { label: 'Check selected photos', selected: select, choose: inspect, message: (p) => p.error || 'Ready to check',
        permission: 'I have permission to check and keep these profiles for reuse across events.' }),
      issues && help('Add missing headshots here. Fix duplicate entries in the source and import again. Use Manage to replace an existing photo.'));
  };
  const folder = async (kind) => {
    const source = kind === 'sheet', roster = kind === 'roster';
    if (roster && !screen.roster) {
      show(back(), h('h3', {}, 'Connect your Recued roster'), help('In setup, open All settings and turn on Import Recued roster. Then reopen the library as organiser.')); return;
    }
    const records = roster && (await request('roster')).roster;
    if (roster && !records?.length) {
      show(back(), h('h3', {}, 'No active roster entries'), help('Add people in Photo Attribution or choose a different import method.')); return;
    }
    const files = h('input', { type: 'file', webkitdirectory: true, multiple: true, required: true });
    const sheetFile = h('input', { type: 'file', accept: '.xlsx,.csv,.tsv', required: true });
    const template = 'ID,Name,Email,Photo\r\n001,Sam Rivera,sam@example.org,001 - Sam Rivera.jpg\r\n';
    show(back(), h('h3', {}, source ? 'Spreadsheet and photos' : roster ? 'Import Recued roster' : 'Import a photo folder'),
      source && field('Spreadsheet', sheetFile),
      source && help('Use ID and Name in the first row. Email and Photo are optional. Keep IDs with leading zeros as text. Excel uses the first sheet.'),
      source && h('a', { href: 'data:text/csv;charset=utf-8,' + encodeURIComponent(template), download: 'People.csv' }, 'Download CSV example'),
      roster && help(`${records.length} active profiles in Photo Attribution. Choose the folder with their reference photos, then select the people to import.`),
      field('Headshot folder', files),
      help(source || roster ? 'Match by ID, for example 001.jpg or 001 - Sam Rivera.jpg. A Photo column can give the exact filename.'
        : 'Use one photo per person. Name it 001 - Sam Rivera.jpg for member 001. A plain name becomes both the name and ID.'),
      help('Choose JPEG, PNG or WebP files up to 25 MB each. Subfolders are included. Originals stay where they are.'),
      action('Preview import', async () => {
        if ((source && !sheetFile.reportValidity()) || !files.reportValidity()) return;
        const file = source ? await readPeople(sheetFile.files[0]) : undefined;
        const rows = source ? file.rows : roster ? records.map((p) => ({
          code: p.code, email: p.email || '', name: p.name || p.full || p.code, stem: p.stem,
        })) : null;
        const selected = headshots(files.files);
        const pairs = pairPeople(rows, selected, library);
        const used = new Set(pairs.map((p) => p.file).filter(Boolean));
        if (here()) preview(pairs, !roster, selected.length - used.size, file?.skipped);
      }, 'main'));
  };
  const individual = (prior) => {
    const code = h('input', { type: 'text', value: prior?.code ?? '', maxlength: 100, disabled: !!prior, placeholder: 'Leave blank to create an ID' });
    const name = h('input', { type: 'text', value: prior?.name ?? '', required: true, maxlength: 100 });
    const email = h('input', { type: 'email', value: prior?.email ?? '', maxlength: 254 });
    const file = h('input', { type: 'file', required: true, accept: 'image/jpeg,image/png,image/webp' });
    show(back(), h('h3', {}, prior ? (prior.photo ? 'Replace profile photo' : 'Add a headshot') : 'Add one profile'),
      prior && help('Changes apply to future check-ins. People already checked in keep their event details and photo.'),
      field(prior?.since ? 'Employee number' : 'Member ID', code), field('Name', name), field('Email (optional)', email), field('Headshot', file),
      action('Preview profile', () => {
        if (![name, code, email, file].every((input) => input.reportValidity())) return;
        const p = { id: prior?.id, seen: prior?.seen, code: code.value.trim() || newTap(), name: name.value.trim(), email: email.value.trim(), file: file.files[0] };
        if (!validDetails(p)) throw new Error('Check the member ID, name and email.');
        if (!prior && library.some((v) => normalCode(v.code) === normalCode(p.code))) throw new Error('This ID already exists. Use Manage to replace the profile photo.');
        preview([p]);
      }, 'main'));
  };
  const history = async () => {
    const entries = await receipts();
    const list = await request('list');
    const got = await ctx.look(deliveryTab.from, { album: event.id });
    if (!got || !here()) return;
    const { people } = collection(got);
    const rows = entries.map(({ id, kind, batch, revision }) => {
      const joined = kind === 'joined';
      const p = list.profiles.find((v) => (joined ? v.guest : v.id) === id);
      const guest = joined && people.find((v) => v.id === id);
      const withdraw = deliveryTab.contacts && Number.isSafeInteger(revision) && guest?.seen === revision && !guest.approved.length && p?.state === 'joined';
      const retire = screen.retiresProfile && kind === 'created' && p && !p.state && !p.since;
      return h('div', {}, help(new Date(batch).toLocaleString() + ' · ' + (joined ? 'Event check-in' : kind === 'created' ? 'New profile' : 'Replaced headshot')),
        row(p ? person(p) : help('No longer available'),
          withdraw && action('Undo check-in', async () => {
            if (!confirm('Withdraw ' + p.name + ' from this event? Their event reference and link will close. The reusable profile stays.')) return;
            const latest = await ctx.look(deliveryTab.from, { album: event.id });
            const live = latest && collection(latest).roster.get(id);
            if (!live || live.seen !== revision || live.approved.length) throw new Error('Check-in changed. Review it in the library.');
            const result = await ctx.tap({ recipe: deliveryTab.contacts, what: 'Withdraw person',
              args: { id, album: event.id, seen: guest.seen, tap: newTap(), email: '', withdraw: true } });
            if (result.done) await home('Withdrawn from this event.');
          }),
          retire && action('Review removal', () => manage(p, list.check)),
          p && !retire && !withdraw && help('Review current details in the library.')));
    });
    show(back(), h('h3', {}, 'Import history'), help('Last 500 saves on this device for this event. Only unchanged check-ins without approved photos can be undone here. Removed headshots cannot be restored.'),
      rows.length ? rows : help('No saved imports on this device.'));
  };
  const manage = (p, enabled) => {
    release();
    const withdraw = async () => {
      if (!confirm(`Withdraw ${p.name} from ${event.title}? This removes their event reference and closes their link. The reusable library profile stays.`)) return;
      const got = await ctx.look(deliveryTab.from, { album: event.id });
      const attendee = got?.people?.find((guest) => guest.id === p.guest);
      if (!attendee) throw new Error('This guest changed. Reopen the library.');
      const did = await ctx.tap({ recipe: deliveryTab.contacts, what: 'Withdraw person',
        args: { id: p.guest, album: event.id, seen: attendee.seen, tap: newTap(), email: '', withdraw: true } });
      if (did.done) await home('Withdrawn from this event. The library profile remains available.');
    };
    const remove = async () => {
      if (!confirm(`Remove ${p.name} and their headshot from the library? This retires the ID. Copies in current and past events stay until withdrawn separately.`)) return;
      await request('remove', { id: p.id, seen: p.seen, consent: true });
      await home('Removed from the library. Event copies are unchanged.');
    };
    show(back(), person(p), h('h3', {}, event.title),
      help(p.state === 'joined' ? 'Checked in. Withdrawing ends matching and sharing for this event only.' : p.state === 'withdrawn' ? 'Withdrawn from this event.' : 'Not checked in.'),
      p.state === 'joined' && deliveryTab.contacts && action('Withdraw from this event', withdraw),
      h('h3', {}, 'Reusable profile'), help('Removing this profile retires the ID and deletes its library photo and contact. Use Delivery to withdraw from other events.'),
      p.since && help('To record a departure and review other events, use Staff Directory.'),
      row(enabled && screen.replacesProfile && action(p.photo ? 'Replace photo' : 'Add headshot', () => individual(p)), screen.retiresProfile && action('Remove from library', remove, 'quiet')));
  };
  const staff = directory && staffDirectory({ ctx, deliveryTab, request, show, here, back, person, individual, preview, process,
    read: () => library, register: (profiles) => { library = profiles; } });
  const home = async (notice, warning = false, verify) => {
    if (staff) return staff(notice, warning, verify);
    release();
    show(help('Opening the library…'));
    let result;
    try { result = await request('list'); }
    catch (err) { show(h('p', { class: 'banner warning' }, err.message), action('Try again', () => home())); return; }
    if (!here()) return;
    library = result.profiles;
    const { check: enabled, open } = result;
    const canJoin = open && enabled && screen.enrols;
    const option = (title, subtitle, symbol, task) => {
      const control = h('button', { type: 'button', class: 'library-option', disabled: !enabled,
        onclick: () => working(control, async () => {
          try { await task(); } catch (err) { note(err.message, 'danger'); }
        }) }, icon(symbol), h('span', {}, h('strong', {}, title), help(subtitle)));
      return control;
    };
    const status = (p) => p.state === 'joined' ? 'Checked in' : p.state === 'withdrawn' ? 'Withdrawn from this event' : !p.photo ? 'Missing photo' : '';
    show(notice && h('p', { class: 'banner ' + (warning ? 'warning' : 'success'), role: 'status' }, notice),
      verify?.(library),
      h('div', {}, h('h3', {}, 'Import existing people'), help('Save headshots once. Choose who agreed to take part in each event.')),
      !enabled && h('p', { class: 'banner warning' }, 'Install and turn on local face matching in setup to check and use headshots.'),
      h('div', { class: 'library-options' },
        option('Photo folder', 'One file per person', 'folder', () => folder('files')),
        option('Spreadsheet + photos', 'Excel, CSV or TSV', 'paper', () => folder('sheet')),
        option('Recued roster', screen.roster ? 'Active people only' : 'How to connect', 'find', () => folder('roster')),
        option('One profile', 'Add a headshot', 'plus', () => individual())),
      h('div', {}, h('h3', {}, `${event.title} · ${library.length} in library`),
        help(!open ? 'Check-in has closed. You can still manage library profiles.' : library.length ? 'Select guests to check in. People who joined another way may already be on the event list.' : 'Import your first profile to get started.')),
      action('Import history', history, 'quiet'),
      library.length && picker(library, { label: 'Check in selected', choose: canJoin && enrol, allow: (p) => canJoin && !!p.photo, message: status, edit: (p) => manage(p, enabled) }));
  };
  const closed = sheet(title, () => root, { wide: true });
  try { await home(); await closed; } finally { release(); }
};
