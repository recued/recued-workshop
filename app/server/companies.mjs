/** A separate, opt-in review. A public question grant is never a company grant. */
import { publicLink } from './shortlist.mjs';

const uuid = s => typeof s === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(s);
const label = s => typeof s === 'string' && !!s.trim() && !/[\p{Cc}\p{Bidi_Control}]/u.test(s);
const date = ms => Number.isSafeInteger(ms) && ms > 0 && Number.isFinite(new Date(ms).valueOf());
const fields = new Set(['identity', 'industry', 'location', 'employees', 'technology', 'signal']);
const decisions = new Set(['keep', 'dismiss']);

function company(row) {
  if (!uuid(row?.id) || !label(row.name) || !label(row.domain) ||
      !/^(?:[a-z0-9-]+\.)+[a-z0-9-]+$/i.test(row.domain) || !publicLink('https://' + row.domain) ||
      !['match', 'unknown', 'mismatch'].includes(row.fit) ||
      (row.decision !== undefined && !decisions.has(row.decision)) ||
      !Array.isArray(row.reasons) || !row.reasons.every(label) || !Array.isArray(row.evidence)) return;
  const { id, name, domain, fit, reasons, decision } = row;
  const evidence = [];
  for (const e of row.evidence) {
    if (!fields.has(e?.field) || !label(e.value) || !date(e.observed)) return;
    evidence.push({ field: e.field, value: e.value, observed: e.observed, url: publicLink(e.url),
      ...(date(e.published) && { published: e.published }) });
  }
  const out = { id, name, domain, fit, reasons, evidence, ...(decision && { decision }) };
  for (const key of ['industry', 'location', 'technology']) {
    if (label(row[key]) && evidence.some(e => e.field === key && e.url && e.value.includes(row[key]))) out[key] = row[key];
  }
  if (Number.isSafeInteger(row.employees) && row.employees >= 0 &&
      evidence.some(e => e.field === 'employees' && e.url)) out.employees = row.employees;
  return out;
}

export const companyScope = {
  tools: kit => kit?.shortlist?.companies, campaign: id => id === 'default' || uuid(id), id: uuid, reasons: decisions,
  project({ at, companies }) {
    if (!date(at) || !Array.isArray(companies) || companies.length > 100) return;
    const rows = companies.map(company);
    if (rows.some(r => !r) || new Set(rows.map(r => r.id)).size !== rows.length ||
        new Set(rows.map(r => r.domain.toLowerCase())).size !== rows.length) return;
    return { at, companies: rows };
  },
};

// Both the job's enabled extra and the current named tool have to agree.
// The campaign share and operation permission are checked by Recued on every call.
export function sampleRole(kit, setup, job, person) {
  const spec = companyScope.tools(kit);
  const extra = spec && job && setup.extraFor(job.id);
  if (!extra || !extra.also.includes('recipe.' + spec.read) ||
      person.tools.get(spec.read.split('/')[1])?.name !== spec.read) return;
  return { ...job, also: extra.also };
}
