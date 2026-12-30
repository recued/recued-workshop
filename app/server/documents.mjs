/** One owner library in the original app. A staff request names a layout,
 * never its definition. Pricing and document grants are independent. */
import { createHmac, randomUUID } from 'node:crypto';
import { documentStarters } from '../../shared/document-starters.mjs';
import { documentDesign, pricingBlock, resolveDocument, takesAnswer } from '../page/document-model.js';
import { OwnerError } from './owner.mjs';
import { hashOf, same } from './secrets.mjs';
import { makeRegister } from './document-register.mjs';
import { staffReviews, linkActions } from './document-approvals.mjs';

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
  const issuers = input.issuers ?? [];
  check(Array.isArray(issuers) && issuers.length <= 100 && issuers.every(r => input.roles.includes(r)),
    'Give staff the design before allowing them to issue a numbered copy.');
  return { design, roles: [...new Set(input.roles)], ...(issuers.length && { issuers: [...new Set(issuers)] }),
    ...(input.ownerReview === true && { ownerReview: true }), ...(input.customerReview === true && { customerReview: true }) };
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

const actorOf = (app, job, member) => member?.contract_id && hashOf(JSON.stringify([app, job, member.contract_id]));

export function makeDocuments({ settings, save, company, pricing, folder, site = () => settings.current, now = Date.now }) {
  const library = () => settings.current?.documents ?? [];
  const register = makeRegister({ settings, folder, save, now, address: app => site(app)?.customer_url,
    current: (row, info) => {
      const { app, job, version, priceVersion } = info;
      const entry = library().find(e => e.id === row.design), published = entry?.versions[version - 1];
      if (settings.current.documentRegister?.paused || entry?.active !== version || !published?.ownerReview ||
          !published.issuers?.includes(app + '/' + job) ||
          !site(app)?.people?.some(p => p.job === job && actorOf(app, job, p) === row.actor)) return false;
      if (!row.price) return !pricingBlock(published.design);
      return pricing.staff(app, job, { action: 'list' }).profiles?.some(p => p.id === row.price && p.number === priceVersion) ?? false;
    } });
  const view = () => {
    const { apps, profiles, today, version: prices } = pricing.manage({ action: 'read' });
    const rates = profiles.filter(p => p.active).map(p => ({ id: p.id, number: p.active, ...p.versions[p.active - 1] }));
    const info = company.profile();
    const business = info && { name: info.name, phone: info.phone, email: info.email, address: info.address,
      logo: info.logo, accent: info.accent };
    const templates = library();
    return { templates, business, rates, apps, today, starters: documentStarters,
      paused: settings.current.documentRegister?.paused === true,
      version: hashOf(JSON.stringify([prices, business, templates, settings.current.documentRegister])) };
  };
  const manage = body => {
    if (['history', 'copy', 'void', ...linkActions].includes(body.action)) return register.history(body);
    if (['reviewList', 'reviewOpen', 'reviewDecide'].includes(body.action)) return register.reviews(body);
    if (body.action === 'numbers') return register.numbers();
    const snapshot = view();
    const { action, id } = body;
    if (action === 'read') return snapshot;
    check(body.version === snapshot.version, changed);
    if (action === 'configure') {
      register.configure(body);
      return view();
    }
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
    const documents = documentBook(entries);
    if (action === 'publish' && entry.versions.at(-1).issuers) register.ensure();
    save({ documents });
    return view();
  };
  const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: company.profile()?.zone,
    year: 'numeric', month: '2-digit', day: '2-digit' }).format(now());
  // A review authorises exactly one resolved copy, never a number or totals
  // chosen by a browser. Identity comes from the live staff pairing.
  function review(actor, id, number, paper, price, nonce, until) {
    return createHmac('sha256', settings.current.secret).update(JSON.stringify([
      'workshop-document', actor, id, number, settings.current.documentRegister, paper,
      price?.id, price?.number, nonce, until,
    ])).digest('hex');
  }
  function staff(app, job, body, member) {
    try { return request(app, job, body, member); }
    catch (error) {
      if (error instanceof OwnerError) return { ok: false, why: 'said', say: error.message };
      throw error;
    }
  }
  function request(app, job, body, member) {
    const templates = [], allowed = [], role = app + '/' + job;
    const actor = actorOf(app, job, member);
    let rates;
    for (const { id, active, versions } of library()) {
      const version = versions[active - 1];
      if (!version?.roles.includes(role)) continue;
      const { design } = version, items = pricingBlock(design);
      let profiles;
      if (items) {
        rates ??= pricing.staff(app, job, { action: 'list' }).profiles ?? [];
        profiles = rates.filter(p => !items.pricing || p.id === items.pricing);
        if (!profiles.length) continue;
      }
      if (!body) return true;
      const mayIssue = !!actor && !!version.issuers?.includes(role);
      if (mayIssue) allowed.push({ id, prices: profiles?.map(p => p.id) });
      if (body.action === 'list') {
        templates.push({ id, number: active, name: design.name, kind: design.kind,
          mayIssue, ownerReview: !!version.ownerReview, fields: design.blocks.filter(b => takesAnswer(b.type)), ...(items && { profiles }) });
      } else if (['preview', 'issue', 'submit'].includes(body.action) && id === body.id && body.number === active) {
        let calculation;
        if (items) {
          const rate = profiles.find(p => p.id === body.pricing?.id && p.number === body.pricing?.number);
          if (!rate) return unavailable();
          calculation = pricing.staff(app, job, { action: 'calculate', id: rate.id, number: rate.number, items: body.items });
          if (!calculation.ok) return calculation;
        }
        let paper;
        try { paper = resolveDocument(design, body, calculation); }
        catch (e) { return { ok: false, why: 'said', say: e.message }; }
        const price = calculation?.summary, receipt = design.kind === 'receipt';
        if (version.issuers?.length) paper.draft = true;
        const blocked = !mayIssue ? 'Only staff chosen by the owner can issue this design.' :
          !settings.current.documentRegister || settings.current.documentRegister.paused ?
            'The owner must review numbering in Workshop Manager first.' :
            receipt && !(Number(calculation.result.total) > 0) ? 'Enter a positive amount for a receipt.' : '';
        if (body.action === 'preview') {
          const result = { ok: true, number: active, paper };
          if (!mayIssue) return result;
          if (blocked) return { ...result, blocked };
          const nonce = randomUUID(), until = now() + 15 * 60000;
          return { ...result, review: { nonce, until, approval: review(actor, id, active, paper, price, nonce, until) } };
        }
        check(!blocked, blocked);
        check(body.action === (version.ownerReview ? 'submit' : 'issue'), 'Check whether the owner must approve this design.');
        check(body.confirmed === true && (!receipt || body.paid === true),
          receipt ? 'Confirm the full payment has already been received.' : 'Review the document before issuing.');
        const { nonce, until, approval } = body.review ?? {};
        check(typeof nonce === 'string' && nonce.length === 36 && Number.isSafeInteger(until) && now() < until &&
          typeof approval === 'string' && same(approval, review(actor, id, active, paper, price, nonce, until)),
        version.ownerReview ? 'Check My requests first. If it is missing, preview the document again.' :
          'Check My issued documents first. If it is missing, preview the document again.');
        const details = { app, job, name: member.name || job, design: design.name, version: active,
          ...(price && { pricing: price.name, priceVersion: price.number }), ...(receipt && { paid: true }) };
        const data = { approval, actor, kind: design.kind, design: id, price: price?.id, details, paper };
        if (version.ownerReview) return { ok: true, request: register.submit(data) };
        return { ok: true, ...register.issue(data) };
      }
    }
    if (!body) return false;
    const viewer = { actor, allowed, name: member?.name || job };
    if (actor && ['history', 'copy', ...linkActions].includes(body.action))
      return { ok: true, ...register.history(body, viewer) };
    if (actor && staffReviews.includes(body.action)) return { ok: true, ...register.reviews(body, viewer) };
    return body.action === 'list' && templates.length ? { ok: true, templates, today: today() } : unavailable();
  }
  return { manage, staff, customer: register.customer, pendingReviews: register.pendingReviews };
}
