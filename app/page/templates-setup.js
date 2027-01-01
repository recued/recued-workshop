/** One editor for the first installation and for an owner reusing a setup.
 * No access controls, records, identities or connections go into the file. */
import { button, group, h, icon, sheet, working } from './ui.js';
import { showList, tipSwitch } from './first-steps.js';
import { appearanceFields, lookPreview } from './appearance.js';
import { photoFields, photoPlan, photoSummary } from './album-setup.js';
import { businessFields } from './onboarding.js';

const row = (...items) => h('div', { class: 'row' }, items);
const help = (...text) => h('p', { class: 'help' }, text);
const field = (name, control) => h('label', { class: 'field' }, h('span', { class: 'label' }, name), control);
const press = (name, fn, kind = 'plain') => button(name, (e) => working(e.currentTarget, fn), { kind });
const roleName = (kit, role) => role === 'owner' ? 'Owner' : kit.jobs.find((job) => job.id === role)?.name;
const describe = (kit, plan) => kit.practice ? photoSummary(plan).join(' · ') : [
  kit.intro.presets.find((p) => p.id === plan.preset)?.name,
  ...kit.intro.options.filter((o) => plan.options.includes(o.id)).map((o) => o.name),
].join(' · ');
const tasks = (kit, list) => h('ol', { class: 'template-tasks' }, list.tasks.map(({ role, text }) =>
  h('li', {}, h('strong', {}, roleName(kit, role)), h('span', {}, text))));
export const templateSummary = (kit, list, remove) => list && h('section', { class: 'plan' },
  h('h2', {}, list.name), help('These tasks are reminders. You decide separately who gets access.'),
  tasks(kit, list), remove && row(button('Remove task list', remove, { kind: 'quiet' })));

const download = (item) => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(item, null, 2) + '\n'], { type: 'application/json' }));
  const title = item.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const link = h('a', { href: url, download: [item.kit, title].filter(Boolean).join('-') + '.workshop-template.json' });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
};

export const chooseTemplate = ({ kit, plan, list, design, active, ask, reason, refuse }) => sheet('Setup templates', (close) => {
  const view = h('div', { class: 'template-view' });
  const message = h('p', { role: 'status', class: 'template-message' });
  const installed = !!active;
  let generation = 0;
  const show = (...parts) => {
    generation++;
    message.textContent = '';
    view.replaceChildren(...parts.filter(Boolean));
    const dialog = view.closest('dialog');
    if (dialog) dialog.scrollTop = 0;
  };
  const say = (text) => { message.textContent = text; message.scrollIntoView({ block: 'nearest' }); };
  const request = async (action, body = {}) => {
    const turn = ++generation;
    const got = await ask('/templates', { action, kit: kit.id, ...body });
    if (turn !== generation || !view.isConnected) return;
    if (got.ok) return got;
    if (got.why === 'closed') { close(); refuse(got); return; }
    say(reason(got));
  };
  const caution = () => help('The file includes your template name and task text. Keep personal details, passwords and private links out of both. Workshop leaves out records and access settings.');
  const gallery = async (notice) => {
    const got = await request('list');
    if (!got) return;
    const cards = (items) => h('div', { class: 'template-cards' }, items.map(({ item, id }) => {
      const entry = h('button', { type: 'button', class: 'button plain template-card', 'aria-label': 'Review ' + item.name, onclick: () => preview(item, id) },
        h('strong', {}, item.name), help(describe(kit, item.plan)), help(item.tasks.length + (item.tasks.length === 1 ? ' opening task' : ' opening tasks')), icon('next'));
      if (item.style) entry.style.setProperty('--template-accent', item.style.accent);
      return entry;
    }));
    const upload = h('input', { type: 'file', hidden: true, accept: '.json,application/json', 'aria-label': 'Template file' });
    upload.onchange = async () => {
      const file = upload.files[0];
      upload.value = '';
      if (!file) return;
      if (file.size > 16384) return say('Choose a Workshop template file no larger than 16 KB.');
      const turn = ++generation;
      let item;
      try { item = JSON.parse(await file.text()); } catch { return say('Choose a valid Workshop template file ending in .json.'); }
      if (turn === generation && view.isConnected) await preview(item);
    };
    const current = () => {
      const example = got.defaults.find((t) => describe(kit, t.plan) === describe(kit, plan));
      edit({ format: 'recued-workshop-template', version: 1, kit: kit.id, name: '', plan,
        tasks: list?.tasks ?? example?.tasks ?? [{ role: 'owner', text: '' }], style: design });
    };
    show(h('h3', {}, kit.name), help('Choose a starting point. Review or edit it before using it.'),
      row(button(installed ? 'Create from saved setup' : 'Create from current choices', current), button('Import template', () => upload.click()), upload),
      got.unreadable && help('Could not open the saved templates on this computer. Their file has been left alone.'),
      got.saved.length > 0 && group('Saved on this computer', cards(got.saved)),
      group('Starter templates', cards(got.defaults.map((item) => ({ item })))), caution());
    if (notice) say(notice);
  };
  const preview = async (template, savedId, editId) => {
    const got = await request('preview', { template, revision: active?.revision });
    if (!got) return;
    const { review, item } = got;
    const use = async () => {
      if (!installed) return close(item);
      if (await request('apply', { review })) close({ applied: true });
    };
    const remove = async () => {
      if (confirm('Remove this saved template? Your current setup will stay as it is.') &&
        await request('delete', { id: savedId, confirmed: true })) await gallery('Saved template removed.');
    };
    const save = async () => {
      if (await request('save', { review })) await gallery('Template saved on this computer.');
    };
    const replace = async () => {
      if (confirm('Replace the saved template with these changes? Your active setup will stay as it is.') &&
        await request('save', { review, replace: editId, confirmed: true })) await gallery('Saved template updated.');
    };
    show(h('h3', {}, item.name), group(kit.name,
      help('Current choices · ', describe(kit, plan)), h('strong', {}, 'Proposed · ', describe(kit, item.plan)),
      item.style ? [lookPreview(design, { ...item.style, name: design.name }),
        help('Your display name stays the same. The proposed style needs separate approval after setup.')] :
        help('Your design stays as it is.')),
    group('Opening tasks', tasks(kit, item), list && help('This will replace “', list.name, '” and its progress.')),
    help(installed ? 'Applying replaces the saved preferences and task list. Unsaved edits will be lost. You can undo this before making other changes.' :
      'Continue to Recued to review your choices. You still decide what to install.'),
    help('No staff access, customer links or automated actions are enabled by a template.'),
    row(press(installed ? 'Apply template' : 'Use template', use, 'main'),
      button('Edit template', () => edit(item, savedId ?? editId)), press('All templates', () => gallery(), 'quiet')),
    caution(), row(editId && press('Replace saved template', replace), !savedId && press(editId ? 'Save a copy' : 'Save on this computer', save),
      button('Download template', () => download(item)), savedId && press('Delete saved template', remove, 'quiet')));
  };
  const edit = (item, editId) => {
    const name = h('input', { type: 'text', maxlength: 60, value: item.name, autocomplete: 'off' });
    const selected = structuredClone(item.plan);
    const options = kit.practice ? null : businessFields(kit.intro, selected, () => {});
    const values = structuredClone(item.tasks);
    const fields = h('div', { class: 'template-fields' });
    const roles = [{ id: 'owner', name: 'Owner' }, ...kit.jobs.filter((j) => j.as === 'phone')];
    const add = button('Add task', () => { values.push({ text: '', role: 'owner' }); draw(); fields.lastChild.querySelector('input').focus(); });
    const draw = () => {
      add.disabled = values.length >= 10;
      fields.replaceChildren(...values.map((task, i) => {
        const role = h('select', { 'aria-label': 'Role for task ' + (i + 1), onchange: (e) => { task.role = e.target.value; } },
          roles.map((job) => h('option', { value: job.id, selected: job.id === task.role }, job.name)));
        const text = h('input', { type: 'text', maxlength: 160, value: task.text, autocomplete: 'off', oninput: (e) => { task.text = e.target.value; } });
        return h('div', { class: 'template-task' }, field('Task ' + (i + 1), text), row(role,
          i > 0 && button('Move up', () => { values.splice(i - 1, 0, values.splice(i, 1)[0]); draw(); }, { kind: 'quiet', 'aria-label': 'Move task ' + (i + 1) + ' up' }),
          values.length > 1 && button('Remove', () => { values.splice(i, 1); draw(); }, { kind: 'quiet', 'aria-label': 'Remove task ' + (i + 1) })));
      }));
    };
    draw();
    const editor = appearanceFields(design, item.style, undefined, { styleOnly: true });
    const include = h('input', { type: 'checkbox', checked: !!item.style });
    const style = h('div', { class: 'template-style', hidden: !include.checked }, editor.fields);
    include.onchange = () => { style.hidden = !include.checked; };
    const check = () => {
      const { accent, corners, font, spacing } = editor.value();
      return preview({ format: item.format, version: item.version, kit: kit.id, name: name.value,
        plan: options ? options.values() : selected, tasks: values, ...(include.checked && { style: { accent, corners, font, spacing } }) }, undefined, editId);
    };
    // Give the radios a form of their own so editing a template cannot
    // change choices in the page behind the dialog.
    show(h('form', { class: 'form', onsubmit: (e) => e.preventDefault() },
      field('Template name', name), caution(), group(kit.name, options?.fields ?? photoFields(selected)),
      group('Opening tasks', fields, row(add)),
      h('label', { class: 'field check' }, include, h('span', {}, 'Include colours and style')), style,
      row(press('Preview template', check, 'main'), press('Cancel', () => gallery()))));
  };
  void gallery();
  return h('div', {}, view, message);
}, { wide: true });

export const templateTools = ({ state, ask, reason, refuse, load }) => {
  const { kit } = state;
  const box = h('div', { class: 'template-tools' });
  let info = state.templates;
  const open = async () => {
    // Preferences may have been saved in the checklist without a page reload.
    const latest = await ask('');
    if (!latest.ok) { refuse(latest); return; }
    if (!latest.templates || latest.kit.id !== kit.id) return load();
    info = latest.templates;
    draw();
    const plan = kit.practice ? photoPlan(latest.guide.choices) : latest.startPlan ?? { preset: kit.intro.presets[0].id, options: [] };
    const result = await chooseTemplate({ kit, plan, list: info.checklist, active: info, ask, refuse, reason,
      design: { ...latest.design, ...latest.pendingLook } });
    if (result?.applied) await load();
  };
  let saving = false;
  const change = async (action, extras = {}) => {
    if (saving) return;
    saving = true;
    const result = await ask('/templates', { action, kit: kit.id, revision: info.revision, ...extras });
    if (!result.ok) {
      // Show the actual list again if another setup page changed it.
      if (result.why === 'said') {
        const latest = await ask('');
        if (latest.templates && latest.kit.id === kit.id) info = latest.templates;
      }
      saving = false;
      refuse(result);
      draw(true);
      return;
    }
    saving = false;
    if (result.active) { info = result.active; draw(true); }
    else await load();
  };
  const draw = (opened = false) => {
    const { checklist, undo } = info;
    const controls = row(press('Setup templates', open), undo && press('Undo template', async () => {
      if (confirm('Restore the previous setup preferences, proposed style and opening tasks?')) await change('undo');
    }, 'quiet'));
    box.replaceChildren(controls);
    if (!checklist) return;
    const { name, tasks, done } = checklist;
    const items = tasks.map(({ text, role }, index) => {
      const input = h('input', { type: 'checkbox', checked: done.includes(index), onchange: () => {
        for (const item of items) item.querySelector('input').disabled = true;
        void change('task', { index, done: input.checked });
      } });
      return h('label', { class: 'field check' }, input, h('span', {}, h('strong', {}, roleName(kit, role) + ' · '), text));
    });
    const remove = press('Remove task list', async () => {
      if (confirm('Remove this list and its progress? Your preferences and staff access will stay the same.')) await change('remove', { confirmed: true });
    }, 'quiet');
    const list = h('details', { class: 'day-fold', open: opened || undo }, h('summary', {}, name + ' · ' + done.length + ' of ' + tasks.length + ' tasks done'),
      h('div', { class: 'day-help' }, help('Mark these tasks yourself. Run Check readiness separately to test the actual settings and access.'),
        items, row(remove)));
    const next = tasks.findIndex((_, index) => !done.includes(index));
    if (next !== -1) box.append(tipSwitch('setup', hide => h('div', { class: 'day-help', role: 'status' },
      h('strong', {}, 'Up next · ' + roleName(kit, tasks[next].role)), h('p', {}, tasks[next].text),
      row(button('Open first-day list', () => showList(list)), hide))));
    box.append(list);
  };
  draw();
  return box;
};
