/** One album at a time, shared across the three tabs of this layout. A role sees only
 *  the tools on its own screen. Reads stay in memory and never enter the offline store. */
import { customerForm, customerPanel } from './customers.js';
import { shiftButton } from './operations.js';
import { newTap } from '../fields.js';
import { button, copyText, h, icon, note, sheet, working } from '../ui.js';
import { collection, guestSection } from './collection.js';
import { guestReview, highlighted, crop } from './guest-review.js';
import { cleanupPlan, dashboard, groupList, groupPermission, watchOptions } from './album-desk.js';
import { practice } from '../practice.js';
import { openLibrary } from './library.js';

const selected = new WeakMap();
const row = (...children) => h('div', { class: 'row' }, children);
const help = (text) => h('p', { class: 'help' }, text);
const photos = (n) => `${n} ${n === 1 ? 'photo' : 'photos'}`;
const field = (label, input) => h('label', { class: 'field' }, h('span', { class: 'label' }, label), input);
const check = (input, label) => h('label', { class: 'field check' }, input, h('span', {}, label));
const input = (props = {}) => h('input', { type: 'text', ...props });
const action = (label, task, options = {}) => {
  const el = button(label, () => void working(el, task), options);
  return el;
};
const primary = (label, task, name) => action(label, task, { kind: 'main', icon: name });
const chip = (text, tone = '') => h('span', { class: `chip ${tone}` }, text);
const status = {
  missing: ['No match', 'warning'], again: ['Retake', 'danger'], taken: ['Awaiting import', 'info'], pending: ['To review', 'info'], covered: ['Covered', 'success'],
  new: ['To review', 'info'], held: ['On hold', 'warning'], approved: ['Approved', 'success'], empty: ['Needs photos', 'warning'], sent: ['Emailed', 'success'],
  check: ['Check email', 'danger'], address: ['Missing email', 'warning'], shared: ['Link ready', 'info'], ready: ['Ready', 'success'],
};
const search = (label, oninput) => input({ type: 'search', 'aria-label': label, placeholder: label, oninput });
const address = (url) => h('div', { class: 'album-link' }, h('a', { href: url, target: '_blank', rel: 'noreferrer' }, url),
  action('Copy link', async () => { if (await copyText(url)) note('Copied', 'success'); else note('Select the link to copy it.', 'danger'); }, { icon: 'share' }));
const initials = (name) => name.split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase();

export const album = (ctx) => {
  const { layout, layoutId, screen, app, say } = ctx, words = layout.fields;
  const el = h('section', { class: 'album' }, help(say('wait')));
  const sharing = screen.view === 'share', reviewing = screen.view === 'review';
  const draft = ctx.preview === true;
  const canScan = screen.records && screen.scans && screen.savesScan;
  const reviewTab = layout.screens.find((one) => one.block === 'album' && one.view === 'review');
  const deliveryTab = layout.screens.find((one) => one.block === 'album' && one.view === 'share');
  let job, watching, report, monitor;
  let byGuest = false, approving = false, guestState = { picks: new Set() };
  let current, data, timer, left = false, started = false, generation = 0, filter = '', query = '', last = '', uploading = false;
  const api = (options) => `./api/album?${new URLSearchParams({ layout: layoutId, album: current.id, ...options })}`;
  const file = (id, small = true, part = 'photos') => api({ part, file: id, ...(small ? { small: '1' } : {}) });
  const portrait = (p) => p.anchor && !draft ? crop(img({ id: p.anchor.photo }), p.anchor)
    : p.reference && !draft ? h('img', { class: 'album-avatar', src: file(p.id, true, 'people'), alt: '', loading: 'lazy' }) : h('span', { class: 'album-avatar' }, initials(p.name));
  const img = (shot, small = true) => draft ? icon('picture') : h('img', { src: file(shot.id, small), alt: shot.caption || 'Photo', loading: small ? 'lazy' : 'eager' });
  const show = (shot, focus) => sheet('Full picture', () => h('div', { class: 'album-full' }, highlighted(img(shot, false), shot, focus), shot.caption && help(shot.caption)), { wide: true });
  const contactSheet = (shots, click) => h('div', { class: 'album-grid' }, shots.map((shot, index) =>
    h('button', { type: 'button', class: 'album-tile', 'aria-label': `Photo ${index + 1} · ${status[shot.state][0]}`, onclick: () => click(shot) }, img(shot),
      h('span', { class: 'album-legend' }, reviewing && chip(...status[shot.state]), h('span', {}, reviewing ? shot.names.map((id) => data.roster.get(id).name).join(', ') || 'Choose people' : shot.caption),
        reviewing && shot.warning && chip(shot.warning, 'warning')))));
  const request = async (action, options = {}, bytes) => {
    if (draft) { note(say('draft')); return null; }
    const reply = await app.post(api({ action, ...options }), bytes ?? {});
    if (reply.ok) return reply;
    if (action === 'add' && reply.why === 'picture') return { unreadable: true };
    if (reply.asked && ctx.settle) { const did = await ctx.settle(reply, 'Photo'); return did.done ? did : null; }
    note(reply.why === 'no_address' ? 'Set a customer address in setup first.' : reply.say || app.reason(reply.why), 'danger');
    return null;
  };
  const save = async (recipe, values, close, what, customer) => {
    const tap = newTap(), args = { ...(current ? { album: current.id } : {}), tap, ...values };
    const choice = customer?.choice();
    const result = await ctx.tap({ recipe, args, what });
    if (result.done) {
      guestState.report = '';
      if (recipe === screen.creates) { selected.set(layout, tap); filter = ''; query = ''; }
      if (choice) await customer.saved(result.answer.id, choice, tap);
      close?.();
    }
    if (!draft && !left) await load(true);
    return result.done;
  };
  const edit = (item) => ({ id: item.id, seen: item.seen });
  const identify = async (values) => {
    const result = await request('identify', {}, { ...values, seen: current.seen });
    if (result) note(values.forget ? 'Reference removed. Reviewed photos are unchanged.' : 'Name suggested. Check each picture in Review.', 'success');
    await load(true);
    return Boolean(result);
  };
  const overview = async () => {
    const event = current;
    const desk = await ctx.look(deliveryTab.from, { album: event.id });
    if (!desk || left || event.id !== current.id) return;
    const plan = () => cleanupPlan(event, data.cleanup, async (days) => {
      if (left || event.id !== current.id) return false;
      const result = await request('cleanup', {}, { days, confirmed: true, seen: event.seen });
      if (result) { stopFolder(); await load(true); }
      return Boolean(result);
    });
    return dashboard(event, data, collection(desk), (view) => ctx.go((view === 'review' ? reviewTab : deliveryTab).id), plan);
  };
  // Keep each decision in the existing review recipe, with the photo and scan revisions
  // the reviewer saw. A refusal or an unconfirmed write stops the remaining decisions.
  const approvePortraits = async (p, shots, control) => {
    if (draft) { note(say('draft')); return; }
    if (left || approving || !shots.length) return;
    approving = true; el.inert = true; generation++; clearTimeout(timer);
    const event = current;
    let done = 0;
    try {
      for (const shot of shots) {
        if (left || event !== current || guestSection(shot, p.id) !== 'portrait') break;
        control.querySelector('span').textContent = `Approving ${done + 1} of ${shots.length}…`;
        const args = { album: event.id, ...edit(shot), scan_seen: event.seen, tap: newTap(), caption: shot.caption, approve: true, recipients: [p.id] };
        const result = await ctx.tap({ recipe: screen.reviews, args, what: 'Review photo' });
        if (!result.done) break;
        done++;
      }
    } finally {
      guestState.picks.clear();
      guestState.problem = done !== shots.length;
      guestState.report = guestState.problem ? `Confirmed ${done} of ${photos(shots.length)} for ${p.name}. Check the remaining photos before trying again.`
        : `Approved ${photos(done)} for ${p.name}.`;
      approving = false; el.inert = false;
      if (!left) await load(true);
    }
  };
  const addAlbum = () => sheet(words.create, (close) => {
    const title = input({ placeholder: words.example, required: true, maxlength: 96, autofocus: true });
    return h('div', {}, field(words.title, title), primary('Start', () => title.reportValidity() && title.value.trim() && save(screen.creates, { title: title.value.trim() }, close, words.create), 'plus'));
  });
  const register = () => sheet('Add a person', (close) => {
    const { labels, required, confirm: review } = screen.guidance ?? {};
    const name = input({ required: true, maxlength: 100, autofocus: true }), email = input({ type: 'email', maxlength: 254, required: required?.includes('email') });
    const consent = input({ type: 'checkbox', required: true });
    const customer = customerForm(ctx, {
      names: ['name', 'email'], typed: () => ({ name: name.value, email: email.value }),
      put: data => { name.value = data.name; email.value = data.email; consent.checked = false; },
    }, () => {});
    for (const control of [name, email]) control.addEventListener('input', () => { customer?.edited(); consent.checked = false; });
    return h('div', {}, customer?.el, field(labels?.name ?? 'Name', name), field((labels?.email ?? 'Email') + (email.required ? ' (required)' : ' (optional)'), email),
      help(words.consent), check(consent, 'They agreed to this.'), primary('Check in', () => {
        if (![name, email, consent].every(f => f.reportValidity()) || !name.value.trim()) return;
        if (review && !confirm('Are the details correct? Check this person in?')) return;
        return save(screen.registers, { name: name.value.trim(), email: email.value.trim(), consent: true }, close, 'Check in', customer);
      }, 'check'));
  });
  const invite = async () => {
    const got = await request('invite'); if (!got) return;
    void sheet(words.join, () => h('div', {}, help(current.title), h('img', { class: 'album-code', src: `data:image/svg+xml,${encodeURIComponent(got.svg)}`, alt: words.join }), address(got.url)));
  };
  const folders = async () => {
    const got = await request('folders'); if (!got) return;
    void sheet('Scan folders', () => h('div', {}, help(words.scan), got.paths.map((path, i) => field(i ? 'Known faces' : 'Event folder', input({ value: path, readonly: true, onclick: (e) => e.target.select() })))));
  };
  const mark = (person, retakeOnly = false) => sheet(person.name, (close) => {
    const reason = input({ maxlength: 120, value: person.status === 'again' ? person.notice : '', placeholder: 'Eyes closed, group only…', required: true });
    const record = (notice) => save(screen.changes, { ...edit(person), notice }, close, 'Shot list');
    return h('div', {}, person.reference && h('img', { class: 'album-reference', src: file(person.id, false, 'people'), alt: person.name }),
      person.anchor && h('div', { class: 'face-source' }, portrait(person),
        screen.creates && canScan && action('Forget reference', async () => {
          if (confirm('Remove this face reference and its unreviewed suggestions? Approved photos will stay unchanged.')) {
            if (await identify({ id: person.id, forget: true })) close();
          }
        })),
      !retakeOnly && primary('Taken · awaiting import', () => record('taken'), 'camera'), field('Why another shot?', reason),
      row(action('Request retake', () => reason.reportValidity() && record(reason.value.trim())), person.notice && action('Clear note', () => record(''))));
  });
  const take = async (person, folder = false, attached = false) => {
    if (uploading || draft) return;
    const event = current.id;
    const chooser = input({ type: 'file', accept: 'image/jpeg,image/png,image/webp', ...(person ? { capture: 'environment' } : { multiple: true }), webkitdirectory: folder });
    const ingest = async (batch) => {
      const chosen = [...chooser.files];
      if ((!batch && !chosen.length) || left || uploading || event !== current.id) return;
      const files = batch ? Array.from({ length: batch.count }, (_, index) => index) : chosen.filter((f) => f.size > 0 && f.size <= 40_000_000 && !f.webkitRelativePath?.split('/').some((part) => part.startsWith('.')) &&
        (/^image\/(jpeg|png|webp)$/.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name)));
      const skipped = batch?.skipped ?? chosen.length - files.length;
      if (!files.length) { note('Choose JPEG, PNG or WebP photos up to 40 MB each. Export RAW files as JPEG first.', 'danger'); return; }
      const automatic = canScan && !data.cleanup?.expired && data.people.some((p) => p.reference || p.anchor);
      const choice = folder ? await sheet(batch ? 'Camera folder on this computer' : 'Import folder', (close) => h('div', {},
        h('strong', {}, batch?.title || chosen[0]?.webkitRelativePath?.split('/')[0] || 'Camera folder'),
        h('p', {}, `Import ${photos(files.length)} into ${current.title}?`),
        help('Includes subfolders. Full-resolution JPEG copies stay on the Workshop computer. Originals are unchanged.'),
        automatic && help('A local scan checks all photos awaiting review against this event’s references. You decide who receives each photo.'),
        skipped > 0 ? help(`${skipped} skipped. Choose JPEG, PNG or WebP up to 40 MB each.`) : null,
        row(automatic && primary('Import and scan', () => close('scan'), 'scan'), action('Import photos', () => close('import'), { kind: automatic ? 'plain' : 'main', icon: 'folder' }),
          action('Cancel', () => close(false))))) : 'import';
      if (!choice || left || uploading || current.id !== event) return;
      uploading = true;
      generation++;
      const progress = h('span', { role: 'status' });
      let n = 0, existing = 0, unreadable = 0, stop = false;
      const cancel = button('Stop import', () => { stop = true; cancel.disabled = true; });
      const banner = h('div', { class: 'banner info' }, progress, !person && cancel);
      for (const one of el.querySelectorAll('button,select')) one.disabled = true;
      el.prepend(banner);
      try {
        for (const file of files) {
          if (left || stop) break;
          progress.textContent = `Adding ${n + 1} of ${files.length}…`;
          const put = batch ? await request('add', { camera: batch.camera, index: file })
            : await request('add', person ? { suggestion: person.id } : {}, await file.arrayBuffer());
          if (!put) break;
          if (put.unreadable) unreadable += 1;
          if (put.answer?.already) existing += 1;
          n += 1;
        }
      } catch { note('Could not read this file. Check the camera or drive.', 'danger'); }
      finally {
        const parts = [`${n - existing - unreadable} added for review`];
        if (existing) parts.push(`${existing} already imported`);
        if (unreadable) parts.push(`${unreadable} unreadable`);
        if (skipped) parts.push(`${skipped} unsupported or too large`);
        if (n < files.length) parts.push(`${files.length - n} remaining. Select the folder again to resume.`);
        report = parts.join(' · ');
        banner.remove(); uploading = false;
        if (!left) { note(report, n < files.length || unreadable ? 'danger' : 'success'); await load(true); }
      }
      if (!left && !stop && choice === 'scan' && n === files.length && event === current.id) await startScan(batch?.camera);
    };
    if (attached) return ingest(await request('camera'));
    chooser.onchange = () => void ingest();
    chooser.click();
  };
  const running = () => ['scanning', 'saving'].includes(job?.stage);
  const watch = () => {
    clearTimeout(watching);
    if (!running() || left) return;
    const event = current.id;
    watching = setTimeout(async () => {
      if (left || current?.id !== event) return;
      const state = await request('progress');
      if (left || current?.id !== event) return;
      if (!state) { watch(); return; }
      job = state;
      if (monitor && (state.stage === 'failed' || state.stage === 'waiting' || state.asked)) {
        stopFolder(); report = 'Watching stopped. Check the scan before starting again.';
      }
      const message = el.querySelector('.album-scanning');
      if (running()) { if (message) message.textContent = progressText(); watch(); }
      else if (!document.querySelector('dialog[open]')) await load(true);
    }, 2000);
  };
  const progressText = () => job.stage === 'saving' ? 'Saving suggestions…' : `Scanning locally · ${job.checked} of ${photos(job.total)} checked`;
  const startScan = async (camera, group = false) => {
    if (running() || uploading) return;
    const event = current.id;
    const state = await request(group ? 'group' : 'scan', camera ? { camera } : {}, group ? { consent: true } : {});
    if (!state || left || current?.id !== event) return;
    job = state;
    watch(); await load(true); return true;
  };
  const stopFolder = () => {
    if (!monitor) return;
    const old = monitor; monitor = null; clearTimeout(old.timer);
    void app.post(old.stop, {});
  };
  const background = async () => {
    const event = current;
    const info = await request('background', {}, { action: 'status' });
    if (!info || left || current?.id !== event.id) return;
    await sheet('Background imports', (close) => {
      const scan = input({ type: 'checkbox' });
      const act = (what) => async () => {
        if (left || event.id !== current?.id) return;
        const reply = await request('background', {}, { action: what, instance: info.instance, home: info.attached?.home,
          confirmed: true, scan: scan.checked, consent: scan.checked });
        if (reply) { close(); note(reply.running ? 'Background imports on' : 'Background imports stopped', 'success'); }
      };
      return h('div', { class: 'rg-stack' }, h('strong', {}, event.title),
        info.issue && help(info.issue), info.added != null && help(info.added + ' imported' +
          (info.scanning ? ' · Scanning locally' : info.scanned ? ' · Last scan ' + new Date(info.scanned).toLocaleString() : '')),
        !info.enabled ? help('Allow background imports in Workshop setup first.') :
          info.other ? help('Another event has the folder. Stop that watch first.') :
            info.running ? row(help('Running on the Workshop computer' + (info.scan ? ' with local matching' : '')),
              action('Stop background imports', act('stop'))) :
              !info.attached ? help('Choose a folder on the Workshop computer in setup.') :
                h('div', { class: 'rg-stack' }, h('p', {}, 'Import all existing and new exports from “' + info.attached.title + '” and its subfolders into this event?'),
                  help('Use a dedicated folder for this event. Imports continue after closing the app and after a restart. Stop before the next event. Approval and delivery remain manual.'),
                  info.canScan && check(scan, 'I have permission to scan these photos against this event’s references on this computer.'),
                  primary('Start background imports', act('start'), 'folder')));
    });
    await load(true);
  };
  const startFolder = async () => {
    const event = current, folder = await request('camera', { watch: 'start' });
    if (!folder || left || event.id !== current.id) return;
    const stop = api({ action: 'stop-watch', watch: folder.watch });
    const options = await watchOptions(event.title, folder, job?.groupable && !data.cleanup?.expired, data.people.some((p) => p.reference || p.anchor));
    if (!options || left || event.id !== current.id) { void app.post(stop, {}); return; }
    const session = { stop, title: folder.title, added: 0, timer: null };
    monitor = session;
    const active = () => monitor === session && !left && event.id === current?.id;
    const poll = async () => {
      if (!active()) return;
      try {
        if (uploading || approving || running() || document.querySelector('dialog[open]')) return;
        const batch = await request('camera', { watch: folder.watch });
        if (!active()) return;
        if (!batch) throw new Error();
        if (!batch.count) return;
        uploading = true; generation++;
        let added = 0, bad = 0;
        try {
          for (let index = 0; index < batch.count && active(); index++) {
            const result = await request('add', { camera: batch.camera, index });
            if (!result) throw new Error();
            if (result.unreadable) bad++;
            else if (!result.answer?.already) { added++; session.added++; }
          }
        } finally {
          uploading = false;
          // Stop may have been pressed while the last file was being copied.
          // Its refresh was deferred until that write settled.
          if (!left && !active()) await load(true);
        }
        if (!active()) return;
        report = `${added} added for review · ${batch.count - added - bad} already imported` + (bad ? ` · ${bad} unreadable` : '');
        await load(true);
        if (active() && added && !data.cleanup?.expired && (options.group || data.people.some((p) => p.reference || p.anchor))) {
          if (!await startScan(batch.camera, options.group)) throw new Error();
        }
      } catch {
        if (active()) {
          stopFolder(); report = 'Watching stopped. Check the event and reconnect the folder before starting again.';
          note(report, 'danger'); await load(true);
        }
      } finally { if (active()) session.timer = setTimeout(poll, 4000); }
    };
    session.timer = setTimeout(poll, 4000);
    await load(true);
  };
  const batchTools = () => {
    const pending = data.shots.filter((one) => one.state === 'new').length;
    const references = data.people.filter((p) => p.reference || p.anchor).length;
    const result = data.result;
    const controls = h('div', { class: 'row' },
      !monitor && action('Import folder', () => take(null, true), { icon: 'folder', kind: 'main', disabled: running() }),
      !monitor && job?.attached && action('Attached folder', () => take(null, true, true), { icon: 'folder', disabled: running() }),
      !monitor && job?.attached && action('Watch folder', startFolder, { disabled: running() }),
      monitor && action('Stop watching', async () => { stopFolder(); await load(true); }),
      job?.groupable && !data.cleanup?.expired && action('Group faces', async () => {
        if (await groupPermission(current.title, pending)) await startScan(null, true);
      }, { icon: 'scan', disabled: running() || !pending }),
      canScan && !data.cleanup?.expired && action('Scan for faces', startScan, { icon: 'scan', disabled: running() || !pending || !references }),
      reviewTab && action('Review matches', () => ctx.go(reviewTab.id), { icon: 'picture' }));
    const guide = data.cleanup?.expired ? 'Local matching has ended. You can still review and deliver photos.' :
      data.groups.length && job?.groupable ? 'Choose a face below to suggest a name. You can also review photos by hand.' :
      !canScan ? (screen.creates ? 'Turn on “Scan for faces” in setup for local matching.' : 'Ask the organiser to turn on local matching.')
      : !references ? job?.groupable ? 'Import photos and group similar faces, or let guests check in with selfies.' : 'Guests can check in with a selfie for local matching.'
        : `${references} ${references === 1 ? 'reference' : 'references'} · ${photos(pending)} to review · Matching runs on the Workshop computer.`;
    return h('div', { class: 'album-batch' }, controls, help(guide),
      monitor && h('p', { role: 'status', class: 'banner info' }, `Watching ${monitor.title} · ${monitor.added} added to ${current.title} · Keep People open`),
      data.missingScan && help('The scan files are missing. Restore the photo-matches folder from this computer’s backup.'),
      report && help(report),
      running() ? h('span', { class: 'album-scanning', role: 'status' }, progressText())
        : job?.stage === 'failed' ? h('p', { class: 'album-error', role: 'alert' }, job.say)
        : job?.stage === 'waiting' ? help('Waiting for the organiser to confirm the scan.') : null,
      result && !running() && h('span', { class: 'album-done' },
        `Last scan · ${result.total === 1 ? (result.matched ? '1 photo matched' : 'No match in 1 photo') : `${result.matched} of ${photos(result.total)} matched`}`,
        result.unscanned > 0 && ` · ${result.unscanned} still to scan`));
  };
  const review = (shot, focus) => shot.blocked ? sheet('On hold', () => help('Someone in this picture has withdrawn. It is no longer available to share.')) : sheet('Review photo', (close) => {
    const caption = h('textarea', { rows: 2, maxlength: 600, value: shot.caption });
    const suggested = new Set(shot.state === 'new' ? shot.names.filter((id) => focus || id !== shot.suggestion) : []);
    const chosen = new Set(shot.names.filter((id) => !suggested.has(id))), list = h('div', { class: 'album-choices' }), count = h('strong');
    const priority = (p) => chosen.has(p.id) ? 2 : suggested.has(p.id) ? 1 : 0;
    const find = search('Find a person', () => choices());
    const choices = () => {
      count.textContent = `${chosen.size} selected`;
      list.replaceChildren(...[...data.people].sort((a, b) => priority(b) - priority(a))
        .filter((p) => p.name.toLowerCase().includes(find.value.toLowerCase())).map((p) => {
          const box = input({ type: 'checkbox', checked: chosen.has(p.id), onchange: () => {
            if (box.checked) chosen.add(p.id); else chosen.delete(p.id);
            count.textContent = `${chosen.size} selected`;
          } });
          return h('div', { class: 'album-choice' }, h('label', {}, box, portrait(p), h('span', {}, p.name, suggested.has(p.id) && h('small', { class: 'album-proposed' }, 'Suggested'))),
            screen.changes && button('Shot list', () => mark(p), { kind: 'quiet' }));
        }));
    };
    choices();
    const decide = (approve) => {
      if (approve && chosen.size === 0) { note('Select the people who may receive this picture.', 'danger'); return; }
      return save(screen.reviews, { ...edit(shot), ...(screen.dismisses && { scan_seen: current.seen }), caption: caption.value.trim(), recipients: [...chosen], approve }, close, 'Review photo');
    };
    return h('div', { class: 'album-inspect' },
      h('button', { type: 'button', class: 'album-focus', 'aria-label': 'See full picture', onclick: () => show(shot, focus) }, highlighted(img(shot, false), shot, focus)),
      h('div', { class: 'album-panel' }, focus && h('strong', {}, `Checking ${data.roster.get(focus).name}`),
        row(chip(...status[shot.state]), count, shot.warning && chip(shot.warning, 'warning')), help('Check every name. Only select people who may receive the whole picture. Hold it if you are unsure.'),
        find, list, field('Caption', caption), row(primary('Approve', () => decide(true), 'check'), action('Hold', () => decide(false)))));
  }, { wide: true });
  const details = (p) => sheet(p.name, (close) => {
    const email = input({ type: 'email', value: p.email || '', maxlength: 254 });
    const change = (withdraw) => save(screen.contacts, { ...edit(p), email: withdraw ? '' : email.value.trim(), withdraw }, close, 'Change details');
    return h('div', {}, field('Email', email), help('Changing the address closes any previous link.'),
      primary('Save email', () => email.reportValidity() && change(false)),
      action('Withdraw person', () => { if (confirm('Stop matching and sharing with this person, remove their reference and close their link?')) return change(true); }));
  });
  const preview = (p) => sheet(`For ${p.name}`, (close) => {
    const box = input({ type: 'checkbox', required: true });
    const target = h('div', {}), link = async () => {
      const got = await request('link', { id: p.id, release: p.release });
      if (got) target.replaceChildren(address(got.url));
    };
    const send = async (email) => {
      if (!box.reportValidity()) return;
      if (email && !confirm(`Email this private link to ${p.email}?`)) return;
      const values = { ...edit(p), selection: p.preview, verified: true, ...(email ? { release: p.release } : {}) };
      if (await save(email ? screen.emails : screen.publishes, values, close, email ? 'Email' : 'Share')) {
        const fresh = data.roster.get(p.id);
        if (!email && fresh?.current) void preview(fresh);
      }
    };
    const download = async () => {
      if (!box.reportValidity()) return;
      const got = await request('export', {}, { ...edit(p), selection: p.preview, verified: true });
      if (!got?.download) return;
      const open = h('a', { href: api({ action: 'download', key: got.download }), download: '' });
      document.body.append(open); open.click(); open.remove();
      note('ZIP requested. Check your downloads before giving this copy to the guest.');
    };
    if (p.current && screen.publishes && data.hasAddress !== false) void link();
    const canEmail = screen.emails && p.email && !p.sent;
    return h('div', {}, row(portrait(p), h('strong', {}, p.email || (data.hasAddress === false ? p.name : 'No email')), chip(...status[p.delivery])),
      help(`${p.approved.length} approved · ${current.title}`), customerPanel(ctx, p.id, p), contactSheet(p.approved, show), target,
      p.current && help(p.sent ? 'This link has been emailed.' : p.attempting ? 'Email started, but sending is unconfirmed. Check the mailbox before trying again.' : 'Only give this link to the person above.'),
      p.preview && screen.publishes && help('A ZIP contains approved full-resolution copies. You cannot recall a downloaded copy.'),
      p.preview && check(box, data.hasAddress === false ? 'I checked the guest’s identity and permission to share these pictures.' : words.confirm), row(
        p.preview && screen.publishes && action('Download ZIP', download, { icon: 'folder', kind: data.hasAddress === false ? 'main' : 'plain' }),
        data.hasAddress !== false && p.preview && screen.publishes && !p.current && primary('Make private link', () => send(false), 'share'),
        data.hasAddress !== false && p.current && canEmail && primary('Send email', () => send(true), 'share'),
        screen.contacts && action('Edit details', () => { close(); void details(p); })));
  }, { wide: true });

  const render = (albums, failed) => {
    const create = screen.creates && action(words.create, addAlbum, { icon: 'plus' });
    const canManage = screen.library && screen.profile && screen.creates && deliveryTab?.publishes && !draft;
    const directory = canManage && screen.directory && action('Staff Directory', async () => {
      await openLibrary({ ctx, deliveryTab, directory: true, active: () => !left });
      if (!left) await load(true);
    }, { icon: 'find' });
    if (!current) {
      el.replaceChildren(h('div', { class: 'album-empty' }, icon('camera'), h('h2', {}, 'No albums yet'), help(create ? 'Start one to check people in and add pictures.' : 'An organiser can start one.'), create, directory, create && button('Try a practice event', practice), action('Refresh', () => load(true))));
      return;
    }
    const select = h('select', { 'aria-label': words.album, disabled: uploading, onchange: () => {
      if (uploading) { select.value = current.id; return; }
      clearTimeout(watching); stopFolder();
      selected.set(layout, select.value); filter = ''; query = ''; el.replaceChildren(help(say('wait'))); void load(true);
    } }, albums.map((a) => h('option', { value: a.id, selected: current.id === a.id }, a.title)));
    const head = h('header', { class: 'album-head' }, h('div', { class: 'album-title' }, select,
      h('p', { class: 'help' }, `${data.people.length} checked in · ${photos(data.shots.length)}`,
        screen.suggests && (data.latest ? ` · Latest match ${new Date(data.latest).toLocaleString()}` : ' · No scan results'))),
      row(shiftButton(ctx, 'people', current.id, (id) => {
        const shot = data.shots.find((s) => 'photo-' + s.id === id), person = data.people.find((p) => 'person-' + p.id === id);
        if (shot && reviewing) return review(shot);
        if (shot) return show(shot);
        if (person && sharing) return preview(person);
        if (person && screen.changes) return mark(person);
        if (person) { byGuest = true; query = person.name; render(albums, false); }
      }), !monitor && !draft && screen.creates && deliveryTab && app.me?.layouts?.some((l) => l.id === layoutId && l.shifts) && action('Background imports', background),
        directory, screen.creates && deliveryTab && reviewTab && action('Event dashboard', overview), create, action('Refresh', () => load(true), { kind: 'quiet' })));
    const changeMode = (guest, unmatched = false) => {
      byGuest = guest; guestState.picks.clear(); guestState.report = ''; filter = unmatched ? 'unmatched' : '';
      render(albums, failed);
    };
    const mode = (label, guest) => h('button', { type: 'button', 'aria-pressed': String(guest === byGuest), onclick: () => changeMode(guest) }, label);
    const modes = reviewing && h('div', { class: 'guest-modes', role: 'group', 'aria-label': 'Review order' }, mode('By photo', false), mode('By guest', true));
    const warning = failed ? [h('p', { class: 'banner warning' }, 'Suggestions unavailable. Check the scan in Recued.')] : [];
    if (reviewing && byGuest) {
      el.replaceChildren(head, modes, ...warning, guestReview({
        data, state: guestState, portrait, img, inspect: review, approve: approvePortraits,
        reject: screen.dismisses && ((p, shot) => save(screen.dismisses, { ...edit(shot), guest: p.id, scan_seen: current.seen }, null, 'Reject match')),
        retake: screen.changes && ((p) => mark(p, true)), byPhoto: () => changeMode(false, true),
      }));
      return;
    }
    const controls = row(
      canManage && action('People Library', async () => {
        const event = current;
        await openLibrary({ ctx, event, deliveryTab, active: () => !left && current?.id === event.id });
        if (!left) await load(true);
      }, { icon: 'folder' }),
      screen.registers && current.open && action('Add person', register, { icon: 'plus' }),
      screen.creates && current.open && data.hasAddress !== false && action(words.join, invite, { icon: 'share' }),
      screen.creates && screen.suggests && !data.cleanup?.expired && action('Scan folders', folders),
      screen.closes && current.open && action('Close check-in', () => {
        if (confirm('Stop new check-ins? Existing pictures and private links will stay available.')) return save(screen.closes, edit(current), null, 'Close check-in');
      }, { kind: 'quiet' }), !current.open && chip('Check-in closed'));
    const groups = reviewing ? ['new', 'held', 'approved'] : sharing ? ['check', 'ready', 'address', 'empty', 'shared', 'sent']
      .filter((key) => data.hasAddress !== false || ['ready', 'empty'].includes(key) || data.people.some((p) => p.delivery === key))
      : ['missing', 'again', 'pending', 'taken', 'covered'];
    const info = h('div', { class: 'album-summary ' + screen.view }), body = h('div', { class: 'album-list' });
    const state = (p) => reviewing ? p.state : sharing ? p.delivery : p.status;
    const rows = reviewing ? data.shots : data.people;
    const find = search('Search people', () => { query = find.value; paint(); });
    find.value = query;
    const paint = () => {
      const visible = rows.filter((p) => (filter === 'unmatched' ? p.state === 'new' && !p.names.length : !filter || filter === state(p))
        && (reviewing || p.name.toLowerCase().includes(query.trim().toLowerCase())));
      const sections = groups.flatMap((key) => {
        const items = visible.filter((p) => state(p) === key);
        if (items.length === 0) return [];
        const heading = h('h3', {}, ({ missing: 'Still need a photo', again: 'Retakes' })[key] ?? status[key][0], h('span', { class: 'count' }, ` · ${items.length}`));
        if (reviewing) return [heading, contactSheet(items, review)];
        return [heading, h('div', { class: 'album-rows' }, items.map((p) => {
          const label = sharing ? [p.email, `${p.approved.length} approved`].filter(Boolean).join(' · ')
            : p.status === 'missing' ? 'No match yet' : p.status === 'again' ? p.notice : p.status === 'covered' ? `${p.approved.length} approved` : p.status === 'pending' ? `${p.pending.length} suggested` : status[key][0];
          const title = h('span', { class: 'album-person' }, portrait(p), h('span', {}, h('strong', {}, p.name), help(label), p.unusable && chip('Check selfie', 'warning')));
          return h('div', { class: 'album-item' }, h('button', { type: 'button', class: 'album-who', disabled: !sharing && !screen.changes, onclick: () => sharing ? preview(p) : mark(p) }, title),
            sharing ? button('Preview', () => preview(p), { icon: 'next' })
              : screen.records && button('Take photo', () => take(p), { icon: 'camera', kind: 'quiet' }));
        }))];
      });
      const empty = filter || query ? 'No results here.' : reviewing ? 'Photos will appear here after import.' : 'Check people in to start the list.';
      body.replaceChildren(
        ...(filter === 'unmatched' ? [button('Showing unmatched photos · Show all', () => changeMode(false), { kind: 'quiet' })] : []),
        ...(sections.length ? sections : [h('div', { class: 'album-empty' }, icon('picture'), help(empty))]));
    };
    const totals = () => info.replaceChildren(...groups.map((key) => {
      const [name, tone] = status[key], count = rows.filter((p) => state(p) === key).length;
      return h('button', { type: 'button', class: `album-stat ${tone}`, 'aria-pressed': String(key === filter), onclick: () => { filter = filter === key ? '' : key; totals(); paint(); } }, h('strong', {}, count), h('span', {}, name));
    }));
    paint(); totals();
    const tools = h('div', { class: 'album-tools' }, screen.records && primary('Add photos', () => take(), 'camera'), !reviewing && rows.length > 0 && find);
    const hint = reviewing ? 'Open a picture to check its names and caption.' : sharing ? (data.hasAddress === false
      ? 'Preview a guest’s approved photos to download their ZIP.' : 'Preview each guest’s pictures to download a ZIP or share a private link.') : 'Tap a name to mark a shot taken or request a retake.';
    el.replaceChildren(head, ...(reviewing ? [modes] : []), info, ...(screen.records ? [batchTools()] : []), ...(controls.childElementCount ? [controls] : []), ...warning,
      ...(job?.groupable && !running() && data.groups.length ? [groupList({ data, img, show, identify, open: current.open, register })] : []),
      ...(tools.childElementCount ? [tools] : []), help(hint), body);
  };
  const load = async (force = false) => {
    if (left || uploading || approving) return;
    const turn = ++generation;
    clearTimeout(timer);
    try {
      if (!force && (document.hidden || document.querySelector('dialog[open]') || el.contains(document.activeElement) && document.activeElement.matches('input,select'))) return;
      const result = await ctx.look(screen.lists);
      if (!result?.albums) throw new Error('list');
      const albums = [...result.albums].reverse(), choice = albums.find((one) => one.id === selected.get(layout)) ?? albums[0];
      let got, scan, state;
      if (choice) {
        const args = { album: choice.id };
        [got, scan, state] = await Promise.all([ctx.look(screen.from, args), screen.suggests && ctx.look(screen.suggests, args),
          canScan && !draft && app.post(`./api/album?${new URLSearchParams({ layout: layoutId, album: choice.id, action: 'progress' })}`, {})]);
        if (!got) throw new Error('read');
        if (state?.asked) await ctx.settle(state, 'Save photo suggestions');
      }
      if (left || turn !== generation || uploading || (!force && document.querySelector('dialog[open]'))) return;
      const version = JSON.stringify([albums, choice, got, scan, state?.stage, state?.attached]);
      if (last === version && !force) return;
      if (current?.id !== choice?.id) { stopFolder(); job = null; report = ''; guestState = { picks: new Set() }; }
      if (current?.seen !== got?.seen) guestState.picks.clear();
      if (state?.ok) job = state;
      current = choice && { ...choice, seen: got.seen, open: got.open };
      if (current) selected.set(layout, current.id);
      data = collection(got ?? {}, scan);
      render(albums, !!screen.suggests && scan === null);
      watch();
      last = version;
    } catch (error) {
      if (left || generation !== turn) return;
      last = '';
      el.replaceChildren(h('p', { class: 'banner warning' }, 'Could not refresh. Check the connection to Recued.'), action('Try again', () => load(true)));
    } finally {
      if (!left && !draft && generation === turn) timer = setTimeout(() => void load(), 15_000);
    }
  };
  return { el, update: () => { if (!started) { started = true; void load(true); } }, leave: () => { left = true; stopFolder(); clearTimeout(timer); clearTimeout(watching); } };
};
