/** Only projected contact fields come here. A choice is explicit, even when
 * a phone, email or name matches exactly. Original documents stay untouched. */
import { newTap } from '../fields.js';
import { button, h, note, sheet, working } from '../ui.js';

const specOf = ctx => !ctx.preview && ctx.app.me?.layouts?.find(one => one.id === ctx.layoutId)?.customers;
const row = (...nodes) => h('div', { class: 'row' }, nodes);
const help = text => h('p', { class: 'help' }, text);
const primary = (name, click) => button(name, click, { kind: 'main' });
const describe = data => [data.name, data.mobile, data.email].filter(Boolean).join(' · ');
const call = value => value && /^\+?[\d\s().-]+$/.test(value) ?
  h('a', { href: 'tel:' + value.replace(/[^\d+]/g, '') }, value) : value;
const write = value => value && /^[^\s@,;:?<>]+@[^\s@,;:?<>]+$/.test(value) ?
  h('a', { href: 'mailto:' + encodeURIComponent(value).replace('%40', '@') }, value) : value;
const status = () => h('p', { class: 'help', role: 'status' });
const project = (fields, values) => Object.fromEntries(Object.entries(fields).map(([key, name]) => [key, String(values[name] ?? '').trim()]));
const fill = (fields, card) => Object.fromEntries(Object.entries(fields).map(([key, name]) => [name, card[key] ?? '']));

async function request(ctx, body) {
  const result = await ctx.app.post('/api/customers', { layout: ctx.layoutId, ...body });
  if (!result.ok) throw new Error(result.asked ? 'Waiting for approval. Check again before retrying.' : result.say || ctx.app.reason(result.why));
  return result;
}

const link = (ctx, id, seen, customer, tap) => request(ctx, { action: 'link', tap, id, seen,
  customer: customer?.id ?? '', revision: customer?.revision ?? 0 });

// Never infer "new" from one page. Only a completed comparison offers creation.
export async function findCustomers(fetchPage, progress, active) {
  let cursor = '', count = 0, matched = 0;
  const seen = new Set(), rows = [];
  do {
    if (!active()) return null;
    if (seen.has(cursor)) throw new Error('Search stopped. Reopen the customer list and try again.');
    seen.add(cursor);
    const page = await fetchPage(cursor);
    count += page.count;
    matched += page.matches.length;
    rows.push(...page.matches.slice(0, 30 - rows.length));
    cursor = page.cursor;
    progress(count);
  } while (cursor);
  return { matched, rows };
}

function choose(ctx, original, item) {
  const who = ctx.app.me.id;
  let saving = false, generation = 0;
  return sheet('Shared customers', close => {
    const area = h('div', { class: 'form' }), message = status();
    const here = () => area.isConnected && ctx.app.me?.id === who;
    const render = (...content) => {
      generation++;
      area.replaceChildren(...content.filter(Boolean));
      message.textContent = '';
    };
    const save = (label, task) => {
      const submit = primary(label, () => working(submit, async () => {
        if (!here() || saving) return;
        saving = true;
        area.inert = true;
        message.textContent = 'Saving…';
        try { close(await task()); } catch (error) { message.textContent = error.message; }
        finally { area.inert = false; saving = false; }
      }));
      return submit;
    };
    const confirm = (card, back) => {
      const tap = newTap();
      render(h('h3', {}, 'Check this customer'), h('p', {}, describe(card)),
        item ? help('Only the link changes. Original details and access stay the same.') :
          help('Use these details on this form. Saving the form will link the customer.'),
        row(save(item ? 'Link customer' : 'Use customer', async () => {
          if (item) await link(ctx, item.id, item.seen, card, tap);
          return card;
        }), button('Back', back)));
    };
    const add = data => {
      const inputs = {};
      const field = (key, name, type, maxlength) => {
        const input = h('input', { type, maxlength, value: data[key] || '', required: key === 'name', autocomplete: 'off' });
        inputs[key] = input;
        return h('label', { class: 'field' }, h('span', { class: 'label' }, name), input);
      };
      render(h('h3', {}, 'New shared customer'), field('name', 'Customer name', 'text', 256),
        field('mobile', 'Mobile', 'tel', 80), field('email', 'Email', 'email', 254),
        help('Check the directory for possible duplicates before adding this customer.'),
        row(primary('Check for matches', () => {
          if (!Object.values(inputs).every(input => input.reportValidity())) return;
          const draft = Object.fromEntries(Object.entries(inputs).map(([key, input]) => [key, input.value.trim()]));
          if (!draft.name) { message.textContent = 'Enter a name.'; return; }
          void search({ action: 'compare', ...draft }, draft);
        }), button('Back to search', home)));
    };
    const search = async (body, draft) => {
      const back = () => draft ? add(draft) : home();
      render(help('Looking for shared customers…'), button('Cancel search', back));
      const sequence = generation;
      const active = () => sequence === generation && here();
      try {
        const result = await findCustomers(cursor => request(ctx, { ...body, cursor }),
          count => { if (active()) message.textContent = count + ' contacts checked'; }, active);
        if (!active() || !result) return;
        const { rows, matched } = result;
        const tap = newTap();
        const review = () => render(
          draft && h('p', {}, 'Proposed customer · ' + describe(draft)),
          h('h3', {}, !matched ? 'No matches found' : body.action === 'compare' ?
            (matched === 1 ? '1 possible match' : matched + ' possible matches') : matched + ' found'),
          matched > rows.length && help('Showing the first 30. Search by email or mobile to narrow the list.'),
          matched && body.action === 'compare' && help('A shared name or number can belong to different people. Select only after checking.'),
          ...rows.map(card => h('div', { class: 'customer-choice' }, h('strong', {}, card.name),
            help([card.mobile, card.email].filter(Boolean).join(' · ') || 'No contact details'),
            card.reasons && help('Matches on ' + card.reasons.join(', ')), button('Review ' + card.name, () => confirm(card, review)))),
          draft && help('Creating adds a contact immediately. It keeps every existing record unchanged.'),
          row(draft && save(matched ? 'Create a separate customer' : 'Create customer', async () => {
            const { customer } = await request(ctx, { action: 'create', ...draft, tap });
            if (item) {
              try { await link(ctx, item.id, item.seen, customer, tap); }
              catch { throw new Error('Customer created. Reopen the record and choose that customer to check the link.'); }
            }
            return customer;
          }), !draft && button('New customer', () => add(original)), button(draft ? 'Edit details' : 'Search again', back)));
        review();
      } catch (error) {
        if (active()) { render(button('Try again', () => search(body, draft)), button('Back', back)); message.textContent = error.message; }
      }
    };
    const query = h('input', { type: 'search', 'aria-label': 'Name, mobile or email', placeholder: 'Name, mobile or email', maxlength: 256, autocomplete: 'off' });
    const home = () => {
      const find = () => {
        if (query.value.trim()) void search({ action: 'find', query: query.value.trim() });
        else { query.focus(); message.textContent = 'Enter a name, mobile or email.'; }
      };
      query.onkeydown = event => { if (event.key === 'Enter') { event.preventDefault(); find(); } };
      render(query, row(primary('Search customers', find), button('New customer', () => add(original))),
        describe(original) && button('Compare with these details', () => search({ action: 'compare', ...original })));
    };
    home();
    return h('div', { class: 'form customer-picker' }, describe(original) && help('Current details · ' + describe(original)), area, message);
  }, { canDismiss: () => !saving });
}

/** A form's selection belongs to its draft. Replacing the name, phone or
 * email drops the selection instead of linking an unrelated person. */
export function customerForm(ctx, fields, changed) {
  const spec = specOf(ctx);
  if (!spec?.forms?.includes(ctx.screen.id) || !Object.values(spec.fields).every(name => fields.names.includes(name))) return;
  const el = h('div', { class: 'customer-picker' });
  let selected;
  const draw = () => {
    el.replaceChildren(row(button(selected ? 'Change customer' : 'Find shared customer', async () => {
      const customer = await choose(ctx, project(spec.fields, fields.typed()));
      if (!customer || !el.isConnected) return;
      fields.put(fill(spec.fields, customer));
      selected = { id: customer.id, revision: customer.revision };
      draw(); changed();
    }), selected && button('Use without linking', () => { selected = null; draw(); changed(); }, { kind: 'quiet' })));
    if (selected) el.append(help('This customer will be linked when you save. Changing the contact details clears the link.'));
  };
  draw();
  return { el, choice: () => selected, restore(value) { selected = value; draw(); },
    edited(name) {
      if (!selected || (name && !Object.values(spec.fields).includes(name))) return;
      selected = null; draw();
    },
    async saved(id, choice, tap) {
      if (!choice) return;
      try { await link(ctx, id, -1, choice, tap); }
      catch { note('Saved. The customer link was not confirmed. Open Shared customer to review it.', 'danger'); }
    },
  };
}

export function customerPanel(ctx, id, data) {
  const spec = specOf(ctx);
  if (!spec?.pages?.includes(ctx.screen.id) || !id) return null;
  const box = h('div', { class: 'customer-choice' }), here = () => box.isConnected;
  const load = async () => {
    box.replaceChildren(help('Checking customer…'));
    try {
      const current = await request(ctx, { action: 'current', id });
      if (!here()) return;
      const card = current.customer, tap = newTap(), original = project(spec.fields, data);
      const differs = card && Object.keys(original).some(key => original[key] !== (card[key] || '').trim());
      const select = async () => {
        if (await choose(ctx, original, { id, seen: current.seen })) await load();
      };
      const remove = async () => {
        if (!confirm('Remove this link? The customer and original details will stay in place.')) return;
        try { await link(ctx, id, current.seen, null, tap); await load(); }
        catch (error) { note(error.message, 'danger'); await load(); }
      };
      box.replaceChildren(h('strong', {}, 'Shared customer'),
        card ? row(h('span', {}, card.name), call(card.mobile), write(card.email)) :
          help(current.linked ? 'Customer unavailable or merged. Review this link.' : 'No customer linked.'),
        ...(differs ? [help('The saved details differ from this contact. Check the recipient before sending anything.')] : []),
        ...(spec.note ? [help(spec.note)] : []),
        row(button(current.linked ? 'Change customer' : 'Link customer', select), current.linked && button('Unlink', remove),
          button('Refresh customer', load, { kind: 'quiet' })));
    } catch (error) { box.replaceChildren(help(error.message), button('Retry customer lookup', load)); }
  };
  box.append(button('Shared customer', load));
  return box;
}
