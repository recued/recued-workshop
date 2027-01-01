/** Every pack that an app can ask for goes onto a real Recued the way the setup page brings it there: what each industry starts with, and what is turned on
 *  later. What Recued wants to know before an install differs from pack to pack, and a made-up Recued asks only what somebody thought of. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, it } from 'node:test';
import { putPacks } from '../../app/server/install.mjs';
import { readKits } from '../../app/server/kits.mjs';
import { HOMES, ROOT } from '../../shared/build.mjs';
import { startFloor } from '../helpers/shop.mjs';

let floor;
before(async () => { floor = await startFloor({ market: true, always: false }); await floor.open(); });
after(() => floor?.stop());

it('⛔ every pack of every app installs, and only HubSpot and Xero have to allow something first', async () => {
  const owner = { call: (method, params) => floor.owner(method, params) }, kits = await readKits(), asked = {};
  const there = async () => Object.fromEntries((await owner.call('packs.list')).installed_versions.map(({ slug, version }) => [slug, version]));
  // Recued's own packs that a shop has to have before it can begin.
  for (const { slug, needs } of kits.flatMap((kit) => kit.brings).filter((one) => one.missing && one.publisher === 'recued-core')) {
    const { result } = await owner.call('packs.installBySlug', { slug, granted_permissions: needs }); assert.equal(result.ok, true, `${slug}: ${JSON.stringify(result.failure)}`);
  }
  const all = kits.flatMap((kit) => [[kit.name, kit], ...kit.extras.filter((extra) => extra.packs).map((extra) => [`${kit.name}: ${extra.name}`, extra.packs, extra.connection?.service])]);
  // Work from another app is linked only once that app shares its customers, so it has its turn after that one.
  let wanted = all;
  while (wanted.length > 0) {
    const later = [];
    for (const [name, packs, service] of wanted) {
      const put = (agreed) => putPacks(owner, packs, { service, agreed });
      await put().catch((error) => { if (error.why !== 'allow') throw error; asked[name] = error.wants; return put(error.wants); })
        .catch((error) => { if (!packs.brings.some(({ missing }) => missing === error.message)) throw new Error(`${name}: ${error.message}`); later.push([name, packs, service]); });
    }
    assert.ok(later.length < wanted.length, `these never had their turn: ${later.map(([name]) => name)}`); wanted = later;
  }
  assert.deepEqual(Object.keys(asked).sort(), ['Auto Repair: Invoices in Xero', 'Customer Desk: Use a connected HubSpot account']);
  assert.deepEqual(asked['Customer Desk: Use a connected HubSpot account'], ['crm.objects.contacts.read']); assert.ok(asked['Auto Repair: Invoices in Xero'].includes('accounting.invoices'));
  // Often the owner connects the service only after that, and turns it on once more. Nothing new is wanted then, so nothing is asked.
  for (const [, packs, service] of all.filter(([name]) => asked[name])) await putPacks(owner, packs, { service });
  const have = await there(); for (const home of HOMES) { const { slug, version } = JSON.parse(readFileSync(join(ROOT, home, 'pack.json'), 'utf8')); assert.equal(have[slug], version, slug); }
});
