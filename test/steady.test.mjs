/** A page is not drawn again under a finger that is down. */
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { makeSteady } from '../app/page/steady.js';

describe('while a finger is down', () => {
  let on, timer, steady, drawn;
  /** The one timer it has: what it does, and in how many milliseconds. */
  const passes = () => { const { task } = timer; timer = null; task(); }, draw = () => drawn.push('board'), other = () => drawn.push('page');
  beforeEach(() => { on = {}; timer = null; drawn = []; steady = makeSteady({ on: (name, task) => { on[name] = task; }, after: (task, ms) => { timer = { task, ms }; return timer; }, stop: () => { timer = null; } }); });

  it('draws at once when no finger is down', () => { steady(draw); steady(draw); assert.deepEqual(drawn, ['board', 'board']); assert.equal(timer, null); });
  it('⛔ draws nothing until the tap has counted, and then each part once', () => {
    on.pointerdown(); steady(draw); steady(other); steady(draw); on.pointerup(); steady(draw); assert.deepEqual(drawn, []); assert.ok(timer.ms > 0, 'the click may still come');
    on.click(); assert.deepEqual([drawn, timer.ms], [[], 0], 'what the tap does comes first'); passes(); assert.deepEqual(drawn, ['board', 'page']); steady(draw); assert.equal(drawn.length, 3);
  });
  it('goes on without a click: the finger slid off, or began to scroll, or a mouse let go of a scroll bar', () => {
    for (const end of ['pointerup', 'pointercancel', 'pointermove']) { drawn = []; on.pointerdown(); steady(draw); on[end]({ buttons: 0 }); passes(); assert.deepEqual(drawn, ['board'], end); }
    on.pointermove({ buttons: 0 }); assert.equal(timer, null, 'a mouse that only moves waits for nothing');
  });
  it('⛔ holds while the finger moves a little, and while the page still rolls from being scrolled', () => { on.pointerdown(); steady(draw); on.pointermove({ buttons: 1 }); assert.ok(timer.ms > 1000); assert.equal(on.scroll, undefined); assert.deepEqual(drawn, []); });
  it('⛔ does not wait for ever for a finger that never comes up', () => { on.pointerdown(); steady(draw); assert.ok(timer.ms <= 10_000); passes(); assert.deepEqual(drawn, ['board']); });
  it('a second tap right after the first is as safe as that one', () => { on.pointerdown(); on.pointerup(); on.pointerdown(); steady(draw); assert.ok(timer.ms > 1000); assert.deepEqual(drawn, []); });
});
