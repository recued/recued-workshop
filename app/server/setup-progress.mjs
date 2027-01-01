import { serviceMenu } from '../../shared/sample/menu.js';
/** The local guide can remember preferences, never authority. This file is
 * separate from live settings and the unfinished-contract cleanup journal. */
import { accessSync, constants, lstatSync, readFileSync, rmSync, statfsSync, statSync } from 'node:fs';
import { blueprint } from '../../shared/sample/blueprint.js';
import { dirname, join } from 'node:path';
import { writePrivately } from './config.mjs';
import { choices } from './onboarding.mjs';
import { OwnerError } from './owner.mjs';
import { CORNERS, FONTS, SPACING } from '../page/look.js';

export const photoChoices = (plan) => {
  const { capture, signup, delivery } = plan ?? {};
  if (!['camera', 'phone', 'both'].includes(capture) || !['selfie', 'staff', 'group', 'library'].includes(signup) ||
      !['link', 'email', 'later', 'zip'].includes(delivery)) throw new OwnerError('other');
  return { capture, signup, delivery };
};

export const appearanceOf = (value) => {
  const { name, accent, font, corners, spacing } = value ?? {};
  if (typeof name !== 'string' || name.trim().length < 1 || name.length > 60 || /[\x00-\x1f\x7f]/.test(name) ||
      typeof accent !== 'string' || !/^#[\da-f]{6}$/i.test(accent) ||
      ![[font, FONTS], [corners, CORNERS], [spacing, SPACING]].every(([key, list]) => typeof key === 'string' && Object.hasOwn(list, key))) {
    throw new OwnerError('said', 'Check the display name and appearance choices.');
  }
  return { name: name.trim(), accent, font, corners, spacing };
};

const plain = (text, limit) => typeof text === 'string' && text.trim() && text.length <= limit &&
  !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(text);
export const openingList = (kit, value) => {
  const fail = () => { throw new OwnerError('said', 'Use a short template name and 1 to 10 tasks with roles from this app.'); };
  if (!plain(value?.name, 60) || !Array.isArray(value.tasks) || !value.tasks.length || value.tasks.length > 10) fail();
  const tasks = value.tasks.map((task) => {
    if (!plain(task?.text, 160) || Object.keys(task).some((field) => !['role', 'text'].includes(field)) ||
      !(task.role === 'owner' || kit.jobs.some((job) => job.as === 'phone' && job.id === task.role))) fail();
    return { role: task.role, text: task.text.trim() };
  });
  return { name: value.name.trim(), tasks, done: [] };
};

const sampleMenuOf = input => {
  try { return serviceMenu(input); }
  catch { throw new OwnerError('said', 'Review the starting services and prices.'); }
};
const sampleFormOf = input => {
  try { return blueprint(input); }
  catch { throw new OwnerError('said', 'Review the starting form and price.'); }
};
export const preferences = (kit, setup) => ({
  ...(kit.guide ? { photo_setup: photoChoices(setup.plan) } : kit.intro ? { startPlan: choices(kit, setup.plan) } : {}),
  ...(setup.sampleMenu != null && { sampleMenu: sampleMenuOf(setup.sampleMenu) }),
  ...(setup.sampleForm != null && { sampleForm: sampleFormOf(setup.sampleForm) }),
  ...(setup.checklist != null && { setupChecklist: openingList(kit, setup.checklist) }),
  ...(setup.appearance != null && { pendingLook: appearanceOf(setup.appearance) }),
});

const month = 30 * 86_400_000;
export const setupProgress = ({ folder, kits, now }) => {
  const file = join(folder, 'setup-progress.json');
  const clear = () => rmSync(file, { force: true });
  const select = (input) => {
    const kit = kits.find((candidate) => candidate.id === input?.kit);
    if (!kit || typeof input.start !== 'boolean') throw new OwnerError('other');
    const plan = preferences(kit, input);
    return { kit: kit.id, plan: plan.startPlan ?? plan.photo_setup ?? null, start: input.start,
      ...(plan.sampleMenu && { sampleMenu: plan.sampleMenu }),
      ...(plan.sampleForm && { sampleForm: plan.sampleForm }),
      ...(plan.setupChecklist && { checklist: plan.setupChecklist }),
      ...(plan.pendingLook && { appearance: plan.pendingLook }) };
  };
  const save = (input) => {
    const draft = select(input);
    writePrivately(file, JSON.stringify({ ...draft, saved: now() }) + '\n');
  };
  const read = () => {
    try {
      const info = lstatSync(file, { throwIfNoEntry: false });
      if (!info) return null;
      if (!info.isFile() || info.size > 16384) return null;
      const entry = JSON.parse(readFileSync(file, 'utf8'));
      if (!Number.isSafeInteger(entry?.saved) || now() - entry.saved > month) { clear(); return null; }
      return { ...select(entry), saved: entry.saved };
    } catch { return null; }
  };
  return { clear, save, read };
};

/** An existing file in place of a folder and an unwritable parent are common
 * when moving to a new computer. Inspect the nearest parent without creating
 * the media folder before the owner approves installation. */
export const canStore = (directory) => {
  try {
    let path = directory;
    while (!lstatSync(path, { throwIfNoEntry: false })) {
      if (dirname(path) === path) return false;
      path = dirname(path);
    }
    if (!statSync(path).isDirectory()) return false;
    accessSync(path, constants.W_OK | constants.X_OK);
    return statfsSync(path).bavail > 0;
  } catch { return false; }
};
