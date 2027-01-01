/** One owner library in the original app. A staff request names a layout,
 * never its definition. Pricing and document grants are independent. */
import { createHmac, randomUUID } from 'node:crypto';
import { documentStarters } from '../../shared/document-starters.mjs';
import { dueField, documentDesign, pricingBlock, resolveDocument, takesAnswer } from '../page/document-model.js';
import { OwnerError } from './owner.mjs';
import { hashOf, same } from './secrets.mjs';
import { makeRegister } from './document-register.mjs';
import { staffReviews, linkActions } from './document-approvals.mjs';
import { checkReplacement, optionsFor } from './document-followups.mjs';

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
    ...(design.kind === 'invoice' && input.recordPayments === true && { recordPayments: true }),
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
  const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: company.profile()?.zone,
    year: 'numeric', month: '2-digit', day: '2-digit' }).format(now());
  const register = makeRegister({ settings, folder, save, now, today, address: app => site(app)?.customer_url,
    current: (row, info) => {
      const { app, job, version, priceVersion } = info;
      const entry = library().find(e => e.id === row.design), published = entry?.versions[version - 1];
      if (settings.current.documentRegister?.paused || entry?.active !== version || !published ||
          !(published.ownerReview || info.source?.replace) ||
          !published.issuers?.includes(app + '/' + job) ||
          !site(app)?.people?.some(p => p.job === job && actorOf(app, job, p) === row.actor)) return false;
      if (info.source) {
        const grants = catalog(app, job, row.actor).allowed;
        if (!grants.some(g => g.id === info.source.design && (!row.price || g.prices?.includes(row.price)))) return false;
        // The invoice uses the approved calculation, even after a rate update.
        if (['invoice', 'receipt'].includes(info.source.step)) return grants.some(g => g.id === row.design && g.prices?.includes(row.price));
      }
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
    if (['follow', 'preview', 'issue'].includes(body.action)) {
      // Local Manager can prepare a follow-up in the original app and role.
      // Its distinct identity keeps the new copy out of employee accounts.
      const original = register.follow(body.source, undefined, body.action === 'issue' ? body.review?.approval : undefined);
      return request(original.entry.app, original.entry.job, body, { name: 'Owner' }, original);
    }
    if (['history', 'copy', 'void', 'recordPayment', 'reversePayment', ...linkActions].includes(body.action)) return register.history(body);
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
  // A review authorises exactly one resolved copy, never a number or totals
  // chosen by a browser. Identity comes from the live staff pairing.
  function review(actor, id, number, paper, price, nonce, until, source, prospect) {
    return createHmac('sha256', settings.current.secret).update(JSON.stringify([
      'workshop-document', actor, id, number, settings.current.documentRegister, paper,
      price?.id, price?.number, nonce, until, ...(source ? [source] : []), ...(prospect ? [prospect] : []),
    ])).digest('hex');
  }
  function staff(app, job, body, member, context) {
    try { return request(app, job, body, member, undefined, context); }
    catch (error) {
      if (error instanceof OwnerError) return { ok: false, why: 'said', say: error.message };
      throw error;
    }
  }
  function catalog(app, job, actor) {
    const templates = [], allowed = [], role = app + '/' + job;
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
      const mayIssue = !!actor && !!version.issuers?.includes(role);
      if (mayIssue) allowed.push({ id, prices: profiles?.map(p => p.id) });
      templates.push({ id, number: active, name: design.name, kind: design.kind,
        mayIssue, ownerReview: !!version.ownerReview, fields: design.blocks.filter(b => takesAnswer(b.type)), ...(items && { profiles }) });
    }
    return { templates, allowed };
  }
  function request(app, job, body, member, owned, context) {
    const actor = owned ? hashOf(JSON.stringify(['owner', app])) : actorOf(app, job, member);
    const { templates: available, allowed } = catalog(app, job, actor);
    if (!body) return available.length > 0;
    const templates = context ? available.filter(t => t.kind === 'proposal' && t.mayIssue && t.profiles &&
      t.fields.filter(f => f.type === 'customer').length === 1) : available;
    const viewer = { actor, allowed, name: member?.name || job, prospect: context?.id };
    if (actor && ['history', 'copy', 'recordPayment', ...linkActions].includes(body.action))
      return { ok: true, ...register.history(body, viewer) };
    if (actor && staffReviews.includes(body.action)) return { ok: true, ...register.reviews(body, viewer) };
    if (body.action === 'list' && context && !templates.length)
      throw new OwnerError('said', 'Ask the owner to publish a priced proposal with one customer field and Issue access for your role.');
    if (body.action === 'list' && templates.length)
      return { ok: true, templates, today: today(), ...(context && { customer: context.customer }) };
    if (!['follow', 'preview', 'issue', 'submit'].includes(body.action)) return unavailable();

    const saving = body.action === 'issue' || body.action === 'submit';
    const original = owned || ((body.source || body.action === 'follow') &&
      register.follow(body.source, viewer, saving ? body.review?.approval : undefined));
    const options = original && optionsFor(original, templates, library(), !!owned);
    if (body.action === 'follow') return { ok: true, today: today(), ...options };
    const source = options?.source, prospect = context?.id ?? original?.entry?.prospect;
    const template = (options?.templates ?? templates).find(t => t.id === body.id && t.number === body.number);
    if (!template) return unavailable();
    const { id, number, mayIssue, ownerReview, profiles } = template;
    const { design, issuers } = library().find(e => e.id === id).versions[number - 1];
    if (source) check(body.reference === source.number, 'Keep the original number as the reference.');
    let calculation;
    if (profiles) {
      const rate = profiles.find(p => p.id === body.pricing?.id && p.number === body.pricing?.number);
      if (!rate) return unavailable();
      if (['invoice', 'receipt'].includes(source?.step)) {
        const customer = template.fields.find(f => f.type === 'customer').id;
        check(body.items === undefined && body.answers?.[customer] === template.answers[customer],
          'The customer and prices must match the approved document.');
        calculation = { summary: rate, result: source.step === 'receipt' ?
          { currency: rate.currency, total: source.total,
            payment: { number: source.number, received: source.received, method: source.method } } :
          original.paper.sections.find(s => s.type === 'items').result };
      } else {
        calculation = pricing.staff(app, job, { action: 'calculate', id: rate.id, number: rate.number, items: body.items });
        if (!calculation.ok) return calculation;
      }
    }
    let paper;
    try { paper = resolveDocument(design, body, calculation); }
    catch (e) { return { ok: false, why: 'said', say: e.message }; }
    if (context) check(paper.sections.find(s => s.type === 'customer')?.value.split('\n')[0] === context.customer,
      'Keep the customer name on the first line. Add any address underneath.');
    const price = calculation?.summary, receipt = design.kind === 'receipt';
    if (issuers?.length) paper.draft = true;
    const blocked = !mayIssue ? 'Only staff chosen by the owner can issue this design.' :
      !settings.current.documentRegister || settings.current.documentRegister.paused ?
        'The owner must review numbering in Workshop Manager first.' :
        receipt && !(Number(calculation.result.total) > 0) ? 'Enter a positive amount for a receipt.' : '';
    const sign = (nonce, until) => review(actor, id, number, paper, price, nonce, until, source, prospect);
    if (!saving) {
      const result = { ok: true, number, paper };
      if (!mayIssue) return result;
      if (blocked) return { ...result, blocked };
      const nonce = randomUUID(), until = now() + 15 * 60000;
      return { ...result, review: { nonce, until, approval: sign(nonce, until) } };
    }
    check(!blocked, blocked);
    check(body.action === (ownerReview ? 'submit' : 'issue'), 'Check whether the owner must approve this design.');
    check(body.confirmed === true && (!receipt || body.paid === true),
      source?.step === 'receipt' ? 'Confirm this payment was received.' : receipt ? 'Confirm the full payment has already been received.' : 'Review the document before issuing.');
    if (owned) checkReplacement(source, body);
    const { nonce, until, approval } = body.review ?? {};
    check(typeof nonce === 'string' && nonce.length === 36 && Number.isSafeInteger(until) && now() < until &&
      typeof approval === 'string' && same(approval, sign(nonce, until)),
    ownerReview ? 'Check My requests first. If it is missing, preview the document again.' :
      'Check issued documents first. If it is missing, preview the document again.');
    const deadline = dueField(design);
    const details = { app, job, name: member.name || job, design: design.name, version: number,
      ...(prospect && { prospect }),
      ...(design.kind === 'invoice' && { due: paper.sections.find(s => s.type === 'date' && s.label === deadline?.label)?.value || '' }),
      ...(source && { source }), ...(owned && { byOwner: true }),
      ...(price && { pricing: price.name, priceVersion: price.number }), ...(receipt && { paid: true }) };
    const data = { approval, actor, kind: design.kind, design: id, price: price?.id, details, paper };
    if (ownerReview) return { ok: true, request: register.submit(data) };
    return { ok: true, ...register.issue(data, owned ? undefined : viewer) };
  }
  return { manage, staff, customer: register.customer, pendingReviews: register.pendingReviews };
}
