/** The owner chooses when to contact the two release services. Recued
 * decides which signed release can be applied on this computer. */
import { button, group, h, icon, working } from './ui.js';

const help = (...parts) => h('p', { class: 'help' }, parts);
const row = (...parts) => h('div', { class: 'row' }, parts);
const item = (title, description, good) => h('div', { class: 'plan-line ' + (good ? 'ok' : 'need') },
  icon(good ? 'check' : 'waiting'), h('div', {}, h('strong', {}, title), help(description)));
const action = (text, task, kind = 'plain') => button(text, (e) => working(e.currentTarget, task), { kind });
const releases = () => h('a', { target: '_blank', rel: 'noopener noreferrer',
  href: 'https://github.com/recued/recued-workshop/releases/latest' }, 'View Workshop releases');
const tick = (control, text) => h('label', { class: 'field check' }, control, h('span', {}, text));
const choices = (items) => h('ol', { class: 'care-steps' }, items.map((text) => h('li', {}, text)));

const workshopSteps = (review) => {
  const { available, desktop, windows } = review;
  const mac = desktop === 'mac';
  const text = {
    newer: 'Workshop ' + available.latest + ' is available.',
    same: 'This is the current Workshop release.',
    ahead: 'This copy is newer than the published version ' + available.latest + '. Keep this copy.',
    unknown: 'Workshop could not check the published version. Check the release page before downloading.',
  };
  return [help(text[available.status]),
    h('details', {}, h('summary', {}, 'How to update Workshop safely', icon('next')), choices([
      'Sync each device and pause imports. Make a fresh Workshop backup and a separate Recued backup.',
      mac ? 'Get the download for this Mac from Workshop releases and open it. Keep the previous download.' :
        desktop ? 'Get the ZIP for this computer from Workshop releases. Extract it into a new folder. Keep the previous folder.' :
        windows ? 'Keep a copy of your current program folder. Get the new installer from Workshop releases.' :
          'Keep a copy of the current source folder. Get the new version from the Workshop project.',
      mac ? 'In the menu of Recued Workshop, choose Stop Workshop. Drag the new Recued Workshop into your Applications folder and choose Replace. Then open it. Use the same computer account.' :
        desktop ? 'Double-click Stop Workshop.cmd in the old folder, then Open Workshop.cmd in the new one. Use the same computer account.' :
        windows ? 'Stop Workshop. Run the installer from outside the existing folder.' :
          'Stop Workshop. In the new source folder run npm ci --omit=dev, then npm run manager.',
      'Reopen setup and check the version and your saved settings. Test a staff device before resuming work.',
      mac ? 'If the new app will not open, put the previous one back the same way. Check pack versions before using an older app.' :
        'If the new app will not open, stop it before reopening the previous folder. Check pack versions before using an older app.',
    ]))];
};

const packAdvice = {
  missing: 'Missing. Review installed packs in Recued.',
  publisher: 'Different publisher. Verify the pack in Recued before proceeding.',
  older: 'Update this pack in Recued first.',
  newer: 'This pack needs a newer Workshop.',
  unknown: 'Could not confirm this pack.',
};
export const backupAdvice = (health) => {
  const state = { current: 'Within your time limit', due: 'Overdue', waiting: 'Waiting for the first check', unavailable: 'Unknown' };
  return health.monitoring === 'active' ? [
    item('Scheduled Recued backup', state[health.backup], health.backup === 'current'),
    item('Recovery test', state[health.recovery], health.recovery === 'current'),
  ] : help({ not_configured: 'Scheduled Recued backups are not set up.', paused: 'Scheduled Recued backups are paused.',
    unavailable: 'Recued could not confirm scheduled backups.' }[health.monitoring]);
};
const serverSteps = (review) => {
  const { recued: check, local } = review;
  const status = {
    'up-to-date': 'Recued is up to date.',
    'update-available': check.version ? 'Recued ' + check.version + ' is available.' : 'Review the available release in Recued.',
    'launcher-outdated': 'Update the launcher in Recued first.',
    replay: 'Recued rejected an older release list. Wait and check again.',
    'bad-signature': 'Recued could not verify the release. Keep your current version.',
    'not-configured': 'Use the update method for this Recued installation.',
    unknown: 'Could not confirm the latest Recued version. Check your connection and try again.',
  };
  return [h('strong', {}, check.current ? 'Recued ' + check.current : 'Recued'), help(status[check.status]),
    check.urgent && help('Your current version is below the supported minimum. Plan an update soon.'),
    check.migration && help('This release changes the database. Recovery may require an earlier snapshot.'),
    check.major && help('Update this one in Recued, under Settings → Updates. It counts as a major version, so Recued asks twice. After “Confirm update”, also choose “Update anyway (major)”.'),
    !local && help(review.additional ? 'To manage shared Recued updates, open the first app in Workshop apps.' :
      'The owner of this Recued server manages its updates.'),
    review.otherBackups && help('Finish setup or make a fresh verified backup for ' + review.otherBackups.join(', ') + '. Then check again here.'),
    local && !check.major && check.version && !review.confirmation && !review.needsBackup && help('Review the connection, packs and any pending update in Recued.'),
    check.rollback && help('Recued has a rollback record for ' + check.rollback + '. Review recovery in Recued before reverting.'),
    h('strong', {}, 'App packs'), check.packs.map((pack) =>
      item(pack.name + (pack.version != null ? ' · v' + pack.version : ''), pack.state === 'ok' ? 'Compatible' :
        packAdvice[pack.state] + (pack.expected ? ' This app uses v' + pack.expected + '.' : ''), pack.state === 'ok')),
    h('strong', {}, 'Business records'), backupAdvice(check.backup),
    help('Make a separate backup in Recued before updating. Enter your recovery words only in Recued.')];
};

const outcome = (update) => {
  const message = {
    applying: 'Recued accepted the update. It may take a few minutes.',
    restarting: 'Recued is restarting. Check again when it reconnects.',
    waiting_for_restart: 'Recued is waiting to restart. Check the result after it restarts.',
    unknown: 'The connection ended before Recued confirmed the update. Check the result before doing anything else.',
    unreadable: 'Workshop could not read the last update status. Check Recued before trying another update.',
    completed: 'Recued confirmed the update. Check readiness and test staff access before reopening.',
    reverted: 'Recued reverted the update. Review the issue in Recued before trying again.',
    closed_unresolved: 'Recued closed this update without a confirmed result. Verify the running version in Recued.',
    'review-stale': 'The release changed. Check for updates again.',
    'insufficient-storage': 'Free some disk space and check for updates again.',
    busy: 'Another update is in progress. Check Recued before trying again.',
    'verify-failed': 'Recued could not verify the download. Keep your current version.',
  };
  return [h('strong', {}, update.to ? 'Recued ' + update.from + ' → ' + update.to : 'Recued update'),
    help(message[update.status] ?? 'Recued declined this update. Check the release and try again in Recued.')];
};

export const updatesPanel = ({ data, request, makeCopy, onStatus }) => {
  const result = h('div', { class: 'care-result', role: 'status' });
  const history = h('div', { class: 'care-result', role: 'status' });
  let generation = 0;
  const report = (reply) => {
    const { update } = reply;
    if (!update) return;
    onStatus(update);
    const again = action('Check update result', async () => {
      const got = await request('follow');
      if (got) report(got);
    });
    history.replaceChildren(...outcome(update));
    if (reply.uncertain) history.append(help('The outcome is still unknown. Check again when Recued is running. Do not repeat the update.'));
    if (reply.refused) history.append(help('Recued could not close this check. An update may still be running. Check the result again later.'));
    if (update.pending && update.status !== 'unreadable') history.append(row(again));
    if (reply.unresolved) history.append(h('details', {}, h('summary', {}, 'Still no result after restarting?', icon('next')),
      help('Verify the running version in Recued first. If the update has ended, you can ask Recued to close this check. This leaves the outcome unconfirmed.'),
      action('Close unresolved check', async () => {
        if (!confirm('Have you checked the running version in Recued? Close this check without marking the update successful?')) return;
        const got = await request('close-update', { confirmed: true, confirmation: reply.unresolved });
        if (got) report(got);
      }, 'quiet')));
  };
  report(data);
  const consent = (review) => {
    const synced = h('input', { type: 'checkbox' }), records = h('input', { type: 'checkbox' }), rollout = h('input', { type: 'checkbox' });
    const { confirmation, recued } = review;
    const ready = () => synced.checked && records.checked && (!recued.staged || rollout.checked);
    const apply = action('Update Recued to ' + recued.version, async () => {
      if (!ready() || !confirm('Update Recued to ' + recued.version + ' now? Staff and customers may briefly lose access during the restart.')) return;
      ++generation;
      result.replaceChildren(help('Checking the release and your backup again…'));
      const got = await request('apply', { confirmation, synced: synced.checked, records: records.checked, rollout: rollout.checked });
      result.replaceChildren();
      if (got) report(got);
      else result.append(help('Check the last update status before trying again. Reopen setup if the connection dropped.'));
      history.scrollIntoView({ block: 'nearest' });
    }, 'main');
    apply.disabled = true;
    for (const box of [synced, records, rollout]) box.onchange = () => { apply.disabled = !ready(); };
    return group('Before restarting Recued', help('Workshop backup verified. The update affects everyone using this Recued server. Allow time for a restart.'),
      tick(synced, 'Staff have synced their devices. Work and imports are paused.'),
      tick(records, 'I have a current, separate backup of the records in Recued.'),
      recued.staged && tick(rollout, 'This release is rolling out in stages' + (recued.percent !== undefined ? ' (' + recued.percent + '%)' : '') +
        '. I want to update this computer now.'), apply);
  };
  const check = action('Check for updates', async () => {
    const turn = ++generation;
    result.replaceChildren(help('Checking Workshop, Recued and your app packs…'));
    const got = await request('review');
    if (turn !== generation || !result.isConnected) return;
    if (!got) { result.replaceChildren(help('Update check incomplete. Try again when Recued is available.')); return; }
    report(got);
    const r = got.review;
    result.replaceChildren(h('div', { class: 'care-result' }, workshopSteps(r), serverSteps(r),
      r.needsBackup && [help('Make a verified backup of your current Workshop files, then check for updates again.'),
        row(button('Go to backup', makeCopy))], r.confirmation && consent(r)));
  });
  return group('Updates and recovery', history, help('Workshop ' + data.workshop + ' · Check GitHub for Workshop releases and ask Recued about its updates, app packs and scheduled backups.'),
    row(check, releases()), result);
};
