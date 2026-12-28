/** This optional pack reads precisely one vendor page. Recued owns the
 * connection, and Workshop checkpoints the complete response before advancing. */
import { PUBLISHER, fresh, object, pack, recipe, staffOnly } from '../../../shared/parts.mjs';

const slug = 'customer-desk-hubspot', home = PUBLISHER + '.' + slug;
const base = 'https://api.hubapi.com', requires = ['read_connection_hubspot'];
const service = { slug: 'desk-hubspot', kind: 'http', http: { base, connection: 'hubspot' } };
const operations = [{
  op: 'account.read', ingredient: service.slug, risk: 'read', approval: 'never', cache_ttl_ms: 0,
  description: 'Read the HubSpot account number to keep different businesses separate during import.',
  bind: { kind: 'rest', method: 'GET', path_template: '/account-info/v3/details' },
}];
const properties = {
  contacts: 'firstname,lastname,email,phone,mobilephone,company,address,city,state,zip,country,createdate,lastmodifieddate',
  notes: 'hs_timestamp,hs_note_body,hs_attachment_ids,hubspot_owner_id',
};
export const recipes = Object.entries(properties).map(([kind, fields]) => {
  const op = kind + '.page';
  operations.push({
    op, ingredient: service.slug, risk: 'read', approval: 'never', cache_ttl_ms: 0,
    description: 'Read a single page of HubSpot ' + kind + ' for the manager to review before migration.',
    args: [{ key: 'query.after', type: 'string' }], required_scopes: ['crm.objects.contacts.read'],
    bind: { kind: 'rest', method: 'GET', path_template: '/crm/v3/objects/' + kind,
      static_query: { properties: fields, limit: '100', ...kind === 'notes' && { associations: 'contacts' } } },
    pagination: { style: 'single_page' },
  });
  return recipe({
    id: 'import-hubspot-' + kind, name: 'Read HubSpot ' + kind, pack: slug, chat_exposed: false,
    tags: ['shop', 'contacts', 'import'], requires,
    description: 'Read one page of ' + kind + ' from the connected account for a manager to review in the migration assistant. The source account stays unchanged.',
    variables: { after: { type: 'string', label: 'Next page', default: '' } },
    steps: [staffOnly('Open the migration assistant as a manager.'),
      fresh('business', home + '.account.read', {}),
      fresh('first', home + '.' + op, {}, { skip_when: '{{config.after}} is_not_empty' }),
      fresh('more', home + '.' + op, { 'query.after': '{{config.after}}' }, { skip_when: '{{config.after}} is_empty' }),
      { id: 'page', transform: 'coalesce', values: ['{{step.first.result}}', '{{step.more.result}}'] },
      object('answer', { account: '{{step.business.result.portalId}}', page: '{{step.page}}' })],
    output: [{ type: 'json', source: 'step.answer' }],
  });
});
export const manifest = pack({ slug, name: 'Customer Desk for HubSpot', version: 1, tags: ['shop', 'contacts', 'import', 'workflow'], service, operations, requires, recipes,
    description: 'Use Customer Desk for HubSpot in Recued to read contacts and notes for a reviewed import. A manager can check the linked records before saving them in Customer Desk.' });
