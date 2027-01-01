/** This optional pack reads whole lists from HubSpot. Recued owns the connection. It reads on by itself, waits
 * when HubSpot asks it to, and keeps what it read until Workshop has fetched it. */
import { PUBLISHER, RECUED_WITH_IMPORTS, fresh, guard, pack, recipe, staffOnly } from '../../../shared/parts.mjs';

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
  const op = kind + '.list';
  operations.push({
    op, ingredient: service.slug, risk: 'read', approval: 'never', cache_ttl_ms: 0,
    description: 'List the active HubSpot ' + kind + ' for the manager to review before migration.',
    required_scopes: ['crm.objects.contacts.read'],
    bind: { kind: 'rest', method: 'GET', path_template: '/crm/v3/objects/' + kind,
      static_query: { properties: fields, ...kind === 'notes' && { associations: 'contacts' } } },
    result_path: 'results',
    pagination: { style: 'query_token', page_size: { placement: 'query', param: 'limit', value: 100 },
      token_from: 'paging.next.after', token_to: { placement: 'query', param: 'after' } },
  });
  return recipe({
    id: 'import-hubspot-' + kind, version: 2, name: 'Read HubSpot ' + kind, pack: slug, chat_exposed: false,
    tags: ['shop', 'contacts', 'import'], requires,
    description: 'Read all ' + kind + ' from the connected account for a manager to review in the migration assistant. The source account stays unchanged.',
    variables: { list: { type: 'string', label: 'Transfer' } },
    // Each part reads the account number again. One from another account ends the import.
    steps: [staffOnly('Open the migration assistant as a manager.'),
      guard('named', '{{config.list}} is_empty', 'Open the migration assistant to start a transfer.'),
      fresh('business', home + '.account.read', {}),
      fresh('page', home + '.' + op, {}, { from: '{{context.import.position}}', pages: 5 }),
      { id: 'rows', transform: 'map', array: '{{step.page.result.results}}', expression: { id: '{{item.id}}',
        values: { properties: '{{item.properties}}', associations: '{{item.associations}}' } } }],
    imports: { rows: '{{step.rows}}', next: '{{step.page.next_position}}', account: '{{step.business.result.portalId}}' },
  });
});
export const manifest = pack({ slug, name: 'Customer Desk for HubSpot', version: 2, oldest: RECUED_WITH_IMPORTS, tags: ['shop', 'contacts', 'import', 'workflow'], service, operations, requires, recipes,
    description: 'Use Customer Desk for HubSpot in Recued to read contacts and notes for a reviewed import. A manager can check the linked records before saving them in Customer Desk.' });
