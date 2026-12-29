/** Portable templates contain instructions and preferences only. They have
 * no way to grant access, publish a layout or ask Recued to do work. */
import { randomUUID } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writePrivately } from './config.mjs';
import { OwnerError } from './owner.mjs';
import { hashOf } from './secrets.mjs';
import { appearanceOf, openingList, preferences } from './setup-progress.mjs';

const format = 'recued-workshop-template';
const limit = 30;
const fingerprint = (value) => hashOf(JSON.stringify(value));
const deny = (text) => { throw new OwnerError('said', text); };
const stale = () => deny('These choices changed or the preview expired. Open setup templates and review them again.');
const fields = (value, names) => {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some((name) => !names.includes(name)))
    deny('This file contains unsupported settings. Choose a Workshop setup template.');
};
export const templateOf = (kit, input) => {
  fields(input, ['format', 'version', 'kit', 'name', 'plan', 'tasks', 'style']);
  if (input.format !== format || input.version !== 1) deny('Choose a supported Workshop setup template file.');
  if (input.kit !== kit.id) deny('This template belongs to another app. Select the matching app first.');
  if (Buffer.byteLength(JSON.stringify(input)) > 16384) deny('This template is too large.');
  const { name, tasks } = openingList(kit, input);
  fields(input.plan, kit.guide ? ['capture', 'signup', 'delivery'] : ['preset', 'options']);
  let plan;
  try {
    const choice = preferences(kit, { plan: input.plan });
    plan = choice.startPlan ?? choice.photo_setup;
  } catch { deny('This template uses choices that are unavailable in this version of the app.'); }
  const result = { format, version: 1, kit: kit.id, name, plan, tasks };
  if (input.style !== undefined) {
    fields(input.style, ['accent', 'font', 'corners', 'spacing']);
    const { accent, font, corners, spacing } = appearanceOf({ ...input.style, name });
    result.style = { accent, font, corners, spacing };
  }
  return result;
};
const starters = (kit) => kit.templates.map(({ name, tasks, plan, accent }) => {
  const { font = 'system', corners = 'soft', spacing = 'normal' } = kit.pack.layout.look ?? {};
  return templateOf(kit, { format, version: 1, kit: kit.id, name, plan, style: { accent, font, corners, spacing },
    tasks: tasks.map(([role, text]) => ({ role, text })) });
});
const keyFor = (kit) => kit.guide ? 'photo_setup' : 'startPlan';

export const makeTemplates = ({ folder, kits, settings, save, now, shop }) => {
  // A library belongs to this computer. Keep separate files for each app
  // so setting up a different app cannot rewrite somebody else's choices.
  const library = (kit) => {
    const path = join(folder, 'templates-' + kit.id + '.json');
    const failed = () => deny('Could not read your saved templates. The original file is unchanged.');
    const entry = lstatSync(path, { throwIfNoEntry: false });
    let saved = [];
    if (entry) {
      if (!entry.isFile() || entry.size > 524288) failed();
      try {
        const list = JSON.parse(readFileSync(path, 'utf8'));
        if (!Array.isArray(list) || list.length > limit) failed();
        saved = list.map((item) => templateOf(kit, item));
      } catch { failed(); }
    }
    return { saved, write: () => writePrivately(path, JSON.stringify(saved) + '\n') };
  };
  const current = (kit) => {
    const config = settings.current, key = keyFor(kit);
    return { [key]: config[key] ?? null, pendingLook: config.pendingLook ?? null, setupChecklist: config.setupChecklist ?? null };
  };
  const active = (kit) => {
    const state = current(kit), revision = fingerprint(state);
    return { revision, checklist: state.setupChecklist, undo: settings.current.beforeTemplate?.after === revision };
  };
  const designName = (kit) => settings.current?.pendingLook?.name ?? shop()?.layouts().get(kit.layout)?.layout.name ?? kit.pack.layout.name;
  const run = (one, body) => {
    const kit = kits.find((k) => k.id === body.kit);
    if (!kit?.templates || (settings.current && settings.current.industry !== kit.id)) deny('Choose the matching app.');
    const { action } = body;
    if (action === 'list') {
      const defaults = starters(kit);
      try {
        return { defaults, saved: library(kit).saved.map((item) => ({ id: fingerprint(item), item })) };
      } catch { return { defaults, saved: [], unreadable: true }; }
    }
    if (action === 'delete') {
      const { saved, write } = library(kit);
      const index = saved.findIndex((item) => fingerprint(item) === body.id);
      if (index < 0 || body.confirmed !== true) stale();
      saved.splice(index, 1);
      write();
      return {};
    }
    if (action === 'preview') {
      one.template = null;
      const item = templateOf(kit, body.template);
      const previous = settings.current ? active(kit).revision : null;
      if (previous && previous !== body.revision) stale();
      const review = randomUUID();
      one.template = { review, item, previous, name: designName(kit), until: now() + 15 * 60_000 };
      return { review, item };
    }
    if (action === 'save' || action === 'apply') {
      const seen = one.template;
      if (!seen || seen.review !== body.review || seen.item.kit !== kit.id || seen.until <= now()) stale();
      const { item } = seen;
      if (action === 'save') {
        const { saved, write } = library(kit);
        const index = body.replace === undefined ? -1 : saved.findIndex((t) => fingerprint(t) === body.replace);
        if (body.replace !== undefined && (index < 0 || body.confirmed !== true)) stale();
        if (index < 0 && saved.length >= limit) deny('You can keep 30 templates for this app. Download or remove an older one first.');
        if (saved.some((t, i) => index !== i && t.name.toLowerCase() === item.name.toLowerCase())) deny('You have a template with that name. Edit the name to save a new copy.');
        if (index < 0) saved.push(item);
        else saved[index] = item;
        write();
        return {};
      }
      one.template = null;
      if (!settings.current || active(kit).revision !== seen.previous || designName(kit) !== seen.name) stale();
      const before = current(kit);
      const next = { ...before, ...preferences(kit, { plan: item.plan, checklist: item,
        ...(item.style && { appearance: { name: seen.name, ...item.style } }) }) };
      save({ ...next, beforeTemplate: { before, after: fingerprint(next) } });
      return {};
    }
    if (!settings.current) stale();
    const state = active(kit);
    if (body.revision !== state.revision) stale();
    if (action === 'undo' && state.undo) {
      const { before } = settings.current.beforeTemplate, key = keyFor(kit);
      save({ [key]: before[key], pendingLook: before.pendingLook, setupChecklist: before.setupChecklist, beforeTemplate: null });
      return {};
    }
    const { checklist } = state;
    if (action === 'task' && checklist && Number.isInteger(body.index) && checklist.tasks[body.index] && typeof body.done === 'boolean') {
      const done = new Set(checklist.done);
      if (body.done) done.add(body.index); else done.delete(body.index);
      save({ setupChecklist: { ...checklist, done: [...done].sort((a, b) => a - b) } });
      return { active: active(kit) };
    }
    if (action === 'remove' && checklist && body.confirmed === true) {
      save({ setupChecklist: null, beforeTemplate: null });
      return {};
    }
    stale();
  };
  return { run, active };
};
