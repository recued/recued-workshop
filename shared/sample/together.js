import { examples } from './model.js';
import { trades } from './scenarios.js';

import { rehearsalDetails } from './rehearsal.js';
import { calculatePrice } from '../../app/page/pricing.js';

// Each step belongs to one device. Only these fixed choices can cross the network.
const step = (side, text, choices, photo) => ({ side, text, choices, photo });
const host = (...args) => step('host', ...args);
const guest = (...args) => step('guest', ...args);
const finish = text => host(text, { again: ['Try another round', 'start'] });

const exercises = {
  'customer-desk': (consulting) => ({
    roles: ['Office', consulting ? 'Advisor' : 'Technician'],
    title: consulting ? 'Morgan Lee · Planning session' : 'Morgan Lee · Leaking tap',
    start: host('Morgan asked for help this afternoon. Choose a time for Alex.', {
      early: ['Assign 2 pm', 'early'], late: ['Assign 4 pm', 'late'],
    }),
    ...Object.fromEntries(['early', 'late'].map((key, i) => [key, guest(
      'You are Alex. Morgan is booked for ' + (i ? '4 pm' : '2 pm') + '.', {
        begin: ['Start visit', 'working'], delay: ['Request a different time', 'reschedule'],
      })])),
    reschedule: host('Alex needs another time. Check your diary and try again.', { edit: ['Change time', 'start'] }),
    working: guest('Visit in progress. Record the outcome for the office.', {
      done: ['Complete visit', 'done'], return: ['Needs a second visit', 'return'],
    }),
    return: host('Alex needs a second visit. Plan a callback to Morgan.', { call: ['Plan callback', 'callback'] }),
    callback: finish('Callback added to the practice list. Morgan still needs help.'),
    done: host('Alex completed the visit. Check the work before closing it.', { close: ['Close visit', 'closed'] }),
    closed: finish('Visit complete. Both screens now show the same outcome.'),
  }),
  'auto-repair': () => ({
    roles: ['Front desk', 'Driver'], title: 'Sam’s hatchback · Front brake pads',
    start: host('The inspection is complete. Ask Sam before starting the work.', { offer: ['Show CA$280 repair', 'review'] }),
    review: guest('Front brake pads and labour · CA$280. No work has started.', {
      yes: ['Approve repair', 'approved'], no: ['Decline repair', 'declined'],
    }),
    approved: host('Sam approved CA$280. Finish the practice repair.', { done: ['Mark ready', 'ready'] }),
    declined: host('Sam declined. Leave the repair out.', { close: ['Close without repair', 'closed'] }),
    ready: finish('Repair complete. The hatchback is ready for pickup.'),
    closed: finish('No repair performed. Sam’s answer is recorded.'),
  }),
  'event-photos': () => ({
    roles: ['Photographer', 'Guest'], title: 'Riley · Private gallery',
    start: host('Riley agreed to see a portrait. Review it before sharing.', { release: ['Show portrait', 'review'] }, 'portrait'),
    review: guest('Your practice portrait is ready. Would you like to keep it?', {
      yes: ['Keep portrait', 'kept'], no: ['Ask to remove it', 'hide'],
    }, 'portrait'),
    kept: finish('Riley kept the portrait in the practice gallery.'),
    hide: host('Riley asked for the photo to be removed.', { remove: ['Remove portrait', 'removed'] }),
    removed: finish('The portrait is no longer in Riley’s gallery.'),
  }),
  'queue-desk': () => ({
    roles: ['Reception', 'Visitor'], title: 'Welcome desk · General service',
    start: guest('Take a number to join the practice line.', { join: ['Join the line', 'waiting'] }),
    waiting: host('A12 is waiting for service.', { call: ['Call A12', 'called'] }),
    called: guest('A12 · Please go to counter 2.', { here: ['I’m here', 'arrived'], wait: ['I need a minute', 'waiting'] }),
    arrived: host('A12 is at counter 2.', { serve: ['Finish serving', 'done'] }),
    done: finish('A12 served. Counter 2 is available again.'),
  }),
  'marketing-desk': () => ({
    roles: ['Manager', 'Reviewer'], title: 'Birch Lane · Local hotels',
    start: guest('The public website describes 30 guest rooms. The manager wants independent hotels. No buying intent is known.', {
      keep: ['Suggest keeping', 'kept'], pass: ['Ownership unclear', 'unclear'],
    }),
    kept: host('The reviewer sees a possible fit. Check ownership before any follow-up.', { record: ['Keep for research', 'saved'] }),
    unclear: host('The reviewer could not verify independent ownership.', { pass: ['Pass for now', 'passed'] }),
    saved: finish('Saved for practice research. Nobody was contacted.'),
    passed: finish('Passed for now. The reason is shared with your reviewer.'),
  }),
};

function customGame(input) {
  const { business, title, summary, question, workflow } = rehearsalDetails(input, calculatePrice);
  const next = workflow === 'follow' ? 'follow' : workflow === 'review' ? 'review' : 'saved';
  return { business, title, roles: ['Manager', 'Team member'],
    start: host(summary, { start: ['Open sample form', 'answer'] }),
    answer: guest(question + ' Choose a fictional reply.', {
      visit: ['I need this service', 'service'], call: ['Please call me first', 'call'],
    }),
    service: guest('Morgan needs the service. ' + summary, { save: ['Save request', next], edit: ['Change answer', 'answer'] }),
    call: guest('Morgan wants a call first. ' + summary, { save: ['Save callback request', 'callback'], edit: ['Change answer', 'answer'] }),
    callback: host('Morgan requested a call. Leave the work open.', { plan: ['Plan a call', 'planned'] }),
    planned: finish('Practice callback planned. No one was contacted.'),
    review: host('Morgan requested the service. Review the price before completing. ' + summary, {
      approve: ['Approve request', 'approved'], revise: ['Ask for a correction', 'answer'],
    }),
    follow: host('Morgan requested the service. A follow-up is due tomorrow.', { done: ['Practise tomorrow’s follow-up', 'followed'] }),
    followed: finish('Practice follow-up complete. No real reminder was set.'),
    approved: finish('Request approved. ' + summary),
    saved: finish('Request recorded immediately. ' + summary),
  };
}

export function exercise(id, trade, custom) {
  const example = examples.find(item => item.id === id);
  const plan = trades.find(item => item.id === id && item.key === trade);
  if (!example || (trade !== undefined && !plan)) return;
  let game;
  try { game = custom === undefined ? exercises[id](trade === 'contacts') : customGame(custom); }
  catch { return; }
  let key = 'start', revision = 0;
  const view = side => {
    const { text, choices, side: turn, photo } = game[key];
    const active = side === turn;
    return { business: game.business ?? plan?.name ?? example.name, title: game.title, revision,
      role: game.roles[side === 'host' ? 0 : 1], text, photo, turn: game.roles[turn === 'host' ? 0 : 1],
      choices: active ? Object.entries(choices).map(([id, [label]]) => ({ id, label })) : [] };
  };
  function move(side, previous, id) {
    const state = game[key];
    if (previous !== revision || side !== state.side || typeof id !== 'string' || !Object.hasOwn(state.choices, id)) return false;
    key = state.choices[id][1];
    revision++;
    return true;
  }
  return { view, move };
}
