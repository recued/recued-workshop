/** A source checkout can try the new industry before its packs reach the marketplace.
 *  The same local-only Recued, temporary data and mail sink as the browser walkthrough. */
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { readKits } from '../../app/server/kits.mjs';
import { makePerson } from '../../test/helpers/person.mjs';
import { RECUED } from '../../test/helpers/recued.mjs';
import { startShop } from '../../test/helpers/shop.mjs';

const kit = (await readKits()).find((one) => one.id === 'event-photos');
const people = { Board: kit.keys.screens, Page: kit.keys.customers, Organiser: [...kit.jobs[0].recipes, 'email-event-photos', 'scan-event-photos', 'save-event-scan'] };
const end = new Promise((done) => {
  process.stdin.once('data', done);
  process.stdin.once('end', done);
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(signal, done);
});
console.log('Starting a temporary Recued on this computer. Use sample pictures only.');
// Only the portrait is a real reference. Recued's other detector fixture is a suit patch.
const fixture = join(RECUED, 'backend/server/src/__tests__/fixtures/photo-attribution-live');
const camera = await mkdtemp(join(tmpdir(), 'Workshop sample photos '));
let shop;
try {
  const portrait = join(fixture, 'roster', '002 - Tom.jpg');
  await copyFile(portrait, join(camera, 'Portrait 1.jpg'));
  await sharp(portrait).jpeg({ quality: 91 }).toFile(join(camera, 'Portrait 2.jpg'));
  await copyFile(join(fixture, 'event/group.jpg'), join(camera, 'Wide.jpg'));
  process.env.WORKSHOP_CAMERA_FOLDER = camera;
  shop = await startShop({ packs: ['shop-app', kit.pack.slug], people, mailbox: 'preview', runs: [['event-photo-mailbox', { mailbox: 'preview' }]] });
  shop.config.extras = ['scan-event-photos'];
  const { floor } = shop, organiser = floor.people.Organiser;
  await floor.owner('contract.grant.write', { contract_id: organiser.contract_id, entry_key: 'data.mail', granted: true });
  for (const who of Object.keys(people)) await floor.allowAhead(who);
  const desk = await makePerson(shop, 'Organiser', kit.layout);
  const album = 'sample-night';
  await desk.run('start-photo-event', { title: 'Annual Awards Night', tap: album });
  const { url } = await desk.post(`/api/album?layout=${kit.layout}&album=${album}&action=invite`, {});
  for (const [index, name] of ['Sam Rivera', 'James Wong', 'Emily Tan', 'David Lee', 'Anna Lim'].entries()) {
    const tap = `sample-guest-${index}`;
    const guest = { tap, name, email: `person${index}@example.org`, consent: true };
    if (index === 0) {
      const photo = (await readFile(portrait)).toString('base64');
      const response = await fetch(url + '/submit', { method: 'POST', headers: { origin: shop.customer, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' },
        body: JSON.stringify({ ...guest, photo }) });
      if (!(await response.json()).ok) throw new Error('Could not check in the sample guest.');
    } else await desk.run('check-in-person', { album, ...guest });
    if (index >= 3) await desk.run('mark-photo-needed', { album, id: tap, tap: `sample-note-${index}`, notice: index === 3 ? 'Eyes closed' : 'taken', seen: 0 });
  }
  console.log('Open this organiser link in a private browser window on this computer.\n' + shop.linkFor('Organiser'));
  console.log('Enter a staff name and press Start. Try Attached folder → Import and scan → Review matches → By guest.');
  console.log('The demo uses two exports of one portrait and a wider photo with an extra detection on a suit patch.');
  console.log('Customer links work on this computer only. Mail stays in a local test mailbox.\nPress Enter to stop and discard the preview.');
  await end;
} finally {
  process.stdin.pause();
  await shop?.stop();
  await rm(camera, { recursive: true, force: true });
}
