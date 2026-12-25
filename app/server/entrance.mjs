/** Where customers come in from the internet, on the way with a name. The app itself stands there, and passes each one on to the program behind it (`caddy.mjs`), which hears
 *  nobody but this computer. Windows asks about every program that wants to be reached from outside, and once more about its next version, and until somebody has answered,
 *  nobody gets in. This one it has asked about already, for the staff's devices.
 *
 *  What passes is closed, for the app too: only the program behind it can open it. That one would take everybody for this computer, so it is told first who is there, in the one
 *  line that the PROXY protocol has for that. */
import { createServer as createPlain } from 'node:http';
import { connect, createServer, isIP } from 'node:net';
import { OwnerError } from './owner.mjs';

const nothing = () => undefined, plain = (address = '') => address.replace(/^::ffff:(?=[\d.]+$)/i, '').replace(/%.*$/, '');

/** `all`: how many can be here at once, and `each`: how many of them from one address. A browser needs one or two. `rest`: how long somebody can go without a sign once the program behind has
 *  hung up. With `host`, only who comes to that address of this computer gets in. */
export const makeEntrance = ({ host, all = 1000, each = 100, rest = 30_000 } = {}) => {
  const servers = [], here = new Set(), from = new Map();
  const pass = (to) => (one) => {
    const who = plain(one.remoteAddress), kind = isIP(who), count = (from.get(who) ?? 0) + 1; one.on('error', nothing);
    // Who is gone again already has no address any more.
    if (kind === 0 || count > each) { one.destroy(); return; } from.set(who, count); here.add(one);
    const on = connect({ port: to(), host: '127.0.0.1', noDelay: true }); on.write(`PROXY TCP${kind} ${who} ${plain(one.localAddress)} ${one.remotePort} ${one.localPort}\r\n`); one.pipe(on).pipe(one);
    // What was said last still gets there, however slow the line is. Who then does not hang up is gone.
    on.once('error', () => one.destroy()); on.once('end', () => one.setTimeout(rest, () => one.destroy()));
    one.once('close', () => { on.destroy(); here.delete(one); if (from.get(who) > 1) from.set(who, from.get(who) - 1); else from.delete(who); });
  };
  /** A name that was typed without https:// comes here, and is sent on. Nobody else learns the name. */
  const sendOn = (name) => createPlain((req, res) => {
    let asked; try { asked = new URL(`http://${req.headers.host}`).hostname; } catch { /* no name */ } if (asked !== name) { req.socket.destroy(); return; }
    res.writeHead(308, { location: `https://${name}${/^\/[!-~]*$/.test(req.url) ? req.url : '/'}`, 'content-length': 0, connection: 'close' }); res.end();
  });
  const take = (server, port) => new Promise((done, fail) => {
    servers.push(server); server.maxConnections = all; server.on('error', (error) => fail(new OwnerError(error.code === 'EADDRINUSE' ? 'port_busy' : 'port_denied', String(port)))); server.once('close', () => fail(new OwnerError('stopped'))); server.listen({ port, host }, done);
  });
  /** Takes in nobody more, and ends who is still here once `over` is. */
  const close = async (over) => { const shut = servers.splice(0).map((server) => new Promise((done) => { server.close(done); server.closeAllConnections?.(); })); await over; for (const one of here) one.destroy(); await Promise.all(shut); };
  return {
    close,
    /** Takes in whoever comes to `https`, and leads them to the port of this computer that `to` says. Whoever comes to `http`, if there is one, is sent on to `name`. Nothing when it is open. */
    open: async ({ name, https, http, to }) => {
      if (servers.length > 0) return;
      // Both at once: whoever closes them meanwhile closes both. Without the second one, only who forgets the https misses something.
      await Promise.all([take(createServer({ allowHalfOpen: true, noDelay: true, keepAlive: true, keepAliveInitialDelay: 60_000 }, pass(to)), https), http === null ? undefined : take(sendOn(name), http).catch(nothing)]);
    },
  };
};
