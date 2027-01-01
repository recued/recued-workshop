import assert from 'node:assert/strict';
import { it } from 'node:test';
import { makeMarketingResults } from '../app/server/marketing-results.mjs';
import { logId, offeredCompany } from '../app/server/prospects.mjs';
import { discovery, recordEvent } from '../app/page/blocks/prospect-model.js';
import { nextSearch } from '../app/page/results-setup.js';

const at = Date.parse('2026-12-31T21:00Z');
const second = '34dd7e3e-553a-41ae-8f78-b1670ead8ce8';
const kit = { publisher: 'recued-workshop', pack: { slug: 'customer-desk' } };

async function fixture() {
  const settings = { current: { secret: 'test key' } };
  const rows = { client: [], entry: [] };
  let connected = true;
  const owner = {
    open: () => connected,
    // One record per page exercises all cursors even with just two prospects.
    async call(method, query) {
      assert.equal(method, 'records.search');
      assert.deepEqual(query.owner, { publisher: kit.publisher, pack_slug: kit.pack.slug });
      const items = rows[query.entity].filter(r => Object.entries(query.filters).every(([k, v]) => r[k] === v));
      const start = Number(query.cursor ?? 0), key = query.group_by;
      return { records: items.slice(start, start + 1), next_cursor: start + 1 < items.length ? String(start + 1) : undefined,
        group_counts: key && { group_by: key, complete: true,
          groups: items.length ? [{ key: query.filters[key], count: items.length }] : [] } };
    },
  };
  const service = () => makeMarketingResults({ kit, settings, save: update => Object.assign(settings.current, update), available: () => true });
  const results = service();
  const state = () => results.manage({ action: 'status' });
  const request = async (action = 'report', extra = {}) =>
    results.manage({ action, version: (await state()).version, ...extra }, () => owner);
  const add = (campaign = 'default', name = 'Agency partners', facts = {}) => {
    const id = 'private-' + rows.client.length;
    const company = { id, name: 'Private company ' + id, domain: id + '.example', fit: 'unknown',
      decision: 'keep', evidence: [], industry: 'Consulting', employees: 12, ...facts };
    const sample = { ok: true, access: 'decide', at, revision: 8, campaign, name, companies: [company] };
    const input = offeredCompany(sample, { id, campaign, revision: 8, reporting: true });
    let track = discovery(input, 'Private staff', at);
    const tag = results.seal(track, input.audience);
    if (tag) track.attribution = tag;
    const client = { id, archived: false, name: 'Never include me', email: 'private@example.org' };
    const item = { id: logId(company.domain), client: id, kind: 'log', archived: false };
    const save = () => { item.details = JSON.stringify({ prospect: track, notes: 'Private note' }); };
    save();
    rows.entry.push(item);
    rows.client.push(client);
    return { item, client, tag, record(stage, extra = {}) {
      track = recordEvent(track, { stage, day: '2026-12-30', fact: 'Private outcome', ...extra }, 'Private staff', at);
      assert.ok(track);
      save();
    } };
  };
  return { add, owner, request, settings, rows, service, results, state, revoke: () => { connected = false; },
    enable: () => request('set', { confirmed: true, enabled: true }) };
}

it('attributes only confirmed, current evidence, keeping older and mismatched references separate across pages', async () => {
  const f = await fixture();
  const before = f.add();
  assert.equal(before.tag, undefined);
  await assert.rejects(f.request());
  await f.enable();
  const first = f.add(), similar = f.add(second, 'Agency partners', { industry: 'CONSULTING', employees: 8 });
  first.record('conversion');
  first.record('conversion', { reason: 'Wrong date', day: '2026-12-31' });
  similar.record('trial');
  const swapped = f.add();
  const data = JSON.parse(swapped.item.details);
  data.prospect.attribution = first.tag;
  swapped.item.details = JSON.stringify(data);
  const archived = f.add();
  archived.client.archived = true;
  f.add().item.archived = true;
  f.add().item.details = '{}';
  const { report } = await f.request();
  assert.deepEqual(report.totals, { accepted: 2, conversation: 0, trial: 1, conversion: 1 });
  assert.equal(report.unknown.accepted, 2);
  assert.equal(report.excluded, 2);
  const overview = await f.request('summary');
  assert.deepEqual(overview.outcomes, { totals: report.totals, unknown: report.unknown, excluded: report.excluded });
  assert.equal(overview.report, undefined);
  assert.doesNotMatch(JSON.stringify(overview), /groups|campaign|industry|cost|name|Private/);
  assert.equal(report.groups.campaign.length, 2);
  assert.notEqual(report.groups.campaign[0].label, report.groups.campaign[1].label);
  assert.equal(report.groups.industry[0].accepted, 2);
  assert.equal(report.groups.location[0].missing, true);
  assert.deepEqual(report.groups.size.map(r => r.label), ['10–50', 'Under 10']);
  assert.doesNotMatch(JSON.stringify(report), /Private|prospect-|\.example|Never include|@|private-|attribution/);
  first.record('conversion', { withdraw: true, reason: 'Duplicate' });
  assert.equal((await f.request()).report.totals.conversion, 0);
});

it('accepts one explicit, versioned campaign total with a currency and distinguishes zero from missing', async () => {
  const f = await fixture();
  const enabled = await f.enable();
  f.add();
  f.add(second, 'Regional studios');
  const initial = (await f.request()).report.groups.campaign;
  assert.equal(initial[0].cost, undefined);
  const cost = { campaign: initial[0].id, amount: '90.35', currency: 'CAD', confirmed: true };
  for (const bad of [{ amount: '-1' }, { amount: '12e2' }, { currency: 'AAA' }, { currency: 'JPY' },
    { confirmed: false }, { campaign: 'a'.repeat(24) }]) await assert.rejects(f.request('cost', { ...cost, ...bad }));
  const first = await f.request('cost', cost);
  assert.deepEqual(first.report.groups.campaign[0].cost, { currency: 'CAD', amount: '90.35' });
  assert.equal(first.report.groups.campaign[1].cost, undefined);
  await assert.rejects(f.request('cost', { ...cost, version: enabled.version, clear: true }));
  const free = await f.request('cost', { ...cost, currency: 'JPY', amount: '0' });
  assert.deepEqual(free.report.groups.campaign[0].cost, { currency: 'JPY', amount: '0' });
  const restored = await f.service().manage({ action: 'report', version: free.version }, () => f.owner);
  assert.deepEqual(restored.report, free.report);
  assert.equal((await f.request('cost', { ...cost, clear: true })).report.groups.campaign[0].cost, undefined);
  await f.request('set', { enabled: false, confirmed: true });
  await assert.rejects(f.request());
  assert.equal(f.add().tag, undefined);
  assert.equal((await f.state()).report, undefined);
});

it('discards a partial report on a dropped page, repeated row, revoked owner or a concurrent opt-out', async () => {
  for (const issue of ['truncated', 'duplicate', 'lost', 'off', 'unavailable']) {
    const f = await fixture();
    await f.enable();
    f.add();
    f.add();
    const call = f.owner.call;
    f.owner.call = async (method, query) => {
      const page = await call(method, query);
      if (issue === 'truncated') delete page.next_cursor;
      if (issue === 'duplicate' && query.cursor) page.records = [f.rows.entry[0]];
      if (issue === 'lost') f.revoke();
      if (issue === 'off') f.settings.current.marketingResults.enabled = false;
      if (issue === 'unavailable') throw new Error('Private activity text');
      return page;
    };
    await assert.rejects(f.request(issue === 'off' || issue === 'lost' ? 'summary' : 'report'), /full Customer Desk register/);
  }
});

it('makes a comparison against other known groups only when there is enough evidence on both sides', async () => {
  const f = await fixture();
  const view = await f.results.manage({ action: 'example' }, () => assert.fail('Practice must stay local'));
  assert.equal(view.example, true);
  assert.deepEqual(nextSearch(view.report.groups, 'conversion').find(g => g.key === 'size'),
    { key: 'size', label: '10–50', hits: 5, total: 12, otherHits: 0, others: 11 });
  const first = { label: 'Small', accepted: 5, conversion: 2, trial: 1 };
  const rest = { label: 'Large', accepted: 5, conversion: 2, trial: 0 };
  const data = { industry: [], location: [], size: [first, rest, { missing: true, accepted: 100, conversion: 0 }] };
  assert.deepEqual(nextSearch(data, 'conversion'), []);
  assert.deepEqual(nextSearch(data, 'trial'), []);
  rest.accepted = 4;
  rest.conversion = 0;
  assert.deepEqual(nextSearch(data, 'conversion'), []);
});
