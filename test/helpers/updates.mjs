/** A disposable installation. All release and server traffic stays in this test. */
import { start, kits } from './setup.mjs';
import { makeOwner } from './owner.mjs';
import app from '../../package.json' with { type: 'json' };

/** The release after this one, whichever this is. */
const [major, minor, patch] = app.version.split('.').map(Number);
export const NEXT = `${major}.${minor}.${patch + 1}`;

export const forUpdates = async (apps) => {
  const kit = kits.find((k) => k.id === 'customer-desk');
  const owner = makeOwner({ market: {}, recipes: new Map() });
  const replies = {
    managed: true, sent: [], feeds: [], follow: { operation: 'update', status: 'waiting_for_restart' },
    server: { status: 'update-available', channel: 'stable', current_version: '26.12.28',
      available: { version: '27.1.2', is_major: false, migration: true, release_identity: 'opaque-reviewed-id',
        in_rollout_cohort: false, rollout_pct: 20 } },
    packs: [...kit.brings, kit.pack].map(({ slug, version, publisher }) => ({ slug, version, publisher })),
    backup: { monitoring: 'active', backup: { state: 'current', operation_id: 'private-id' },
      recovery: { state: 'due' }, destination: { connection_name: 'private-location' } },
    apply: () => ({ status: 'applying', operation_id: 'server-receipt' }),
  };
  const open = owner.line;
  owner.line = () => {
    const line = open(), call = line.call;
    line.call = async (name, args) => {
      replies.sent.push([name, args]);
      if (name === 'packs.list') return { installed_versions: replies.packs };
      if (name === 'server.archive.health.get') return replies.backup;
      if (name === 'update.check') return replies.server;
      if (name === 'update.apply') return replies.apply(args);
      if (name === 'update.operation_status') return replies.follow;
      if (name === 'update.operation_close') return replies.close;
      return call(name, args);
    };
    return line;
  };
  const shop = { status: () => ({ recued: 'ok' }), layouts: () => new Map([[kit.layout, { layout: kit.pack.layout }]]) };
  const at = await start({ owner, config: { industry: kit.id, people: [], board_key: 'private-key' }, shop: () => shop,
    get: async (url, options) => {
      if (!url.includes('api.github.com')) throw new Error('unexpected network');
      replies.feeds.push([url, options.redirect]);
      return Response.json({ tag_name: 'v' + NEXT, prerelease: false, draft: false, html_url: 'https://other.invalid', body: 'private-notes' });
    },
    more: { apps, installer: { managed: () => replies.managed, status: () => ({}), stop: async () => {} } } });
  return { at, replies };
};
