/** Only presentation and extra checks on the staff forms we know. Nothing
 * here selects a recipe, changes a saved value or grants access to a screen. */
const contact = { name: 'Display name', company: 'Company', mobile: 'Mobile', email: 'Email', category: 'Category' };
const guest = { name: 'Name', email: 'Email' };
// Layout validation can check the controls a form displays. The setup
// editor also has the pack's recipe and offers only optional, empty inputs.
export function inputsFor(screen, layout, variablesOf) {
  if (screen.block === 'register' && screen.view === 'office' && screen.creates)
    return { title: 'New contact', labels: contact, extra: ['company', 'mobile', 'email', 'category'] };
  if (screen.block === 'album' && screen.registers)
    return { title: 'Staff check-in', labels: guest, extra: ['email'] };
  if (screen.block !== 'form' || screen.from || !screen.groups?.length) return;
  const variables = variablesOf?.(screen.runs);
  if (variablesOf && !variables) return;
  const labels = Object.create(null), extra = [];
  for (const name of screen.groups?.flatMap(g => g.fields ?? []) ?? []) {
    if (!Object.hasOwn(layout.fields, name) || Object.hasOwn(labels, name)) continue;
    const spec = variables?.[name];
    if (variables && (!Object.hasOwn(variables, name) || !['string', 'long_text', 'number', 'date'].includes(spec.type))) continue;
    const field = layout.fields[name], label = typeof field === 'string' ? field : field?.label;
    if (!label) continue;
    labels[name] = label;
    if (field.times || field.choices || field.money) continue;
    if (!spec || spec.default === '' || (spec.optional && spec.default === undefined)) extra.push(name);
  }
  return { title: screen.name, labels, extra };
}

export const startsHere = s => (s.block === 'form' && !s.from || ['board', 'album'].includes(s.block)) &&
  s.on.some(size => size === 'desk' || size === 'phone');
export const tabsFor = s => s.block !== 'register' ? [] : s.view === 'field'
  ? ['Today', 'My jobs', 'Calendar', 'Map', 'Follow-ups']
  : ['Today', 'Contacts', 'Activity', 'Calendar', 'Jobs', 'Dispatch', 'Sales', 'Follow-ups'];

const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
export const shortLabel = v => typeof v === 'string' && !!v.trim() && v.length <= 60 &&
  !/[{}\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(v);

export function validGuidance(screen, layout) {
  const g = screen.guidance;
  if (g === undefined) return true;
  if (!object(g)) return false;
  const fields = inputsFor(screen, layout);
  return Object.entries(g).every(([key, value]) => {
    if (key === 'first') return value === true && startsHere(screen);
    if (key === 'tab') return tabsFor(screen).includes(value);
    if (!fields) return false;
    if (key === 'confirm') return value === true;
    if (key === 'labels') return object(value) && Object.entries(value).every(([id, label]) =>
      Object.hasOwn(fields.labels, id) && shortLabel(label));
    if (key === 'required') return Array.isArray(value) && new Set(value).size === value.length &&
      value.every(id => fields.extra.includes(id));
    return false;
  });
}
