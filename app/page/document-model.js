/** The designer and staff use the same typed inputs and printable result.
 * Layouts are data. They cannot run code, fetch records or perform arithmetic. */
const check = (ok, message) => { if (!ok) throw new Error(message); };
const choice = (s, list) => {
  check(list.includes(s), 'Choose a supported document setting.');
  return s;
};
function text(s = '', limit = 60, required = false) {
  check(typeof s === 'string' && s.length <= limit && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(s),
    'Use plain text up to ' + limit + ' characters.');
  check(!required || s.trim(), 'Give the design and each section a name.');
  return s.trim();
}

export const blockTypes = {
  customer: 'Customer details', short: 'Short answer', long: 'Long answer', date: 'Date', number: 'Number',
  choice: 'List of choices', items: 'Priced items', note: 'Fixed text', signature: 'Signature line',
};
export const takesAnswer = type => !['items', 'note', 'signature'].includes(type);
export const answerLimit = type => type === 'long' ? 3000 : type === 'customer' ? 500 : 160;
export const pricingBlock = design => design.blocks.find(b => b.type === 'items');
export const financialDraft = kind => ['invoice', 'receipt'].includes(kind);
export const paymentMethods = ['Bank transfer', 'Cash', 'Card', 'Cheque', 'Other'];
export const dueField = design => design?.kind === 'invoice' &&
  design.blocks.find(b => b.type === 'date' && b.id === (design.dueField ?? 'due'));

export function documentDesign(input) {
  check(input && Array.isArray(input.blocks) && input.blocks.length <= 32, 'Use up to 32 sections.');
  const { brand = {}, accent } = input;
  check(brand && typeof accent === 'string' && /^#[a-f0-9]{6}$/i.test(accent), 'Choose a colour.');
  const logo = brand.logo ?? '';
  check(typeof logo === 'string' && logo.length <= 540000 && (!logo ||
    /^data:image\/(?:png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/)[A-Za-z0-9+/]+=*$/.test(logo)),
  'Use a PNG or JPEG logo from the business profile.');
  const ids = new Set(), labels = new Set();
  let priced = false;
  const blocks = input.blocks.map(b => {
    const id = b?.id;
    check(typeof id === 'string' && /^[a-z][a-z0-9_-]{0,47}$/.test(id) && !ids.has(id), 'Check the section identifiers.');
    ids.add(id);
    const type = choice(b.type, Object.keys(blockTypes)), label = text(b.label, 80, true);
    const row = { id, type, label };
    if (takesAnswer(type)) {
      check(!labels.has(label.toLowerCase()), 'Give each fill-in field a different name.');
      labels.add(label.toLowerCase());
      row.required = b.required === true;
      if (type === 'choice') {
        check(Array.isArray(b.options) && b.options.length >= 2 && b.options.length <= 30, 'Enter 2 to 30 choices, one per line.');
        row.options = b.options.map(s => text(s, 80, true));
        check(new Set(row.options).size === row.options.length, 'Remove repeated choices.');
      }
    } else if (type === 'note') row.text = text(b.text, 3000, true);
    else if (type === 'items') {
      check(!priced, 'Use only one priced items section.');
      priced = true;
      row.pricing = text(b.pricing, 64);
    }
    return row;
  });
  const kind = choice(input.kind, ['proposal', 'invoice', 'receipt', 'order', 'report', 'custom']);
  check(priced || !financialDraft(kind), 'Include priced items on this financial layout.');
  if (kind === 'invoice' && input.dueField !== undefined)
    check(input.dueField === '' || dueField(input), 'Choose a date field for the payment deadline.');
  return { kind, name: text(input.name, 60, true), title: text(input.title, 80, true),
    ...(kind === 'invoice' && input.dueField !== undefined && { dueField: input.dueField }),
    brand: { name: text(brand.name, 80), phone: text(brand.phone, 50), email: text(brand.email, 254),
      address: text(brand.address, 240), logo },
    accent, style: choice(input.style, ['classic', 'band', 'simple']), paper: choice(input.paper, ['A4', 'Letter']),
    font: choice(input.font, ['sans', 'serif']), blocks, footer: text(input.footer, 500) };
}

function validDate(value) {
  check(/^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().startsWith(value), 'Enter a valid calendar date.');
  return value;
}

// Only named fields enter the resolved document. Amounts come from the
// server-side pricing service, never from fields supplied by staff.
export function resolveDocument(design, input, calculation) {
  const { kind, title, brand, accent, style, font, paper, footer } = design;
  const date = validDate(text(input.date, 10)), reference = text(input.reference, 80);
  const sections = [];
  for (const b of design.blocks) {
    const { type, label } = b;
    if (type === 'items') {
      check(calculation?.result, 'Calculate the items with a current pricing profile.');
      sections.push({ type, label, result: calculation.result, pricingVersion: calculation.summary.number });
    } else if (type === 'note') sections.push({ type, label, value: b.text });
    else if (type === 'signature') sections.push({ type, label });
    else {
      const value = text(Object.hasOwn(input.answers ?? {}, b.id) ? input.answers[b.id] : '', answerLimit(type));
      check(value || !b.required, 'Fill in “' + label + '”.');
      if (!value) continue;
      if (type === 'date') validDate(value);
      if (type === 'number') check(/^-?\d{1,16}(?:[.,]\d{1,6})?$/.test(value), 'Enter a number for “' + label + '”.');
      if (type === 'choice') check(b.options.includes(value), 'Choose an available answer for “' + label + '”.');
      sections.push({ type, label, value });
    }
  }
  return { title, brand, accent, style, font, paper, footer, draft: financialDraft(kind), date, reference, sections };
}
