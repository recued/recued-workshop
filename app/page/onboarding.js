/** Owner setup shared by the guided kits. The industry supplies the choices,
 *  examples and checks, and the ordinary setup forms make the changes. */
import { button, h, icon, sheet, working } from './ui.js';
import { mappedRows, workbook } from './spreadsheet.js';
import { rehearse } from './practice.js';
import { reviewChange } from './team-setup.js';

const help = (text) => h('p', { class: 'help' }, text);
const row = (...items) => h('div', { class: 'row' }, items);
const field = (name, input) => h('label', { class: 'field' }, h('span', {}, name), input);
const confirmAction = (title, text, action) => sheet(title, (close) => h('div', { class: 'form' }, h('p', {}, text),
  row(button('Cancel', () => close(false)), button(action, () => close(true), { kind: 'main' }))));

export const businessFields = (intro, plan, changed) => {
  const description = help('');
  const presets = intro.presets.map(({ id, name, help: text }) => {
    const checked = (plan?.preset ?? intro.presets[0].id) === id;
    if (checked) description.textContent = text;
    return h('label', {}, h('input', { type: 'radio', name: 'business-plan', value: id, checked,
      onchange: () => { description.textContent = text; changed(values()); } }), name);
  });
  const options = intro.options.map(({ name, id }) => {
    const input = h('input', { type: 'checkbox', checked: plan?.options.includes(id), onchange: () => changed(values()) });
    return { id, input, label: h('label', { class: 'field check' }, input, h('span', {}, name)) };
  });
  const group = h('div', { class: 'plan-options', role: 'group', 'aria-label': 'Business type' }, presets);
  const values = () => ({ preset: group.querySelector(':checked').value, options: options.filter((o) => o.input.checked).map((o) => o.id) });
  return { fields: [group, description, ...options.map((o) => o.label)], values };
};

export const onboarding = ({ state, asked, reason, refuse, does, reveal, reload, report }) => {
  const { kit, team, people } = state, { intro } = kit;
  const roles = kit.jobs.filter((job) => job.as === 'phone');
  const jobOf = (id) => roles.find((job) => job.id === id);
  const staffSheet = { id: 'team', name: 'Staff', columns: ['Employee number', 'Name', 'Role'],
    aliases: [['employee id', 'staff id', 'id'], ['full name'], ['job']], example: ['001', 'Sam Rivera', roles[1].name],
    help: `Roles — ${roles.map((j) => j.name).join(' or ')}. Use text for employee numbers. Missing staff stay on the list. Nobody gets access from this file.` };
  const checklist = h('div', { class: 'slot', 'aria-live': 'polite' });
  let dirty = false;
  const { fields, values } = businessFields(intro, state.startPlan, () => {
    dirty = true; report({ dirty }); checklist.replaceChildren();
  });
  const inspect = async (save) => {
    if (!save && dirty) { report({ dirty }); return; }
    const plan = values();
    const same = () => {
      const current = values();
      return current.preset === plan.preset && current.options.length === plan.options.length && current.options.every((id) => plan.options.includes(id));
    };
    checklist.replaceChildren(help('Checking your settings…'));
    report({ busy: true });
    const saved = save ? await asked('/start-plan', plan) : { ok: true };
    const result = saved.ok ? await asked('/start-check', {}) : saved;
    if (!checklist.isConnected || !same()) return;
    if (saved.ok) dirty = false;
    if (!result.ok) {
      report({ problem: 'Could not check your saved settings. Try again when connected.' });
      checklist.replaceChildren(help('Check incomplete. Try again when connected.')); refuse(result); return;
    }
    const { checks, running } = result, ready = checks.filter((c) => c.ready).length;
    report({ items: checks, problem: !running ? 'Check the connection to Recued before continuing.' : undefined });
    checklist.replaceChildren(h('strong', {}, `${ready} of ${checks.length} settings ready`),
      ...(!running ? [help('The app has not connected yet. See the message at the top of setup.')] : []),
      h('div', {}, checks.map(({ name, ready, help: hint, fix }) => h('div', { class: `plan-line ${ready ? 'ok' : 'need'}` },
        icon(ready ? 'check' : 'warn'), h('div', {}, h('strong', {}, name), help(ready ? 'Ready' : hint)),
        !ready && row(button('Set up', () => reveal(fix), { 'aria-label': `Set up ${name}` }))))),
      help('Checks cover saved settings and issued codes. Test your devices and any connected services before opening.'));
    check.lastChild.textContent = 'Check again';
  };
  const check = button('Check my setup', () => working(check, () => inspect(true)), { kind: 'main' });

  /** Review all rows first. No selection is implicit, including edits. A lost
   *  connection stops the batch. A new preview checks what actually made it. */
  const spreadsheet = async (spec, initial) => {
    let saved = 0;
    const batch = crypto.getRandomValues(new Uint32Array(3)).join("-");
    await sheet(`Import · ${spec.name}`, (close) => {
      const status = h('p', { role: 'status' }), content = h('div', { class: 'form' });
      const report = (message) => { status.textContent = message; };
      const review = async (rows) => {
        content.replaceChildren();
        report('Checking the rows…');
        const preview = await asked('/start-preview', { id: spec.id, rows });
        if (!preview.ok) { report(reason(preview)); return; }
        const choices = preview.rows.map(({ label, seen, error }, i) => {
          const input = h('input', { type: 'checkbox', disabled: !!error, onchange: () => count() });
          return { input, seen, cells: rows[i], el: h('label', {}, input, h('span', {}, h('strong', {}, rows[i].join(' · ')), help(error ?? label))) };
        });
        const allowed = choices.filter((one) => one.seen);
        const chosen = () => allowed.filter((one) => one.input.checked);
        const count = () => {
          const n = chosen().length;
          report(`${n} selected · ${choices.length - allowed.length} skipped · ${choices.length} total`);
          apply.disabled = !n;
        };
        const apply = button('Save selected', () => working(apply, async () => {
          const selected = chosen();
          if (!selected.length) return;
          content.inert = true;
          if (picker) picker.inert = true;
          for (const { cells, seen } of selected) {
            if (!content.closest('dialog')?.open) break;
            report(`Saving ${saved + 1} of ${selected.length}…`);
            const result = await asked('/start-save', { id: spec.id, cells, seen, batch });
            if (!result.ok) {
              report(`${saved} saved before stopping. ${reason(result)} Reopen the import to check the latest values.`);
              content.replaceChildren(button('Close', () => close())); content.inert = false; return;
            }
            saved++;
          }
          report(`${saved} saved.${spec.id === 'team' ? ' Review Staff to grant access separately.' : ''}`);
          content.inert = false; content.replaceChildren(button('Done', () => close(), { kind: 'main' }));
        }), { kind: 'main' });
        const select = (value) => { for (const one of allowed) one.input.checked = value; count(); };
        content.replaceChildren(h('div', { class: 'sheet-rows' }, choices.map((one) => one.el)),
          row(allowed.length > 1 && button('Select available', () => select(true)), allowed.length > 1 && button('Clear selection', () => select(false)), apply));
        count();
      };
      const picker = !initial && workbook(spec, (grid) => review(mappedRows(grid, spec)), report, () => { content.replaceChildren(); report('Reading the spreadsheet…'); });
      if (initial) void review([initial]);
      return h('div', { class: 'form' }, picker, !initial && help('Up to 200 rows. Only these columns go to Workshop for review. Close to stop after the current row.'),
        status, content);
    }, { wide: true });
    if (saved) await reload(spec.id === 'team' ? 'Staff' : 'plan');
  };

  const history = () => sheet('Import history', () => {
    const list = h('div', { class: 'form' });
    const draw = async (key) => {
      const got = await asked(key ? '/start-undo' : '/start-imports', { key, confirmed: !!key });
      if (!got.ok) { list.prepend(h('p', { class: 'banner warning' }, reason(got))); return; }
      const names = [...intro.sheets, staffSheet];
      list.replaceChildren(help('Undo checks the latest values first. Changed rows and staff linked to access stay in place.'),
        ...got.imports.map((entry) => {
          const spec = names.find((s) => s.id === entry.type);
          const undo = button('Undo ' + entry.label, () => working(undo, async () => {
            if (confirm('Undo the import of ' + entry.label + '? ' + (spec?.undo ?? 'Only the unchanged row will be removed or restored.'))) await draw(entry.key);
          }));
          return row(h('strong', {}, entry.label), help([new Date(entry.at).toLocaleString(), spec?.name].join(' · ')),
            entry.done ? 'Undone' : entry.canUndo ? undo : 'No receipt');
        }));
      if (!got.imports.length) list.append(help('No imports yet.'));
    };
    void draw();
    return list;
  });

  const plan = h('section', { class: 'plan', id: 'business-setup' }, h('h2', {}, `Set up ${kit.name}`),
    help('Choose how you work. Checking remembers your choices without changing access or turning anything on.'),
    fields,
    row(check, button(intro.practice.label, () => rehearse(intro.practice))), checklist,
    h('div', {}, h('strong', {}, 'Already have a spreadsheet?'), intro.reference && help(intro.reference)),
    row([...intro.sheets, staffSheet].map((spec) => button(`Import ${spec.name.toLowerCase()}`, () => spreadsheet(spec))),
      button('Import history', history, { kind: 'quiet' })));

  const staff = () => {
    const list = h('ul', { class: 'people' }), lookup = h('input', { type: 'search', placeholder: 'Name or employee number', 'aria-label': 'Find staff', oninput: () => draw() });
    const filter = h('select', { 'aria-label': 'Show staff', onchange: () => draw() }, ['Current', 'New in 30 days', 'Without access', 'Former'].map((name) => h('option', {}, name)));
    const accountOf = (entry) => people.find((p) => p.member === entry.code);
    const add = async (entry) => {
      const cells = await sheet(entry ? 'Edit staff details' : 'Add a staff member', (close) => {
        const code = h('input', { type: 'text', maxlength: 100, value: entry?.code, disabled: !!entry });
        const name = h('input', { type: 'text', maxlength: 60, value: entry?.name });
        const role = h('select', {}, roles.map((job) => h('option', { selected: entry?.job === job.id }, job.name)));
        return h('div', { class: 'form' }, field('Employee number', code), field('Name', name), field('Role', role),
          help('Use a unique employee number. Adding to staff gives no access.'),
          row(button('Review details', () => close([code.value.trim(), name.value.trim(), role.value]), { kind: 'main' })));
      });
      if (cells) await spreadsheet(staffSheet, cells);
    };
    const member = (entry) => {
      const { name, code, job, revision, since, left } = entry, account = accountOf(entry);
      const perform = async (run, label, action, why, target = account) => {
        const approved = action === 'leave' && account
          ? await reviewChange({ state, ask: asked, person: account, leaving: true })
          : await confirmAction(`${name} · ${code}`, why, label);
        if (!approved) return;
        if (action === 'issue') await does(run, '/person', { name, job, member: { code, revision } }, () => reload('device'));
        else await does(run, '/team', { code, revision, action, confirmed: true, contract_id: target?.contract_id ?? null }, () => reload('Staff'));
      };
      const command = (label, action, why) => button(label, (event) => perform(event.currentTarget, label, action, why));
      const existing = people.filter((p) => !p.member && p.job === job);
      const link = button('Link existing access', async () => {
        const who = await sheet('Whose code belongs to this person?', (close) => h('div', { class: 'form' },
          help(`Choose only an account belonging to ${name} (${code}). This lets you turn it off when they leave.`),
          existing.map((p) => button(p.name, () => close(p)))));
        if (who) await perform(link, 'Link access', 'link', `Link the existing code for “${who.name}” to this employee? Their permissions stay the same.`, who);
      });
      return h('li', {}, h('div', { class: 'employee' }, h('strong', {}, name), help(`${code} · ${jobOf(job).name} · ${left ? 'Left' : 'Since'} ${new Date(left ?? since).toLocaleDateString()}`),
        !left && help(account ? `Access linked to ${account.name}` : 'No linked access')),
      left ? row(command('Welcome back', 'return', 'Return to current staff without reactivating any access.')) :
        row(account ? command('Unlink', 'unlink', 'This keeps their access active. Use People and screens to turn it off.') : [
          button('Edit', () => add(entry)), existing.length > 0 && link,
          command('Give access', 'issue', `Make a code for ${jobOf(job).name}? ${jobOf(job).says} Any extras already enabled for this role also apply.`)],
        command('Mark as left', 'leave', account ? `Turn off the linked code for “${account.name}” and move this person to former staff? Their past work stays in Recued.` :
          'There is no linked account. Check People and screens for any other access. Move this person to former staff?')));
    };
    const draw = () => {
      const find = lookup.value.trim().toLowerCase();
      const entries = team.filter((p) => (filter.selectedIndex === 3 ? p.left : !p.left) &&
        (filter.selectedIndex !== 1 || Date.now() - p.since < 30 * 86400_000) &&
        (filter.selectedIndex !== 2 || !accountOf(p)) && [p.name, p.code].some((v) => v.toLowerCase().includes(find)));
      list.replaceChildren(...(entries.length ? entries.map(member) : [h('li', {}, 'No matching staff.')]));
    };
    draw();
    return h('div', { class: 'form' }, help('The staff list stays in Workshop settings on this computer. Link existing codes explicitly. Check People and screens for any unlinked access.'),
      row(button('Add a staff member', () => add()), button('Import staff list', () => spreadsheet(staffSheet))),
      row(filter, lookup), list);
  };
  return { plan, staff, inspect: () => working(check, () => inspect(false)) };
};
