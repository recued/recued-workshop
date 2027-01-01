import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { launchGuide } from '../../shared/sample/launch.js';
import { shiftFile } from './operations.mjs';
import { shiftSummary } from './dashboard.mjs';
import { OwnerError } from './owner.mjs';

async function activity(folder, config, kit, since, at) {
  const { events } = launchGuide(kit.id);
  if (!kit.operations || !events.length) return 'manual';
  const labels = new Set(events.map(key => kit.operations.events[key]?.[1]).filter(Boolean));
  if (!labels.size) return 'manual';
  try {
    const book = JSON.parse(await readFile(shiftFile(folder, config), 'utf8'));
    let seen = false, limited = false;
    shiftSummary(book, kit, at, undefined, {
      record(e) { if (e.at > since && labels.has(e.what)) seen = true; },
      limited(oldest) { if (oldest > since) limited = true; },
    });
    return seen ? 'seen' : limited ? 'limited' : 'none';
  } catch (error) { return error.code === 'ENOENT' ? 'none' : 'unavailable'; }
}

// The only writes are local progress, never credentials, grants or work.
// A log entry cannot identify the owner's transaction or complete a step.
export function launchSteps({ folder, settings, kitNow, firstDay, goes, save, now }) {
  const fail = message => { throw new OwnerError('said', message); };
  return async (one, body) => {
    const config = settings.current, kit = kitNow();
    if (!kit?.training || !launchGuide(kit.id)) throw new OwnerError('not_yet');
    const current = () => config.firstAction ?? { stage: 'prepare', version: '' };
    let step = current();
    const { action } = body;
    const stale = () => fail('The guide changed. Refresh the guide to continue.');
    if (action !== 'read') {
      if (body.version !== step.version || body.confirmed !== true) stale();
      if (action === 'reset' && step.stage !== 'prepare') step = { stage: 'prepare' };
      else {
        if (goes() !== 'ok') fail('Reconnect to Recued before continuing.');
        if (action === 'begin' && step.stage === 'prepare') {
          if (!firstDay.checkedStaff(one))
            fail('Test a paired staff device in the opening checklist first. Results last 15 minutes.');
          step = { stage: 'verify', started: now() };
        } else if (action === 'finish' && step.stage === 'verify') step = { ...step, stage: 'done', completed: now() };
        else stale();
      }
      step.version = randomUUID();
      save({ firstAction: step });
    }
    const signal = step.stage === 'verify' ? await activity(folder, config, kit, step.started, now()) : undefined;
    if (config !== settings.current || current().version !== step.version) stale();
    return { progress: { ...step, signal, connected: goes() === 'ok',
      ...(step.stage === 'prepare' && { staffChecked: !!firstDay.checkedStaff(one) }) } };
  };
}
