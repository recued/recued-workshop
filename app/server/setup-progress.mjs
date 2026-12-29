/** The local guide can remember preferences, never authority. This file is
 * separate from live settings and the unfinished-contract cleanup journal. */
import { accessSync, constants, lstatSync, readFileSync, rmSync, statfsSync, statSync } from 'node:fs';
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

export const preferences = (kit, setup) => ({
  ...(kit.guide ? { photo_setup: photoChoices(setup.plan) } : kit.intro ? { startPlan: choices(kit, setup.plan) } : {}),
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
