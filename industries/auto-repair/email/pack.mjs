/** The shop's own invoice as a file in an email, for a shop that wants it there or whose pages are not on the internet. An add-on to Auto Repair: the
 *  shop turns it on in the app's setup.
 *
 *  The files are in the app's folder on the shop's computer. Recued fetches them from the app, over a connection that the app makes for this, so no file goes
 *  through a call or into the record of a run. */
import { ANSWER, PUBLISHER, SHOP, fresh, pack, recipe, sure, text } from '../../../shared/parts.mjs';
import { EMAIL, addressed, noted, sendIt } from '../contact.mjs';
import { C, PAPER, SLUG as SHOP_PACK, ownThere, papersOf } from '../steps.mjs';

const VERSION = 1, SLUG = `${SHOP_PACK}-email`, OP = (op) => `${PUBLISHER}.${SLUG}.${op}`, ABOUT = '{{step.parts.1}}';
/** What one email carries: so many bytes, since many a mail server takes messages of 10 MB at most and a file grows by more than a third on its way, and so many pages. */
const MOST = 7_000_000, PAGES = 6, pages = Array.from({ length: PAGES }, (_, n) => n);

/** The app's own address is in the connection. This is where it usually is. */
const service = { slug: 'shop-app-files', kind: 'http', http: { base: 'http://127.0.0.1:8790', connection: 'shop-app' } };
const read = (op, description, path_template, args = [], bind = {}) => ({ op, ingredient: service.slug, risk: 'read', approval: 'never', idempotency: 'safe', cache_ttl_ms: 0, description, args, bind: { kind: 'rest', method: 'GET', path_template, ...bind },
  request_schema: { type: 'object', additionalProperties: false, required: args.filter(({ required }) => required).map(({ key }) => key), properties: Object.fromEntries(args.map(({ key }) => [key, { type: 'string', maxLength: 200 }])) } });
const operations = [
  read('app.read', 'Ask the shop app whether it is there. Read-only.', '/recued'),
  read('file.read', 'Fetch one page of the shop’s own invoice from the shop app, as a stored file. It answers with a reference to the file, never with what is in it. Read-only.', `/recued/${SHOP_PACK}/{{id}}`,
    // The app names the file: it knows what the shop calls an invoice, and what kind of file this is.
    [{ key: 'id', type: 'string', required: true, affects_target: true }, { key: 'query.of', type: 'string', required: true }, { key: 'query.name', type: 'string' }],
    { response_capture: { kind: 'file_ref', filename_source: { kind: 'header' }, ai_enrichment: 'opt_out' } }),
];

const emailInvoice = recipe({
  id: 'email-invoice', pack: SLUG, name: 'Email the shop’s own invoice', tags: ['staff', 'shop', 'invoice', 'email'], depends_on: [`${PUBLISHER}.${SLUG}`, `${PUBLISHER}.${SHOP_PACK}`, SHOP, 'recued'],
  description: 'Only for the shop app: it emails a driver the shop’s own invoice as a file, from the mailbox chosen in “Your repair shop’s rates”, and notes that. The person’s contract also needs “Your mail” and “Your files”, under this recipe. The same invoice goes to an address once a day at most, however often it is tapped.',
  variables: EMAIL,
  steps: noted({ how: 'email', did: text('did', 'Emailed the invoice'), say: '{{step.said}}', before: [...addressed,
    fresh('invoice', C('invoice.get'), { id: ABOUT }), sure(ownThere, '{{step.own_there}} equal false', 'This car has no invoice of the shop’s own.'),
    fresh('pictures_found', C('picture.search'), { filters: { visit_ref: `visit/${ABOUT}` }, sort: '_record.created_at', limit: 200 }), sure(papersOf('papers', '{{step.pictures_found.records}}'), '{{step.papers}} is_empty', 'There is no file of this invoice. Add a photo or a PDF of it first.'),
    sure({ id: 'bytes', transform: 'sum', array: '{{step.papers}}', field: 'bytes' }, `{{step.bytes}} greater ${MOST}`, `The pages of this invoice are larger together than the ${MOST / 1_000_000} MB that any mailbox takes. Add a smaller file, or send the link.`),
    // Another page makes it another email.
    sure({ id: 'ids', transform: 'pluck', array: '{{step.papers}}', field: 'id' }, `{{step.ids.${PAGES}}} is_not_null`, `An email carries ${PAGES} pages at most, and this invoice has more. Add it as one PDF, or send the link.`), { id: 'ids_text', transform: 'join', array: '{{step.ids}}', separator: ' ' }, { id: 'ids_print', transform: 'sha256', input: '{{step.ids_text}}' },
    // One step for each page, because a key may not be given a recipe that repeats a step for a whole list. When one cannot be fetched, the run ends there and nothing is sent.
    ...pages.map((n) => fresh(`page_${n}`, OP('file.read'), { id: `{{step.ids.${n}}}`, 'query.of': PAPER, 'query.name': '{{step.invoice.record.number}}' }, n === 0 ? {} : { skip_when: `{{step.ids.${n}}} is_null` })),
    // Without this look at one of them, the person's key would need the right to read every file there is in Recued.
    sure({ id: 'kept', op: 'core.storage.data-file-read', args: { record_id: '{{step.page_0.file_ref}}', metadata_only: true } }, '{{step.kept.blob_hash}} not_equal {{step.papers.0.fingerprint}}', 'The shop app gave another file than the one that was added, so nothing was sent.'),
    { id: 'came', transform: 'filter', array: pages.map((n) => ({ file: `{{step.page_${n}.file_ref}}` })), field: 'file', operator: 'is_not_empty' }, { id: 'files', transform: 'pluck', array: '{{step.came}}', field: 'file' },
    ...sendIt({ mark: '-{{step.ids_print}}', attachments: '{{step.files}}' })] }),
  output: ANSWER,
});
const checkApp = recipe({
  id: 'check-invoice-files', pack: SLUG, name: 'Check that Recued reaches the shop app', tags: ['shop', 'invoice', 'email'],
  description: 'It asks the shop app whether it is there, so that an email can carry the shop’s own invoice. It sends nothing.',
  steps: [fresh('app', OP('app.read'), {}), { id: 'card', transform: 'to_summary', fields: [{ label: 'Shop app', value: 'It answers.' }] }], output: [{ type: 'summary', source: 'step.card' }],
});

export const recipes = [emailInvoice, checkApp];
export const manifest = pack({
  slug: SLUG, name: 'Auto Repair: invoices by email', version: VERSION,
  description: 'Use Auto Repair: invoices by email in Recued beside Auto Repair: the shop’s own invoice, a photo or a PDF that the front desk added to a car, goes to its driver as a file in an email from your mailbox. A person at the shop sends it, with one tap in the shop app. For that, Recued fetches the file from the app on your computer and keeps a copy of it.',
  tags: ['car', 'shop', 'repair', 'garage', 'invoice', 'email', 'attachment', 'workflow'],
  dependencies: [{ type: 'pack', slug: SHOP_PACK, min_version: 1 }], requires: ['mail_send'],
  service, operations, recipes: recipes.map((r) => ({ recipe_id: r.recipe_id, version: r.version })),
});
