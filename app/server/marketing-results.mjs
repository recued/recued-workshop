/** The owner's local setup session is the only reader. Attribution travels
 * with the approved discovery, never in a second list of customers. */
import { OwnerError } from './owner.mjs';
import { makeSecrets, hashOf } from './secrets.mjs';
import { logId } from './prospects.mjs';
import { recorded, validTrack } from '../page/blocks/prospect-model.js';
import { companyScope } from './companies.mjs';

const deny = message => { throw new OwnerError('said', message); };
const changed = () => deny('Reporting or campaign costs changed. Refresh Marketing results and check again.');
const incomplete = () => deny('Could not check the full Customer Desk register. Check the owner connection and refresh. No partial totals are shown.');
const dimensions = ['campaign', 'industry', 'location', 'size'];
const stages = ['conversation', 'trial', 'conversion'];
const blank = () => ({ accepted: 0, conversation: 0, trial: 0, conversion: 0 });
const currencies = new Set(Intl.supportedValuesOf('currency'));
const reference = value => typeof value === 'string' && /^[a-f0-9]{24}$/.test(value);

function costOf({ campaign, currency, amount }) {
  if (!reference(campaign) || !currencies.has(currency)) deny('Choose a campaign and currency.');
  const digits = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits;
  if (typeof amount !== 'string' || !/^\d{1,12}(\.\d{1,3})?$/.test(amount) || (amount.split('.')[1]?.length ?? 0) > digits)
    deny('Use a positive amount or zero with up to ' + digits + ' decimal places for ' + currency + '.');
  return { campaign, currency, amount: Number(amount).toFixed(digits) };
}

export function resultsBook(book) {
  if (typeof book?.enabled !== 'boolean' || !Array.isArray(book.costs) ||
      new Set(book.costs.map(c => c.campaign)).size !== book.costs.length) deny('Check the saved marketing settings.');
  return { enabled: book.enabled, costs: book.costs.map(costOf) };
}

// A public source may itself contain a contact, an address or a URL. Keep
// labels short and plain. Never fill a missing label from register text.
function label(value, track) {
  if (typeof value !== 'string') return;
  const clean = value.normalize('NFKC').trim().replace(/ +/g, ' ');
  if (clean.length && clean.length <= 120 && !/[\p{Cc}\p{Bidi_Control}@]|https?:|www\.|\d[\d ().+-]{6,}\d/iu.test(clean) &&
      ![track.name, track.domain].some(v => v && clean.toLowerCase().includes(v.toLowerCase()))) return clean;
}

function origin(secrets, track, audience) {
  if (!companyScope.campaign(audience.campaign)) return;
  return { id: logId(track.domain), at: track.events[0].at,
    campaign: secrets.thingFor('campaign', audience.campaign), name: label(audience.name, track),
    industry: label(audience.industry, track), location: label(audience.location, track), size: audience.size };
}

function attributed(secrets, track) {
  if (typeof track.attribution !== 'string' || track.attribution.length > 4096) return;
  const tag = secrets.unseal(track.attribution);
  if (tag?.id === logId(track.domain) && tag.at === track.events[0].at && reference(tag.campaign)) return tag;
}

function aggregate(rows, costs) {
  const totals = blank(), unknown = blank();
  const groups = Object.fromEntries(dimensions.map(key => [key, new Map()]));
  for (const { audience, milestones } of rows) {
    const add = group => {
      group.accepted++;
      for (const key of milestones) group[key]++;
    };
    if (!audience) { add(unknown); continue; }
    add(totals);
    for (const key of dimensions) {
      const campaign = key === 'campaign';
      const name = campaign ? audience.name : audience[key];
      const missing = !name || name.toLowerCase() === 'unknown';
      const id = campaign ? audience.campaign : missing ? '' : name.toLowerCase();
      if (!groups[key].has(id)) groups[key].set(id, { ...blank(), label: missing ? 'Unknown' : name,
        ...(campaign && { id }), ...(!campaign && missing && { missing: true }) });
      const row = groups[key].get(id);
      if (campaign && audience.at > (row.last ?? 0)) {
        row.last = audience.at;
        if (name) row.label = name;
      }
      add(row);
    }
  }
  for (const key of dimensions) groups[key] = [...groups[key].values()];
  const byCampaign = new Map(costs.map(c => [c.campaign, c]));
  const names = new Set(), repeated = new Set();
  for (const row of groups.campaign) {
    delete row.last;
    if (names.has(row.label)) repeated.add(row.label);
    names.add(row.label);
    const cost = byCampaign.get(row.id);
    if (cost) row.cost = { currency: cost.currency, amount: cost.amount };
  }
  for (const row of groups.campaign) if (repeated.has(row.label)) row.label += ' · ' + row.id.slice(0, 6);
  return { totals, unknown, groups };
}

// Check the service's full count and every cursor, including for clients.
// Only the small projection for possible prospects survives each page.
async function scan(owner, kit, entity, filters, visit, live) {
  const [field, wanted] = Object.entries(filters)[0];
  const cursors = new Set(), ids = new Set();
  let cursor, total;
  do {
    if (!live()) changed();
    const query = { owner: { publisher: kit.publisher, pack_slug: kit.pack.slug }, entity, filters,
      sort: 'id', limit: 200, ...(cursor ? { cursor } : { group_by: field }) };
    const page = await owner.call('records.search', query);
    if (!Array.isArray(page?.records)) incomplete();
    if (!cursor) {
      const count = page.group_counts;
      if (count?.complete !== true || count.group_by !== field || !Array.isArray(count.groups) ||
          count.groups.length > 1 || count.groups.some(g => g.key !== wanted || !Number.isSafeInteger(g.count) || g.count < 0))
        incomplete();
      total = count.groups[0]?.count ?? 0;
    }
    for (const item of page.records) {
      if (typeof item?.id !== 'string' || !item.id || ids.has(item.id) ||
          !Object.entries(filters).every(([key, value]) => item[key] === value)) incomplete();
      ids.add(item.id);
      visit(item);
    }
    cursor = page.next_cursor;
    if (cursor !== undefined) {
      if (typeof cursor !== 'string' || !cursor || cursors.has(cursor) || !page.records.length || ids.size >= total) incomplete();
      cursors.add(cursor);
    }
  } while (cursor);
  if (ids.size !== total || !live()) incomplete();
}

async function read(owner, kit, secrets, costs, live) {
  const rows = [], clients = new Set();
  let invalid = 0;
  await scan(owner, kit, 'entry', { kind: 'log', archived: false }, item => {
    if (!item.id.startsWith('prospect-')) return;
    let track;
    try { track = JSON.parse(item.details).prospect; } catch { /* An unreadable record cannot establish an outcome. */ }
    if (!validTrack(track) || logId(track.domain) !== item.id || !item.client) { invalid++; return; }
    clients.add(item.client);
    rows.push({ client: item.client, audience: attributed(secrets, track), milestones: stages.filter(k => recorded(track, k)) });
  }, live);
  const active = new Set();
  if (clients.size) await scan(owner, kit, 'client', { archived: false }, item => {
    if (clients.has(item.id) && !item.merged_into) active.add(item.id);
  }, live);
  const included = rows.filter(row => active.has(row.client));
  return { ...aggregate(included, costs), excluded: invalid + rows.length - included.length };
}

export function exampleResults() {
  const rows = [];
  for (let i = 0; i < 24; i++) {
    const agency = i < 14, n = agency ? i : i - 14;
    const audience = { campaign: agency ? 'a' : 'b', name: agency ? 'Partner agencies' : 'Independent studios',
      industry: i % 3 ? 'CRM services' : 'Consulting', location: i % 2 ? 'Canada' : 'United States',
      size: i === 22 ? 'Unknown' : n < 6 ? '10–50' : 'Under 10' };
    const milestones = stages.slice(0, n < (agency ? 4 : 1) ? 3 : n < (agency ? 6 : 3) ? 2 : n < (agency ? 10 : 5) ? 1 : 0);
    rows.push({ audience, milestones });
  }
  return { ...aggregate(rows, [{ campaign: 'a', currency: 'CAD', amount: '480.00' }]), excluded: 0 };
}

export function makeMarketingResults({ settings, save, kit, available }) {
  const config = () => resultsBook(settings.current.marketingResults ?? { enabled: false, costs: [] });
  const secrets = () => makeSecrets(hashOf(JSON.stringify(['marketing-results', settings.current.secret])));
  const enabled = () => settings.current?.marketingResults?.enabled === true && available();
  const status = () => {
    const book = config(), ready = available();
    return { enabled: book.enabled, ready, version: hashOf(JSON.stringify([book, ready])) };
  };
  return {
    enabled,
    seal(track, audience) {
      if (!enabled()) return;
      const key = secrets(), tag = origin(key, track, audience);
      return tag && key.seal(tag);
    },
    async manage(body, connect) {
      const state = status();
      if (body.action === 'status') return state;
      if (body.action === 'example') return { ...state, example: true, report: exampleResults() };
      if (!['set', 'report', 'cost'].includes(body.action) || body.version !== state.version) changed();
      const before = settings.current.marketingResults;
      const owner = await connect();
      // Settings writes replace the book. Checking its identity on each
      // page avoids revalidating every currency for every records cursor.
      const live = () => owner.open() && settings.current.marketingResults === before && available() === state.ready &&
        (body.action === 'set' || enabled());
      if (!live()) changed();
      const book = config();
      if (body.action === 'set') {
        if (body.confirmed !== true || typeof body.enabled !== 'boolean' || body.enabled === book.enabled ||
            (body.enabled && !state.ready)) changed();
        save({ marketingResults: { ...book, enabled: body.enabled } });
        return status();
      }
      if (!enabled()) changed();
      let report;
      try { report = await read(owner, kit, secrets(), book.costs, live); }
      catch { incomplete(); }
      if (!live()) changed();
      if (body.action === 'cost') {
        const row = report.groups.campaign.find(r => r.id === body.campaign);
        if (!row || body.confirmed !== true) changed();
        const costs = book.costs.filter(c => c.campaign !== row.id);
        if (body.clear === true) delete row.cost;
        else {
          const { campaign, ...cost } = costOf(body);
          costs.push({ campaign, ...cost });
          row.cost = cost;
        }
        save({ marketingResults: { enabled: true, costs } });
      }
      return { ...status(), at: Date.now(), report };
    },
  };
}
