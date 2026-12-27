/** A source checkout can try the new industry before its packs reach the marketplace.
 *  The same local-only Recued, temporary data and mail sink as the browser walkthrough. */
import { readKits } from '../../app/server/kits.mjs';
import { makePerson } from '../../test/helpers/person.mjs';
import { startShop } from '../../test/helpers/shop.mjs';

const kit = (await readKits()).find((one) => one.id === 'event-photos');
const people = { Board: kit.keys.screens, Page: kit.keys.customers, Organiser: [...kit.jobs[0].recipes, 'email-event-photos'] };
const end = new Promise((done) => {
  process.stdin.once('data', done);
  process.stdin.once('end', done);
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(signal, done);
});
console.log('Starting a temporary Recued on this computer. Use sample pictures only.');
const shop = await startShop({ packs: ['shop-app', kit.pack.slug], people, mailbox: 'preview', runs: [['event-photo-mailbox', { mailbox: 'preview' }]] });
try {
  const { floor } = shop, organiser = floor.people.Organiser;
  await floor.owner('contract.grant.write', { contract_id: organiser.contract_id, entry_key: 'data.mail', granted: true });
  for (const who of Object.keys(people)) await floor.allowAhead(who);
  const desk = await makePerson(shop, 'Organiser', kit.layout);
  const album = 'sample-night';
  await desk.run('start-photo-event', { title: 'Annual Awards Night', tap: album });
  for (const [index, name] of ['Sarah Chen', 'James Wong', 'Emily Tan', 'David Lee', 'Anna Lim'].entries()) {
    const tap = `sample-guest-${index}`;
    await desk.run('check-in-person', { album, tap, name, email: `person${index}@example.org`, consent: true });
    if (index >= 3) await desk.run('mark-photo-needed', { album, id: tap, tap: `sample-note-${index}`, notice: index === 3 ? 'Eyes closed' : 'taken', seen: 0 });
  }
  console.log('Open this organiser link in a private browser window on this computer.\n' + shop.linkFor('Organiser'));
  console.log('Enter a staff name and press Start. Customer links work on this computer only. Mail stays in a local test mailbox.\nPress Enter to stop and discard the preview.');
  await end;
} finally {
  process.stdin.pause();
  await shop.stop();
}
