import assert from 'node:assert/strict';
import { it } from 'node:test';
import { customerDirectory } from '../app/server/customers.mjs';
import { findCustomers } from '../app/page/blocks/customers.js';
import { readKits } from '../app/server/kits.mjs';

const kit = (await readKits()).find(k => k.id === 'auto-repair');
const access = kit.extras.find(extra => extra.customers);
const layout = kit.layout;
const customer = { id: 'known', revision: 0, name: 'Jesse Lee', mobile: '+1 (555) 0100', email: 'Jesse@example.org' };

function service(run) {
  const config = { extras: [access.recipe] };
  const me = { as: 'phone', person: { tools: new Set(access.recipes) } };
  const directory = customerDirectory({ kit, config, run });
  const ask = body => directory.handle(me, { layout, ...body });
  return { config, me, ask };
}

it('uses only the chosen role, active grant and layout, including while turning access off', async () => {
  const { config, me, ask } = service(() => assert.fail('no reads or writes expected'));
  const find = () => ask({ action: 'find', query: 'Lee' });
  await assert.rejects(ask({ action: 'find', query: 'Lee', layout: 'another' }), { status: 403 });
  await assert.rejects(ask({ action: 'find', query: '  ' }), { status: 400 });
  me.as = 'wall';
  await assert.rejects(find, { status: 403 });
  me.as = 'phone';
  config.halfway = [access.recipe];
  await assert.rejects(find, { status: 403 });
  config.halfway = [];
  config.extras = [];
  await assert.rejects(find, { status: 403 });
  config.extras = [access.recipe];
  me.person.tools.delete(access.recipe);
  await assert.rejects(find, { status: 403 });
});

it('compares all pages, keeps ambiguous matches separate and returns only the directory fields', async () => {
  const { ask } = service(async (_, recipe, { cursor }) => {
    assert.equal(recipe, access.recipe);
    return { ok: true, answer: !cursor ? { customers: [{ ...customer, details: 'private' }], cursor: 'more' } :
      { customers: [{ ...customer, name: 'Other person', email: '', id: 'other' }] } };
  });
  const search = params => findCustomers(cursor => ask({ ...params, cursor }), () => {}, () => true);
  const { rows } = await search({ action: 'compare', name: ' Jesse  Lee ', mobile: '15550100', email: 'jesse@EXAMPLE.ORG' });
  assert.deepEqual(rows[0], { ...customer, reasons: ['mobile', 'email', 'name'] });
  assert.deepEqual(rows[1].reasons, ['mobile']);
  assert.equal((await search({ action: 'find', query: '555-01' })).matched, 2);
  assert.equal((await search({ action: 'find', query: 'lee' })).matched, 1);
});

it('stops an incomplete comparison without offering a false new contact', async () => {
  const page = cursor => ({ count: 10, matches: [], cursor });
  await assert.rejects(findCustomers(() => page('same'), () => {}, () => true), /stopped/);
  await assert.rejects(findCustomers(cursor => {
    if (cursor) throw new Error('disconnected');
    return page('more');
  }, () => {}, () => true), /disconnected/);
  assert.equal(await findCustomers(() => assert.fail(), () => {}, () => false), null);
});

it('withholds an in-flight page when the owner withdraws directory access', async () => {
  const { config, ask } = service(async () => {
    config.extras = [];
    return { ok: true, answer: { customers: [customer] } };
  });
  await assert.rejects(ask({ action: 'find', query: 'Lee' }), { status: 403 });
});
