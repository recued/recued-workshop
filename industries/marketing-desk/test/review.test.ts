/** Run with npm run test:packs -- marketing-desk. The harness copies this
 * into a disposable Recued source tree with the published-form JSON files. */
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { afterAll, expect, it } from 'vitest';
import { GROWTH_PACK, type GrowthProfile } from '@recued/contracts';
import { closeComposedServers, composedServer } from '../helpers/composed-server.js';
import { createAutomationRequests } from '../../ai-automation/automation-requests.js';
import { createGrowth } from '../../ai-automation/growth.js';
import { growthPack } from '../../ai-automation/growth-sources.js';
import { deskContracts } from '../../ai-automation/growth-sharing.js';
import { handleInboundTokenIssue } from '../../chat-handler.js';

afterAll(closeComposedServers);

const root = process.env.WORKSHOP_ROOT;
const file = (name: string) => JSON.parse(readFileSync(new URL('../../../../../community/' + name + '.json', import.meta.url), 'utf8'));
function pack(slug: string) {
  const manifest = file('packs/' + slug);
  const refs = [...manifest.recipes, ...(manifest.contents ?? []).filter((r: { type: string }) => r.type === 'recipe')];
  return { manifest, recipes: refs.map(r => file('recipes/' + r.slug)) };
}

it('keeps public and company grants separate through MCP and rechecks sharing between approvals', async () => {
  const { makeDoor } = await import(root + '/app/server/door.mjs');
  const { makeShortlist } = await import(root + '/app/server/shortlist.mjs');
  const { companyScope } = await import(root + '/app/server/companies.mjs');
  const { default: kit } = await import(root + '/industries/marketing-desk/kit.mjs');
  const packs = [GROWTH_PACK, 'shop-app', 'marketing-desk', 'customer-desk'];
  const { app, storage, execution, ingress, install, asks, answer } = await composedServer(packs.map(pack));
  for (const slug of packs) await install(slug);
  const defs = execution.contractDefinitionStore!;
  const common = { db: storage.db, workspace: storage.serverInstanceId, key: app.keys!.keyProvider('chat') };
  const growth = createGrowth({ ...common, ...growthPack(app.contractStoreRef!, storage.recipeStore),
    deskContracts: () => deskContracts(defs, Date.now()), available: () => true, activate: () => true,
    reads: () => true, ai: () => false, generate: async () => { throw Error('Unexpected model call'); },
    companySearch: { execute: async () => ({ recipe_id: 'find-audience-companies', recipe_hash: 'fixture',
      success: true, steps: [], errors: [], duration_ms: 1, output: { render: [{ type: 'json', data: { result: { organizations: [
        { name: 'Birch Lane', website_url: 'https://birchlane.example', estimated_num_employees: 22, country: 'United States', notes: 'private account' },
        { name: 'Studio Hill', website_url: 'https://studiohill.example' },
      ] } } }], sidebar: [] } }) },
    fetch: async () => ({ hits: ['Who covers late shifts?', 'What about weekends?', 'Can two people swap shifts?']
      .map((story_text, i) => ({ objectID: String(310 + i), title: 'Ask HN: How do you handle rostering?',
        story_text, created_at: new Date().toISOString() })) }),
  });
  execution.executeDeps.automationRequests = createAutomationRequests({ ...common, growth,
    work: storage.workEntityStoreRef!, mayRead: () => true, zone: () => 'UTC', owner: () => {}, allow: () => true });
  const profile: GrowthProfile = {
    business: 'Cedar Inn', website: 'https://example.org', audience: 'Hotel owners', voice: 'Plain English',
    topics: ['rostering'], competitors: [], sources: ['hn'], channels: ['reply'],
    evidence: [{ fact: 'Private rota', url: 'https://example.org/private' }], model: 'off', daily_calls: 0,
    daily_tokens: 0, time: '08:00', zone: 'UTC', responses: false, plan: false, performance: false,
    review: { goal: 'conversations', capacity: 2 },
  };
  const saved = await growth.command({ action: 'save', profile, revision: 0 });
  const found = await growth.command({ action: 'run', check: 'discover', revision: saved.revision });
  expect(found.cases).toHaveLength(3);
  const server = createServer(async (req, res) => {
    let payload = '';
    for await (const chunk of req) payload += chunk;
    const result = await ingress.mcpHttpDeps!.dispatch(JSON.parse(payload), req.headers.authorization!.slice(7));
    res.end(JSON.stringify(result));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw Error('Missing temporary port');
    const door = makeDoor({ url: 'http://127.0.0.1:' + address.port });
    const review = makeShortlist(door), companies = makeShortlist(door, companyScope);
    const account = async (job: typeof kit.jobs[number]) => {
      const { contract_id } = defs.mint({ minted_by: 'owner', display_name: job.name, scope: {}, key_authority: 'contract' });
      for (const entry of job.also) execution.grantEntryStore!.set(contract_id, entry, true, Date.now());
      const token = await handleInboundTokenIssue(app.chatDeps!, {
        label: job.name, contract_id, grants: {}, concurrency_tier: 5, chat_mode: null,
      });
      const key = token.bearer_plaintext;
      const listing = await door.tools(key);
      expect(listing.ok, listing.why).toBe(true);
      const share = async (access: 'read' | 'decide' | 'remove') => growth.command({
        action: 'share', contract_id, access, revision: (await growth.command({ action: 'get' })).revision,
      });
      const call = (body: object) => review(kit, job, { key, id: contract_id, tools: listing.tools }, body);
      const grant = async () => {
        const extra = kit.extras.find((e: { jobs: string[] }) => e.jobs.includes(job.id));
        for (const id of extra.also) execution.grantEntryStore!.set(contract_id, id, true, Date.now());
        const { tools } = await door.tools(key);
        const consent = async (access: 'read' | 'decide' | 'remove') => growth.command({
          action: 'share', scope: 'companies', access, contract_id, revision: (await growth.command({ action: 'get' })).revision,
        });
        return { consent, run: (body: object) => companies(kit, extra, { key, id: contract_id, tools }, body) };
      };
      return { share, call, grant };
    };
    const reviewer = await account(kit.jobs[0]), reader = await account(kit.jobs[1]);
    const campaign = 'default', read = { action: 'review', campaign }, list = { action: 'list' }, status = { action: 'status' };
    expect(await reviewer.call(list)).toEqual({ ok: true, campaigns: [] });
    await reader.share('read');
    await reviewer.share('decide');
    expect((await reader.call(list)).campaigns).toEqual([{ id: campaign, name: 'Cedar Inn', access: 'read' }]);
    const snapshot = await reader.call(read);
    expect(snapshot.access).toBe('read');
    expect(JSON.stringify(snapshot)).not.toContain('Private rota');
    expect(snapshot.groups).toHaveLength(1);
    const ids = snapshot.groups[0].map((f: { id: string }) => f.id);
    expect(new Set(ids)).toEqual(new Set(found.cases.map(c => c.id)));
    const [pass, other, id] = ids;
    const choose = { action: 'decide', campaign, id, decision: 'keep', revision: snapshot.revision };
    expect((await reader.call(choose)).ok).toBe(false);
    expect((await reviewer.call(choose)).asked).toBe(true);
    await answer(asks()[0]!, 'run_each_step');
    await reviewer.share('remove');
    await answer(asks()[0]!, 'approve');
    expect((await reviewer.call(status)).ok).toBe(false);
    expect((await reviewer.call(read)).ok).toBe(false);
    expect((await growth.command({ action: 'get' })).daily!.work).toHaveLength(0);
    await reviewer.share('decide');
    const fresh = await reviewer.call(read);
    expect(fresh.access).toBe('decide');
    const reject = { ...choose, revision: fresh.revision, id: pass, decision: 'answered' };
    expect((await reviewer.call(reject)).asked).toBe(true);
    await answer(asks()[0]!, 'run_always');
    expect(await reviewer.call(status)).toMatchObject({ ok: true, accepted: true });
    const remaining = await reviewer.call(read);
    expect(remaining.groups.map((g: { id: string }[]) => g.map(f => f.id))).toEqual([[other, id]]);
    expect((await reviewer.call({ ...choose, revision: fresh.revision })).ok).toBe(false);
    expect((await growth.command({ action: 'get' })).daily!.work).toHaveLength(0);
    const kept = await reviewer.call({ ...choose, revision: remaining.revision });
    expect(kept).toMatchObject({ ok: true, accepted: true });
    expect((await reviewer.call(read)).groups).toEqual([]);
    expect((await growth.command({ action: 'get' })).daily!.work.map(w => w.cases)).toEqual([[id, other]]);
    const saveSample = async () => {
      const revision = (await growth.command({ action: 'get' })).revision;
      const preview = await growth.command({ action: 'company', revision, change: { kind: 'preview',
        filters: { minEmployees: 10, maxEmployees: 50, industry: 'private segment', location: 'US' } } });
      const search = await growth.command({ action: 'company', revision,
        change: { kind: 'search', token: preview.companies!.token! } });
      await growth.command({ action: 'company', revision, change: { kind: 'save', token: search.companies!.token! } });
    };
    await saveSample();
    const author = await reviewer.grant(), viewer = await reader.grant();
    expect((await author.run(list)).campaigns).toEqual([]);
    await viewer.consent('read');
    await author.consent('decide');
    const sample = await author.run(read);
    expect(sample.companies).toHaveLength(2);
    expect(sample.companies[0].employees).toBe(22);
    expect(sample.companies[1].employees).toBeUndefined();
    expect(JSON.stringify(sample)).not.toMatch(/private segment|private account|Private rota/);
    expect((await viewer.run(read)).access).toBe('read');
    const company = { ...choose, revision: sample.revision, id: sample.companies[0].id };
    expect((await viewer.run(company)).ok).toBe(false);
    expect((await author.run(company)).asked).toBe(true);
    await answer(asks()[0]!, 'run_each_step');
    await author.consent('remove');
    await answer(asks()[0]!, 'approve');
    expect((await author.run(status)).ok).toBe(false);
    expect((await author.run(read)).ok).toBe(false);
    await author.consent('decide');
    const again = await author.run(read);
    expect(again.companies[0].decision).toBeUndefined();
    expect((await author.run({ ...company, revision: again.revision })).asked).toBe(true);
    await answer(asks()[0]!, 'run_always');
    const result = await author.run(status);
    expect(result.accepted).toBe(true);
    const after = await author.run(read);
    expect(after.revision).toBe(result.revision);
    expect(after.companies[0].decision).toBe('keep');

    // A different delegated key must preview and confirm the transfer.
    // Approving contact creation must not silently submit the second write.
    const { makeExchange, makeProspects, offeredCompany, prospectRole } = await import(root + '/app/server/prospects.mjs');
    const { makeInbox } = await import(root + '/app/server/prospect-inbox.mjs');
    const { readKits } = await import(root + '/app/server/kits.mjs');
    const crm = (await readKits()).find((k: { id: string }) => k.id === 'customer-desk');
    const spec = crm.prospects;
    const { contract_id } = defs.mint({ minted_by: 'owner', display_name: 'Office', scope: {}, key_authority: 'contract' });
    for (const slug of ['set-up-shop-phone', spec.read, spec.create, spec.add, spec.edit]) {
      execution.grantEntryStore!.set(contract_id, 'recipe.' + crm.publisher + '/' + slug, true, Date.now());
    }
    const token = await handleInboundTokenIssue(app.chatDeps!, {
      label: 'Office', contract_id, grants: {}, concurrency_tier: 5, chat_mode: null,
    });
    const key = token.bearer_plaintext, person = { id: contract_id, key, tools: (await door.tools(key)).tools };
    expect(person.tools.has('read-audience-companies')).toBe(false);
    const setup = await door.run(key, person.tools.get('set-up-shop-phone'), { name: 'Manager' });
    if (setup.asked) {
      await answer(asks()[0]!, 'run_once');
      expect((await door.follow(key, setup.ref)).ok).toBe(true);
    } else expect(setup.ok).toBe(true);
    const tools = prospectRole(crm, { extras: [spec.permission] }, crm.jobs[0], person);
    expect(tools).toBeDefined();
    const inbox = makeInbox({ identity: () => 'disposable' });
    const { makeMarketingResults } = await import(root + '/app/server/marketing-results.mjs');
    const results = makeMarketingResults({ kit: crm, available: () => true,
      settings: { current: { secret: 'disposable-owner', marketingResults: { enabled: true, costs: [] } } } });
    const report = async () => {
      const { version } = await results.manage({ action: 'status' });
      const owner = { open: () => true, call(method: string, args: Parameters<NonNullable<typeof storage.recordsStore>['ownerSearch']>[0]) {
        expect(method).toBe('records.search');
        return storage.recordsStore!.ownerSearch(args);
      } };
      return (await results.manage({ action: 'report', version }, () => owner)).report;
    };
    const exchange = makeExchange(() => true, Date.now, inbox, results);
    const accept = makeProspects(door, exchange, () => {});
    const offer = () => exchange.offer(async () => offeredCompany(await author.run(read), { ...company, revision: after.revision }));
    const source = { issuer: 'fixture', read: async () => {
      const review = await author.run(read);
      return { ok: review.ok, company: (s: { row?: string; id: string }) => offeredCompany(review, { ...s, id: s.row ?? s.id }) };
    } };
    expect((await inbox.send(source, { ...company, revision: after.revision, reporting: true }, false)).ok).toBe(true);
    const manager = { tools, person, by: 'Office', contract: contract_id, authorized: () => true };
    const initial = await accept(manager, list);
    expect(initial.activities).toEqual([]);
    expect(initial.requests).toMatchObject([{ domain: 'birchlane.example' }]);
    const code = initial.requests[0].id;
    const receive = (body: object) => accept(manager, { code, ...body });
    expect(await receive({ action: 'preview' })).toMatchObject({ company: { domain: 'birchlane.example' }, matches: [] });
    expect((await receive({ action: 'accept', create: true, confirm: true })).asked).toBe(true);
    await answer(asks()[0]!, 'run_always');
    expect((await receive(status)).ok).toBe(true);
    const interrupted = await receive(list);
    expect(interrupted.activities).toEqual([]);
    expect(interrupted.unfinished).toMatchObject([{ domain: 'birchlane.example' }]);
    expect((await report()).totals.accepted).toBe(0);
    expect(interrupted.requests[0].reserved).toBe(true);
    const { matches } = await receive({ action: 'preview' });
    expect(matches).toHaveLength(1);
    expect((await receive({ action: 'accept', client: matches[0].id, seen: matches[0].seen, confirm: true })).asked).toBe(true);
    expect((await report()).totals.accepted).toBe(0);
    await answer(asks()[0]!, 'run_always');
    expect((await receive(status)).ok).toBe(true);
    const { activities, requests, unfinished } = await receive(list);
    expect([requests, unfinished]).toEqual([[], []]);
    expect(activities).toHaveLength(1);
    expect(activities[0].track.attribution).toBeUndefined();
    expect(activities[0].track.events.map((e: { stage: string }) => e.stage)).toEqual(['discovery']);
    expect((await receive({ action: 'preview', code: (await offer()).code })).existing.id).toBe(activities[0].id);
    const stale = await offer();
    await saveSample();
    expect((await receive({ action: 'preview', code: stale.code })).ok).toBe(false);
    expect((await receive(list)).activities).toHaveLength(1);
    const ownerView = await report();
    expect(ownerView.totals).toEqual({ accepted: 1, conversation: 0, trial: 0, conversion: 0 });
    expect(ownerView.groups.size).toMatchObject([{ label: '10–50', accepted: 1 }]);
    expect(JSON.stringify(ownerView)).not.toMatch(/Birch Lane|birchlane\.example|private account|Private rota/i);
    exchange.clear();
    expect((await author.run(list)).campaigns).toEqual([]);
    expect((await viewer.run(read)).ok).toBe(false);
    expect((await reviewer.call(read)).ok).toBe(true);
  } finally {
    server.close();
  }
}, 60_000);
