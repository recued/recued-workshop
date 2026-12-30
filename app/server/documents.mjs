/** One owner library in the original app. A staff request names a layout,
 * never its definition. Pricing and document grants are independent. */
import { randomUUID } from 'node:crypto';
import { documentStarters } from '../../shared/document-starters.mjs';
import { documentDesign, pricingBlock, resolveDocument, takesAnswer } from '../page/document-model.js';
import { OwnerError } from './owner.mjs';
import { hashOf } from './secrets.mjs';

const check = (ok, message = 'Check the saved document designs.') => {
  if (!ok) throw new OwnerError('said', message);
};
const changed = 'Designs, prices or access changed. Refresh and check your choices.';
const unavailable = () => ({ ok: false, why: 'said', say: 'This design or price changed. Reopen Documents to check access.' });
function revision(input, publishing) {
  check(Array.isArray(input?.roles) && input.roles.length <= 100 &&
    input.roles.every(r => typeof r === 'string' && /^[a-z0-9-]{1,80}\/[a-z0-9-]{1,80}$/.test(r)));
  const design = documentDesign(input.design);
  if (publishing) {
    check(design.blocks.length, 'Add a section before publishing.');
    check(input.roles.length, 'Choose at least one staff role.');
  }
  return { design, roles: [...new Set(input.roles)] };
}

// Rebuild from allowed properties on save and when opening a backup.
export function documentBook(data = []) {
  check(Array.isArray(data) && data.length <= 80 && JSON.stringify(data).length <= 12000000,
    'The design library is full. Discard unused drafts or use a smaller logo.');
  const ids = new Set();
  return data.map(entry => {
    check(entry && typeof entry.id === 'string' && /^[a-f0-9-]{36}$/.test(entry.id) && !ids.has(entry.id));
    ids.add(entry.id);
    const { id, draft, versions, active } = entry;
    check(Array.isArray(versions) && (draft || versions.length) && (active === 0 || active === versions.length));
    return { id, draft: draft ? revision(draft, false) : null, active, versions: versions.map(v => revision(v, true)) };
  });
}

export function makeDocuments({ settings, save, company, pricing, now = Date.now }) {
  const library = () => settings.current?.documents ?? [];
  const view = () => {
    const { apps, profiles, today, version: prices } = pricing.manage({ action: 'read' });
    const rates = profiles.filter(p => p.active).map(p => ({ id: p.id, number: p.active, ...p.versions[p.active - 1] }));
    const info = company.profile();
    const business = info && { name: info.name, phone: info.phone, email: info.email, address: info.address,
      logo: info.logo, accent: info.accent };
    const templates = library();
    return { templates, business, rates, apps, today, starters: documentStarters,
      version: hashOf(JSON.stringify([prices, business, templates])) };
  };
  const manage = body => {
    const snapshot = view();
    const { action, id } = body;
    if (action === 'read') return snapshot;
    check(body.version === snapshot.version, changed);
    const entries = [...library()], index = entries.findIndex(e => e.id === id);
    check(id === undefined || index >= 0, changed);
    const entry = index < 0 ? { id: randomUUID(), versions: [], draft: null, active: 0 } : { ...entries[index] };
    if (action === 'discard' || action === 'withdraw') {
      check(index >= 0 && body.confirmed === true && (action === 'discard' ? entry.draft : entry.active), changed);
      if (action === 'discard') entry.draft = null;
      else entry.active = 0;
    } else {
      const publish = action === 'publish';
      check(action === 'draft' || (publish && body.confirmed === true), 'Review the design and staff roles before publishing.');
      let version;
      try { version = revision(body, publish); } catch (e) { throw new OwnerError('said', e.message); }
      const allowed = new Set(snapshot.apps.flatMap(app => app.roles.map(r => r.id)));
      check(version.roles.every(role => allowed.has(role)), changed);
      const existing = entries.filter(e => e.id !== id).flatMap(e => [e.draft, e.versions[e.active - 1]]);
      check(!existing.some(v => v?.design.name.toLowerCase() === version.design.name.toLowerCase()), 'Choose a different design name.');
      if (publish) {
        const items = pricingBlock(version.design);
        if (items) check(version.roles.every(role => snapshot.rates.some(rate =>
          (!items.pricing || items.pricing === rate.id) && rate.roles.includes(role))),
        'Each selected role needs access to the pricing used here. Check Pricing rules first.');
        entry.draft = null;
        entry.versions = [...entry.versions, version];
        entry.active = entry.versions.length;
      } else entry.draft = version;
    }
    if (index < 0) entries.push(entry);
    else if (!entry.draft && !entry.versions.length) entries.splice(index, 1);
    else entries[index] = entry;
    save({ documents: documentBook(entries) });
    return view();
  };
  const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: company.profile()?.zone,
    year: 'numeric', month: '2-digit', day: '2-digit' }).format(now());
  function staff(app, job, body) {
    const templates = [];
    let rates;
    for (const { id, active, versions } of library()) {
      const version = versions[active - 1];
      if (!version?.roles.includes(app + '/' + job)) continue;
      const { design } = version, items = pricingBlock(design);
      let profiles;
      if (items) {
        rates ??= pricing.staff(app, job, { action: 'list' }).profiles ?? [];
        profiles = rates.filter(p => !items.pricing || p.id === items.pricing);
        if (!profiles.length) continue;
      }
      if (!body) return true;
      if (body.action === 'list') {
        templates.push({ id, number: active, name: design.name, kind: design.kind,
          fields: design.blocks.filter(b => takesAnswer(b.type)), ...(items && { profiles }) });
      } else if (body.action === 'preview' && id === body.id && body.number === active) {
        let calculation;
        if (items) {
          const rate = profiles.find(p => p.id === body.pricing?.id && p.number === body.pricing?.number);
          if (!rate) return unavailable();
          calculation = pricing.staff(app, job, { action: 'calculate', id: rate.id, number: rate.number, items: body.items });
          if (!calculation.ok) return calculation;
        }
        try {
          return { ok: true, number: active, paper: resolveDocument(design, body, calculation) };
        } catch (e) { return { ok: false, why: 'said', say: e.message }; }
      }
    }
    if (!body) return false;
    return body.action === 'list' && templates.length ? { ok: true, templates, today: today() } : unavailable();
  }
  return { manage, staff };
}
