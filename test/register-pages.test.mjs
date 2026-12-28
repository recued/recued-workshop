import { it } from 'node:test';
import assert from 'node:assert/strict';
import { registerPages } from '../app/page/register-pages.js';

it('finishes each list independently, refusing incomplete or inconsistent results', async () => {
  const page = (data) => ({ ok: true, answer: { who: 'office', continuation: {}, ...data } });
  const first = page({ clients: [{ id: '1' }], items: [{ id: '1' }], continuation: { clients: 'c', items: 'i' } });
  const next = (name, cursor) => name === 'first' ? first : page({ [name]: [{ id: cursor }] });
  const all = await registerPages(next);
  assert.deepEqual(all.answer, { who: 'office', clients: [{ id: '1' }, { id: 'c' }], items: [{ id: '1' }, { id: 'i' }] });
  for (const broken of [page({ clients: [] }), page({ clients: [{ id: '1' }] }), page({ who: 'other', clients: [{ id: '2' }] }),
    page({ clients: [{ id: '2' }], continuation: { clients: 'c' } }), { ok: false, why: 'out' }]) {
    const result = await registerPages((name) => name === 'first' ? first : broken);
    assert.equal(result.ok, false);
    assert.equal(result.answer, undefined);
  }
});
