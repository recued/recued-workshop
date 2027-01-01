/** One owner choice grants only the directory projection, new contacts and
 * the two link recipes for this role's own records. Other jobs stay as-is. */
import { directory, summary } from './definitions.mjs';
import { PUBLISHER } from '../../shared/parts.mjs';
import desk from '../customer-desk/pack.json' with { type: 'json' };

export function customerAccess(scope, job, fields, forms, pages, guidance, note) {
  return {
    recipe: 'list-shared-customers', with: ['create-shared-customer', 'customer-for-' + scope, 'link-customer-' + scope],
    jobs: [job], name: 'Shared customers', pack: 'customer-records', upgradeFrom: 1,
    needs: 'Let this role find all active customer names, mobile numbers and emails, add customers and link individual records. ' +
      directory.requirement + ' This access excludes private notes, activity and jobs. ' +
      'Managers can see linked summaries only if you turn them on separately in Customer Desk. ' + guidance,
    brings: {
      'shop-app': { name: 'Shop App', publisher: PUBLISHER },
      'customer-desk': { name: 'Customer Desk', publisher: PUBLISHER, version: desk.version, ours: true, needs: ['install_bulk_pack', 'notification_send'] },
    },
    sharing: { record: directory, peer: { app: 'customer-desk', record: summary(scope).id },
      guidance: [guidance, note].filter(Boolean).join(' ') },
    customers: { fields, forms, pages, note },
  };
}
