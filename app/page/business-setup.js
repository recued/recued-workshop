/** Business settings edit a draft. The review always compares with the
 * published version, including when the owner returns on a different day. */
import { button, h, note, sheet } from './ui.js';

const help = text => h('p', { class: 'help' }, text);
const row = (...items) => h('div', { class: 'row' }, items);
const link = (text, href) => h('a', { class: 'button plain', target: '_blank', rel: 'noopener noreferrer', href }, text);
const main = { kind: 'main' };
const steps = ['Names', 'Forms', 'Workflow', 'Review'];
const tips = {
  Names: 'Use the words your team knows. Screen names change in staff navigation. Everyday words may also appear on customer pages.',
  Forms: 'Rename fields or require extra details when staff enter something new. The usual checks stay in place. Imports and existing records are unaffected.',
  Workflow: 'Choose where staff start and when to ask them to confirm. Saved places and direct links still open first. Staff only see screens they can already use.',
};
const display = (f, value, values) => {
  if (f.key === 'first' && value && values?.[value + '.name']) return values[value + '.name'];
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return f.options?.find(([id]) => id === value)?.[1] ?? value;
};

export async function businessSettings({ asked, reason, refuse, load, reveal }) {
  let saved = await asked('/business');
  if (!saved.ok) {
    if (!['draft_waits', 'layout'].includes(saved.why)) return refuse(saved);
    const go = await sheet('Business settings', close => h('div', {}, h('p', {}, reason(saved)),
      row(button('Open Words, stages and lists', () => close(true)), button('Cancel', () => close()))));
    if (go) reveal('Words, stages and lists');
    return;
  }
  let values, sending, refresh = false;
  const valueOf = f => values[f.key];
  const dirty = () => saved.fields.some(f => valueOf(f) !== (saved.edits[f.key] ?? f.value));
  const canDismiss = () => !sending && (!dirty() || confirm('Leave without saving these edits? Any previously saved draft will still be available.'));
  await sheet('Business settings', close => {
    const pane = h('div', { class: 'biz' }), nav = h('nav', { class: 'row', 'aria-label': 'Business settings' });
    const card = h('div', { class: 'biz-body' }), actions = h('div', { class: 'row biz-actions' });
    const status = h('p', { role: 'status', class: 'biz-status' }), summary = h('strong', { class: 'biz-count' });
    const draftLink = link('Preview saved screens', '/#/draft/' + encodeURIComponent(saved.layout));
    let page;
    const labelOf = f => f.pair && values[f.pair] ? 'Require “' + values[f.pair] + '”' :
      f.section === 'Workflow' && values[f.titleKey] || f.label;
    const differences = () => saved.fields.filter(f => f.value !== valueOf(f));
    const tell = (text = '', bad = false) => {
      status.textContent = text; status.className = text ? 'banner ' + (bad ? 'warning' : 'info') : 'biz-status';
    };
    const count = () => {
      const n = differences().length;
      summary.textContent = n + (n === 1 ? ' change' : ' changes') + (dirty() ? ' · Unsaved' : saved.draft ? ' · Saved draft' : ' · Published settings');
    };
    const open = () => {
      values = Object.fromEntries(saved.fields.map(f => [f.key, saved.edits[f.key] ?? f.value]));
      show(saved.draft ? 'Review' : 'Names');
    };
    const submit = action => {
      if (sending || (action === 'publish' && dirty())) return;
      if (action === 'drop' && !confirm('Discard this draft and any unsaved edits? Published settings stay as they are.')) return;
      if (action === 'publish' && !confirm('Publish these changes for everyone using this layout?')) return;
      const edits = action === 'save' ? Object.fromEntries(differences().map(f => [f.key, valueOf(f)])) : undefined;
      pane.inert = true;
      tell(action === 'save' ? 'Saving your draft…' : action === 'drop' ? 'Discarding the draft…' : 'Publishing settings…');
      sending = asked('/business', { action, version: saved.version, edits }).then(got => {
        if (!got.ok) { tell(reason(got), true); status.scrollIntoView({ block: 'nearest' }); return; }
        refresh = true;
        if (action !== 'save') {
          close(); note(action === 'publish' ? 'Published. Screens update within a minute.' : 'Draft discarded.', 'success');
        } else {
          saved = got;
          open();
          tell('Draft saved in Recued. Review it now or reopen Business settings later.');
        }
      }).finally(() => { pane.inert = false; sending = undefined; });
    };
    const review = () => {
      const diff = differences();
      const ready = saved.draft && !dirty();
      const body = h('div', { class: 'biz-stack' }, h('h3', {}, 'Changes for ' + saved.title),
        help(!diff.length ? 'Choose a setting to change. There is nothing to publish yet.' :
          ready ? 'Preview the saved screens with sample data in a paired browser. Publish when you are ready.' :
            'Check what will change. Saving a draft leaves the current screens in use.'),
        diff.map(f => h('div', { class: 'biz-diff' },
          h('div', {}, help(f.group), h('strong', {}, labelOf(f))),
          h('span', {}, display(f, f.value)), h('span', { 'aria-hidden': 'true' }, '→'), h('strong', {}, display(f, valueOf(f), values)))),
        diff.length > 0 && help('Record IDs, history, permissions and automations stay the same. Changes apply to everyone using this layout in Recued.'));
      actions.replaceChildren(button('Edit settings', () => show('Names')));
      if (saved.draft) actions.append(button('Discard draft', () => submit('drop'), { kind: 'quiet' }));
      if (ready) actions.append(draftLink, button('Publish changes', () => submit('publish'), main));
      else if (diff.length) actions.append(button(saved.draft ? 'Update draft' : 'Save draft', () => submit('save'), main));
      return body;
    };
    const editor = section => {
      const fields = saved.fields.filter(f => f.section === section);
      const preview = h('aside', { class: 'biz-preview', 'aria-label': 'Settings preview' });
      const sections = [...new Set(fields.map(f => f.group))];
      const titleOf = group => {
        const key = section === 'Forms' && fields.find(f => f.group === group && f.titleKey)?.titleKey;
        return key && values[key] || group;
      };
      const controls = h('div', { class: 'biz-stack' });
      const draw = () => {
        count();
        const changed = differences().filter(f => f.section === section);
        preview.replaceChildren(h('h3', {}, section === 'Forms' ? 'Staff form preview' : 'Your changes'));
        if (section === 'Forms') {
          const current = sections[Number(picker.value)];
          const rows = fields.filter(f => f.group === current);
          preview.append(h('strong', {}, titleOf(current)),
            ...rows.filter(f => f.form).map(f => h('div', { class: 'biz-sample' }, valueOf(f) || f.label,
              rows.some(other => other.pair === f.key && valueOf(other)) && h('small', {}, 'Required'))),
            help('Sample labels only. Extra requirements are marked.'));
        } else if (changed.length) {
          for (const f of changed) preview.append(h('div', {}, help(labelOf(f)), h('strong', {}, display(f, valueOf(f), values))));
        } else preview.append(help('Changes in this section will appear here before you save.'));
      };
      const update = (f, value) => { values[f.key] = value; tell(); draw(); };
      const field = f => {
        const check = typeof f.base === 'boolean';
        const option = ([id, name]) => h('option', { value: id, selected: id === valueOf(f) },
          f.key === 'first' && id ? values[id + '.name'] || name : name);
        const label = f.pair ? 'Require this field' : labelOf(f);
        const input = f.options ? h('select', { onchange: () => update(f, input.value) }, f.options.map(option)) :
          check ? h('input', { type: 'checkbox', checked: valueOf(f), onchange: () => update(f, input.checked) }) :
            h('input', { type: 'text', required: true, maxlength: 60, value: valueOf(f), autocomplete: 'off', oninput: () => update(f, input.value.trim()) });
        if (check) return h('label', { class: 'biz-check' }, input, label, f.pair && h('span', { class: 'biz-sr' }, ' · ' + f.label));
        return h('label', { class: 'field' }, h('span', { class: 'label' }, label), input);
      };
      const picker = h('select', { 'aria-label': 'Which staff form', onchange: () => { groups(); draw(); } },
        sections.map((name, i) => h('option', { value: String(i) }, titleOf(name))));
      const groups = () => {
        const forms = section === 'Forms';
        const visible = forms ? [sections[Number(picker.value)]] : sections;
        controls.replaceChildren(...visible.map(group => h('section', { class: 'biz-stack' }, h('h3', {}, titleOf(group)),
          group === 'Stage names' && help('Rename the steps. Their order, actions and reporting stay the same.'),
          group === 'Double-check before saving' && help('Tick a form to ask for confirmation before staff submit it.'),
          h('div', { class: 'biz-fields' }, fields.filter(f => f.group === group && !f.pair).map(f => {
            const pair = fields.find(other => other.pair === f.key);
            return h('div', {}, field(f), pair && field(pair));
          })))));
      };
      groups(); draw();
      const reset = button('Use app defaults', () => {
        if (!confirm('Restore the original choices in ' + section + '? Review and save a draft to keep them.')) return;
        for (const f of fields) values[f.key] = f.base;
        show(page);
      }, { kind: 'quiet' });
      actions.replaceChildren(reset, button('Review changes', () => show('Review'), main));
      const office = saved.office && '/#/' + encodeURIComponent(saved.layout) + '/' + encodeURIComponent(saved.office);
      return h('div', { class: 'biz-stack' }, help(tips[section]),
        section === 'Forms' && sections.length > 1 && h('label', { class: 'field' }, 'Which staff form', picker),
        h('div', { class: 'biz-columns' }, controls, preview),
        office && section !== 'Workflow' && h('div', {}, help('For register-wide terms, job stages and custom fields, open the staff app as a manager. These changes are saved separately.'),
          row(link('Business terms', office + '?customize=terms'), link('Custom fields', office + '?customize=fields'))));
    };
    function show(section) {
      page = section;
      tell(); count();
      nav.replaceChildren(...steps.map(step => button(step, () => show(step), {
        kind: page === step ? 'main' : 'plain', 'aria-current': page === step ? 'step' : null,
      })));
      card.replaceChildren(section === 'Review' ? review() : editor(section));
      pane.closest('dialog')?.scrollTo(0, 0);
    }
    pane.append(h('div', { class: 'row biz-nav' }, nav, summary), status, card, actions);
    open();
    return pane;
  }, { wide: true, canDismiss });
  await sending;
  if (refresh) await load();
}
