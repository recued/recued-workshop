/** Local owner editor. The starter gallery, drafts, pricing choices and role
 * lists are never available from the remote staff listener. */
import { button, h, sheet } from './ui.js';
import { blockTypes, documentDesign, dueField, financialDraft, pricingBlock, resolveDocument, takesAnswer } from './document-model.js';
import { documentPaper, printDocument } from './document-paper.js';
import { documentHistory } from './document-history.js';
import { approvalRequests } from './document-requests.js';
import { calculatePrice } from './pricing.js';

const stack = (...children) => h('div', { class: 'doc-stack' }, children);
const row = (...children) => h('div', { class: 'row' }, children);
const split = (...children) => h('div', { class: 'wm-split' }, children);
const panel = (...children) => h('section', { class: 'wm-panel wm-details doc-stack' }, children);
const pair = (...children) => h('div', { class: 'price-pair' }, children);
const title = label => h('h3', {}, label);
const help = text => h('p', { class: 'help' }, text);
const warning = text => h('p', { class: 'banner warning', role: 'alert' }, text);
const chip = text => h('span', { class: 'chip' }, text);
const main = { kind: 'main' }, quiet = { kind: 'quiet' };
const field = (label, input) => {
  input.setAttribute('aria-label', label);
  return h('label', { class: 'field' }, h('span', { class: 'label' }, label), input);
};
const select = (label, choices, current, pick) => field(label, h('select', { onchange: e => pick(e.target.value) },
  choices.map(([value, name]) => h('option', { value, selected: current === value }, name))));
const tick = (label, checked, change) => h('label', { class: 'row' },
  h('input', { type: 'checkbox', checked, onchange: e => change(e.target.checked) }), h('span', {}, label));
const rolesFor = (view, ids) => view.apps.flatMap(app =>
  app.roles.filter(r => ids.includes(r.id)).map(r => app.name + ' · ' + r.name));
const available = (view, design) => {
  const items = pricingBlock(design);
  return view.rates.filter(r => items && (!items.pricing || items.pricing === r.id));
};

function example(view, design, rate) {
  const answers = {};
  for (const b of design.blocks) {
    if (!takesAnswer(b.type)) continue;
    answers[b.id] = { date: view.today, number: '2', choice: b.options?.[0],
      customer: 'Jamie Lee\n24 Cedar Lane', short: 'Example answer', long: 'Example details filled in by your team.' }[b.type];
  }
  let calculation;
  if (pricingBlock(design)) {
    const profile = rate?.profile ?? { name: 'Sample prices', currency: 'USD', mode: 'added', taxes: [], rules: [],
      categories: [{ id: 'general', name: 'General' }] };
    const lines = [{ name: 'Standard service', price: '80', quantity: '1' }, { name: 'Materials', price: '20', quantity: '2' }]
      .map((item, i) => ({ ...item, category: (profile.categories[i] ?? profile.categories[0]).id }));
    calculation = { result: calculatePrice(profile, lines), summary: { number: rate?.number ?? 0 } };
  }
  return resolveDocument(design, { answers, date: view.today, reference: 'REF-1042' }, calculation);
}

function editor(view, submit, back, entry, source) {
  const design = structuredClone(source.design), roles = new Set(source.roles);
  const issuers = new Set(source.issuers);
  let recordPayments = !!source.recordPayments, ownerReview = !!source.ownerReview, customerReview = !!source.customerReview;
  const root = stack(), output = stack(), alert = stack();
  const expanded = new Set(['basic']);
  let sampleId, addType = 'short';
  const issue = message => {
    alert.replaceChildren(warning(message));
    alert.scrollIntoView({ block: 'nearest' });
  };
  const preview = () => {
    alert.replaceChildren();
    try {
      const valid = documentDesign(design), rates = available(view, valid);
      const rate = rates.find(r => r.id === sampleId) ?? rates[0];
      const doc = example(view, valid, rate);
      const pick = pricingBlock(valid) && (rate ?
        select('Sample pricing', rates.map(r => [r.id, r.profile.name + ' · v' + r.number]), rate.id,
          id => { sampleId = id; preview(); }) : help('Showing sample amounts. Publish a pricing profile before sharing this design.'));
      output.replaceChildren(...[pick, h('div', { class: 'paper-preview' }, documentPaper(doc, true)),
        help('Fictional customer and sample answers. Check the page size and breaks before printing.'),
        row(button('Print sample', async () => {
          try { await printDocument(doc, true); } catch { issue('Check the business logo and printer settings.'); }
        }), button('Back to design', () => root.scrollIntoView(), quiet))].filter(Boolean));
      return valid;
    } catch (e) { output.replaceChildren(warning(e.message)); }
  };
  const text = (label, object, key, maxlength = 80, multiline = false) => field(label,
    h(multiline ? 'textarea' : 'input', { ...(!multiline && { type: 'text' }), value: object[key] ?? '', maxlength,
      oninput: e => {
        object[key] = e.target.value;
        if (key === 'label') root.querySelector('[data-heading="' + object.id + '"]').textContent = object.label || blockTypes[object.type];
        if (key === 'label' && object.type === 'date' && design.kind === 'invoice') {
          const option = root.querySelector('[aria-label="Due date field"] option[value="' + object.id + '"]');
          if (option) option.textContent = object.label || blockTypes.date;
        }
        preview();
      } }));
  const fold = (id, caption, ...children) => h('details', { class: 'doc-fold', open: expanded.has(id),
    ontoggle: e => {
      if (e.target.isConnected) {
        if (e.target.open) expanded.add(id);
        else expanded.delete(id);
      }
    } }, h('summary', {}, caption), stack(children));
  function add() {
    const type = addType;
    if (type === 'items' && pricingBlock(design)) { issue('There is already a priced items section.'); return; }
    let label = blockTypes[type];
    for (let n = 2; design.blocks.some(b => b.label === label); n++) label = blockTypes[type] + ' ' + n;
    const b = { id: 's' + crypto.getRandomValues(new Uint32Array(2)).join('-'), type, label };
    if (type === 'choice') b.options = ['Yes', 'No'];
    if (type === 'note') b.text = '';
    if (type === 'items') b.pricing = '';
    design.blocks.push(b);
    expanded.add(b.id);
    render();
    const box = root.querySelector('[data-heading="' + b.id + '"]').closest('details');
    box.querySelector('input').focus();
    box.scrollIntoView({ block: 'nearest' });
  }
  function section(b, i) {
    const move = offset => {
      design.blocks.splice(i, 1);
      if (!offset && b.id === design.dueField) design.dueField = '';
      if (offset) design.blocks.splice(i + offset, 0, b);
      render();
    };
    const action = (name, offset) => button(name, () => move(offset), { ...quiet, 'aria-label': name + ' · ' + b.label });
    const rates = view.rates.map(r => [r.id, r.profile.name + ' · ' + r.profile.currency]);
    if (b.pricing && !rates.some(([id]) => id === b.pricing)) rates.push([b.pricing, 'Unavailable profile']);
    return fold(b.id, h('span', {}, h('span', { data: { heading: b.id } }, b.label),
      h('small', {}, ' · ' + blockTypes[b.type])),
      text('Section label', b, 'label'),
      b.type === 'items' && stack(select('Use pricing', [['', 'Any profile available to staff'], ...rates], b.pricing,
        id => { b.pricing = id; preview(); }),
      help('Staff need their own access to Pricing rules. The current rates are checked for each preview.')),
      b.type === 'note' && text('Text to print', b, 'text', 3000, true),
      b.type === 'choice' && field('Choices, one per line', h('textarea', { value: b.options.join('\n'), maxlength: 2430,
        oninput: e => { b.options = e.target.value.split('\n').map(s => s.trim()).filter(Boolean); preview(); } })),
      takesAnswer(b.type) && tick('Required', b.required, value => { b.required = value; preview(); }),
      b.type === 'signature' && help('Leaves space to sign by hand.'),
      row(i > 0 && action('Move up', -1), i < design.blocks.length - 1 && action('Move down', 1),
        !(b.type === 'items' && financialDraft(design.kind)) && action('Remove', 0)));
  }
  const branding = () => {
    const brand = design.brand;
    return fold('business', 'Business details and logo',
      help('Only details you put here will print. Copying your business profile takes a snapshot that you can edit.'),
      view.business && row(button('Use business profile', () => {
        const { accent, ...details } = view.business;
        design.accent = accent; design.brand = details; expanded.add('business'); render();
      })),
      text('Business name', brand, 'name'), text('Business address', brand, 'address', 240, true),
      pair(text('Business email', brand, 'email', 254), text('Business phone', brand, 'phone', 50)),
      brand.logo && row(button('Remove logo', () => { brand.logo = ''; render(); }, quiet)));
  };
  async function save(publish) {
    let valid;
    try { valid = documentDesign(design); } catch (e) { issue(e.message); return; }
    const selected = [...roles];
    if (publish) {
      if (!valid.blocks.length) { issue('Add a section before publishing.'); return; }
      if (!selected.length) { issue('Choose at least one staff role.'); return; }
      const rates = available(view, valid), items = pricingBlock(valid);
      const missing = items && selected.filter(role => !rates.some(rate => rate.roles.includes(role)));
      if (missing?.length) { issue('First share pricing with ' + rolesFor(view, missing).join(', ') + '.'); return; }
      const approved = await sheet('Publish document design?', close => stack(title(valid.name),
        help('These staff can prepare and print this design.'),
        rolesFor(view, selected).map(label => h('strong', {}, label)),
        issuers.size > 0 && stack(title(ownerReview ? 'Must ask the owner before issuing' : 'Can also issue numbered copies'),
          rolesFor(view, [...issuers]).map(label => h('strong', {}, label)),
          recordPayments && help('These staff can record payments on their own invoices.'),
          customerReview && help('These staff can also create private customer review links.'),
          help('These staff can open their own issued copies. Review Numbering before the first issue.')),
        items && help(items.pricing ? 'Current prices from ' + rates[0].profile.name : 'Staff choose from their own pricing profiles.'),
        help('These roles will replace the previous selection. Check the business details and fixed text on the sample.'),
        financialDraft(valid.kind) && help('Unissued copies are marked Draft. Issuing does not move money.'),
        row(button('Cancel', () => close(false)), button('Publish design', () => close(true), main))));
      if (!approved) return;
    }
    await submit({ action: publish ? 'publish' : 'draft', id: entry?.id, design: valid, roles: selected, issuers: [...issuers],
      ownerReview, customerReview, recordPayments, confirmed: publish },
      valid.name + (publish ? ' published.' : ' draft saved.'));
  }
  function render() {
    const actions = () => row(button('Save draft', () => save(false)), button('Review and publish', () => save(true), main));
    const basics = panel(fold('basic', 'Design and paper',
      pair(text('Design name', design, 'name', 60), text('Printed title', design, 'title')),
      pair(select('Layout', [['classic', 'Classic'], ['band', 'Colour band'], ['simple', 'Compact']], design.style,
        s => { design.style = s; preview(); }),
      select('Paper size', [['A4', 'A4'], ['Letter', 'US Letter']], design.paper, s => { design.paper = s; preview(); })),
      pair(select('Type', [['sans', 'Sans serif'], ['serif', 'Serif']], design.font, s => { design.font = s; preview(); }),
        field('Accent colour', h('input', { type: 'color', value: design.accent,
          oninput: e => { design.accent = e.target.value; preview(); } }))),
      text('Footer', design, 'footer', 500, true)), branding());
    const choices = Object.entries(blockTypes).filter(([k]) => k !== 'items' || !pricingBlock(design));
    if (!choices.some(([k]) => addType === k)) addType = 'short';
    const sections = panel(title('Sections'), help('Open a section to rename, move or remove it. Empty optional answers are left off the page.'),
      design.blocks.map(section), design.blocks.length < 32 && row(
        select('Section type', choices, addType, type => { addType = type; }), button('Add section', add, { icon: 'plus' })));
    const grants = panel(title('Who can use this design?'),
      help('Select a role to allow preparation. Turn on Issue separately to allow numbered copies and access to their own history. Pricing and customer access are separate.'),
      view.apps.map(app => stack(h('strong', {}, app.name), app.roles.map(r => {
        const grant = tick('Issue', issuers.has(r.id), value => {
          if (value) issuers.add(r.id); else issuers.delete(r.id);
        });
        const box = grant.querySelector('input');
        box.setAttribute('aria-label', 'Issue · ' + app.name + ' · ' + r.name);
        box.disabled = !roles.has(r.id);
        return h('div', { class: 'doc-roles' }, tick(r.name, roles.has(r.id), value => {
          if (value) roles.add(r.id);
          else { roles.delete(r.id); issuers.delete(r.id); box.checked = false; }
          box.disabled = !value;
          alert.replaceChildren();
        }), grant);
      }))),
      design.kind === 'invoice' && stack(title('Invoice payments'),
        select('Due date field', [['', 'No deadline'], ...design.blocks.filter(b => b.type === 'date').map(b => [b.id, b.label])],
          dueField(design)?.id || '', id => { design.dueField = id; }),
        help('An unpaid balance becomes overdue the day after this date. Leave it blank for no deadline.'),
        tick('Let issuers record payments', recordPayments, value => { recordPayments = value; }),
        help('Applies to their own invoices using this design, including earlier copies. Only the owner can reverse a payment.')),
      title('Approvals'),
      tick('Require owner approval before issue', ownerReview, value => { ownerReview = value; }),
      help('Staff with Issue send a copy to Approval requests. Only the owner can assign the number.'),
      tick('Let issuers request customer approval', customerReview, value => { customerReview = value; }),
      help('Staff can make a private review link for their own issued copies. The owner can always manage links from Issued documents.'),
      actions());
    const sample = h('aside', { class: 'doc-stack doc-sample', 'aria-label': 'Document sample' },
      split(title('Live sample'), button('Back to sections', () => sections.scrollIntoView(), quiet)), output);
    root.replaceChildren(split(h('h2', {}, 'Document designer'), row(button('Cancel', back), actions())),
      alert, h('div', { class: 'doc-columns' }, stack(row(button('See sample', () => sample.scrollIntoView(), quiet)),
        basics, sections, grants), sample));
    preview();
  }
  render();
  return root;
}

async function numbering(view, send, submit) {
  const current = await send({ action: 'numbers' });
  if (!current.ok) return sheet('Numbering', close => stack(warning(current.say || 'Reopen Documents to check numbering.'),
    button('Close', () => close())));
  const rows = current.series.map(s => ({ ...s, start: s.next }));
  const agreed = await sheet('Document numbering', close => {
    const issue = stack();
    function inputs(s) {
      const name = view.starters.find(d => d.design.kind === s.kind).design.name;
      const example = h('p', { class: 'help' });
      const refresh = () => { example.textContent = s.prefix + '-' + String(s.start).padStart(6, '0'); };
      refresh();
      return h('div', { class: 'doc-series' }, h('div', {}, h('strong', {}, name), example),
        field(name + ' prefix', h('input', { type: 'text', maxlength: 12, value: s.prefix, disabled: s.locked,
          oninput: e => { s.prefix = e.target.value.toUpperCase(); refresh(); } })),
        field(name + ' next', h('input', { type: 'number', min: s.next, max: 999999999, value: s.start, inputmode: 'numeric',
          oninput: e => { s.start = e.target.valueAsNumber; refresh(); } })));
    }
    const review = async () => {
      if (rows.some(s => !/^[A-Z][A-Z0-9-]{0,11}$/.test(s.prefix)) || new Set(rows.map(s => s.prefix)).size !== rows.length)
        issue.replaceChildren(warning('Give each type a different prefix starting with a letter. Use letters, digits or hyphens.'));
      else if (rows.some(s => !Number.isSafeInteger(s.start) || s.start < s.next || s.start > 999999999))
        issue.replaceChildren(warning('Use whole numbers. You can only move the next number forward.'));
      else if (await sheet('Confirm numbering?', done => stack(
        help('Choose a series separate from other billing systems. Skipped numbers cannot be used later.'),
        current.paused && help('Confirm that you checked the last numbers on the previous computer. Staff can issue again immediately.'),
        row(button('Cancel', () => done(false)), button('Confirm numbering', () => done(true), main))))) close(true);
    };
    return stack(help('Each type has one series across all designs and apps. The prefix is fixed after the first issue.'),
      current.paused && warning('This is a restored copy. Advance each next number past any copies issued since the backup. Stop issuing on the previous computer.'),
      rows.map(inputs), issue, row(button('Cancel', () => close()), button('Save numbering', review, main)));
  }, { wide: true });
  if (agreed) await submit({ action: 'configure', confirmed: true, numberVersion: current.version,
    series: rows.map(({ kind, prefix, start }) => ({ kind, prefix, start })) }, 'Document numbering saved.');
}

export function documentsPanel(view, submit, send) {
  const root = stack();
  const installed = new Set(view.apps.flatMap(app => app.roles.map(r => r.id)));
  function open(entry, version, copy = false) {
    const source = { design: version.design, roles: copy ? [] : version.roles.filter(r => installed.has(r)),
      ownerReview: version.ownerReview, recordPayments: !copy && version.recordPayments, customerReview: !copy && version.customerReview,
      issuers: copy ? [] : version.issuers?.filter(r => installed.has(r) && version.roles.includes(r)) };
    if (copy) source.design = { ...version.design, name: version.design.name.slice(0, 54) + ' copy' };
    root.replaceChildren(editor(view, submit, show, copy ? null : entry, source));
    root.closest('main')?.scrollTo(0, 0);
  }
  async function confirm(entry, action) {
    const withdraw = action === 'withdraw', label = withdraw ? 'Withdraw design' : 'Discard draft';
    const yes = await sheet(label + '?', close => stack(
      help(withdraw ? 'Staff lose access to this design in every app. Already printed or saved files stay unchanged.' :
        'Delete the private draft. Published designs and version history stay in place.'),
      row(button('Cancel', () => close(false)), button(label, () => close(true), main))));
    if (yes) await submit({ action, id: entry.id, confirmed: true }, withdraw ? 'Design withdrawn.' : 'Draft discarded.');
  }
  function card(entry) {
    const { draft, active, versions } = entry, live = versions[active - 1], source = draft || live || versions.at(-1);
    const rates = live && available(view, live.design);
    const lost = live && pricingBlock(live.design) && live.roles.filter(role => !rates.some(r => r.roles.includes(role)));
    return panel(split(title(source.design.name), row(draft && chip('Draft'), live && chip('Live · v' + active),
      !live && versions.length > 0 && chip('Withdrawn'))),
    live && help([live.design.name, live.design.paper, ...rolesFor(view, live.roles)].join(' · ')),
    live?.issuers?.length && help((live.ownerReview ? 'Owner approval required · ' : 'Can issue · ') + rolesFor(view, live.issuers).join(', ')),
    live?.recordPayments && help('Issuers can record payments on their own invoices.'),
    live?.customerReview && help('Issuers can create customer review links.'),
    lost?.length > 0 && warning('Pricing unavailable for ' + rolesFor(view, lost).join(', ') + '. Check Pricing rules.'),
    row(button(draft ? 'Continue draft' : 'Edit design', () => open(entry, source)),
      button('Duplicate', () => open(entry, source, true), quiet),
      draft && button('Discard draft', () => confirm(entry, 'discard'), quiet),
      live && button('Withdraw', () => confirm(entry, 'withdraw'), quiet)),
    versions.length > 0 && h('details', { class: 'doc-fold' }, h('summary', {}, 'Version history'),
      stack(help('Reuse a layout as a draft and choose who can use it again.'), versions.map((v, i) =>
        split(stack(h('strong', {}, 'v' + (i + 1) + ' · ' + v.design.name), help(rolesFor(view, v.roles).join(', '))),
          button('Use version ' + (i + 1), () => open(entry, { ...v, roles: [], issuers: [], recordPayments: false, customerReview: false })))).reverse())));
  }
  function show() {
    root.replaceChildren(split(h('h2', {}, 'Document designer'), row(
      button('Numbering', () => numbering(view, send, submit)),
      button('Approval requests', () => approvalRequests(send, true)),
      button('Issued documents', () => documentHistory(send, true), main))),
      view.paused ? warning('Issuing is paused after restore. Review Numbering to resume.') :
        help('Design once and share with selected staff. Choose separately who can issue and save a numbered copy.'),
      ...(view.templates.length ? [h('div', { class: 'wm-apps' }, view.templates.map(card))] : []),
      title('Start a design'), h('div', { class: 'doc-gallery' }, view.starters.map(({ design, description }) => {
        const icon = h('div', { class: 'doc-thumbnail', 'aria-hidden': 'true' },
          h('strong', {}, design.title), h('i'), h('i'), pricingBlock(design) && h('b'), h('i'));
        icon.style.setProperty('--ink', design.accent);
        return panel(icon, title(design.title),
          help(description), row(button('Use ' + design.name, () => open(null, { design, roles: [] }))));
      })), help('Requests and issued copies stay in Workshop. No payment is collected or document sent automatically. Signature lines are for signing on paper.'));
    root.closest('main')?.scrollTo(0, 0);
  }
  show();
  return root;
}
