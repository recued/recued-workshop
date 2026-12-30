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

it('uses the real v5 recipes and checks access again between contract and operation approvals', async () => {
  const { makeDoor } = await import(root + '/app/server/door.mjs');
  const { makeShortlist } = await import(root + '/app/server/shortlist.mjs');
  const { default: kit } = await import(root + '/industries/marketing-desk/kit.mjs');
  const { app, storage, execution, ingress, install, asks, answer } =
    await composedServer([GROWTH_PACK, 'shop-app', 'marketing-desk'].map(pack));
  for (const slug of [GROWTH_PACK, 'shop-app', 'marketing-desk']) await install(slug);
  const defs = execution.contractDefinitionStore!;
  const common = { db: storage.db, workspace: storage.serverInstanceId, key: app.keys!.keyProvider('chat') };
  const growth = createGrowth({ ...common, ...growthPack(app.contractStoreRef!, storage.recipeStore),
    deskContracts: () => deskContracts(defs, Date.now()), available: () => true, activate: () => true,
    reads: () => true, ai: () => false, generate: async () => { throw Error('Unexpected model call'); },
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
    const review = makeShortlist(door);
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
      return { share, call };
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
  } finally {
    server.close();
  }
}, 60_000);
