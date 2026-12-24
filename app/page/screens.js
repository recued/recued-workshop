/** How the screens of a layout belong together. The app's server goes by the same. */

/** The page with a button to this screen of the same thing: where its checklist or its offer is opened from. */
export const pageBefore = (layout, screen) => layout.screens.find((one) => one !== screen && one.block === 'page' && (one.actions ?? []).some((action) => action.opens === screen.id && action.runs === undefined));
const filled = (value) => value !== null && value !== undefined && value !== '';
/** Whether a page shows a button for this thing now. A thing that is over shows only those that are for one, and nothing is left to do about one
 *  that was cancelled. `next`: whether there is a stage it can go on to. */
export const fits = (action, thing, next = true) => (thing.closed ? action.closed === true && thing.cancelled !== true : true) && (action.stage !== 'next' || next)
  && (action.stages === undefined || action.stages.includes(thing.counts_as) || action.stages.includes(thing.stage))
  && (action.until === undefined || !(thing.facts ?? []).some((fact) => fact.name === action.until && filled(fact.value)));
/** The board a screen belongs to: the one that opens it, that opens what this form opens, or that opens the page before it. */
export const boardOf = (layout, screen) => {
  if (screen.block === 'board') return screen;
  const boards = layout.screens.filter((one) => one.block === 'board'), opening = (id) => (id === undefined ? undefined : boards.find((board) => board.opens === id));
  return opening(screen.id) ?? opening(screen.opens) ?? opening(pageBefore(layout, screen)?.id) ?? boards[0];
};
/** The stages of what a screen shows. A board can have its own, and what it opens goes by the same. */
export const stagesOf = (layout, screen) => screen?.stages ?? (screen && boardOf(layout, screen)?.stages) ?? layout.stages;
