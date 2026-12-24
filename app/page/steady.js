/** What lies under a finger stays there until it is up. A tap counts only when it ends on what it began on. What somebody else changes is drawn anew at
 *  any moment, so without this a tap went nowhere now and then, the more often the busier the shop. */
export const makeSteady = ({ on = (name, task) => addEventListener(name, task, true), after = setTimeout, stop = clearTimeout } = {}) => {
  const later = new Set(); let down = null;
  const free = (ms) => { stop(down); down = after(() => { down = null; const all = [...later]; later.clear(); for (const draw of all) draw(); }, ms); };
  // It does not wait for ever, whatever a browser forgets to say.
  on('pointerdown', () => free(10_000));
  // The click comes right after the finger is up, on some phones a moment later.
  on('pointerup', () => free(350)); on('click', () => free(0));
  // The finger began to scroll or to drag. That the page itself still rolls says nothing: it does for a moment after a finger has come down to tap.
  on('pointercancel', () => free(0));
  // A mouse let go of a scroll bar, which nobody says.
  on('pointermove', ({ buttons }) => { if (down !== null && buttons === 0) free(0); });
  /** Draws at once, or when the finger is up: once, however often it was asked for meanwhile. */
  return (draw) => { if (down === null) draw(); else later.add(draw); };
};
