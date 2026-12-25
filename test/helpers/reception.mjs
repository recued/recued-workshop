/** The customers' port as a browser reaches it through Recued. Only this path goes to the app, with Recued's rules beside the app's own. */
import { createServer, request } from 'node:http';

const PATH = '/reception/shop', FENCE = 'sandbox allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads allow-top-navigation-by-user-activation allow-top-navigation-to-custom-protocols';
const OPEN = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*', 'x-content-type-options': 'nosniff' };
export const reception = async (port) => {
  const server = createServer((req, res) => {
    const path = req.url.slice(PATH.length);
    if (!req.url.startsWith(PATH) || !/^(?:$|[/?])/.test(path)) { res.writeHead(404); res.end(); return; }
    if (!path.startsWith('/')) { res.writeHead(308, { location: `${PATH}/${path}` }); res.end(); return; }
    if (req.method === 'OPTIONS' && req.headers['access-control-request-method']) {
      res.writeHead(204, { ...OPEN, 'access-control-allow-methods': req.headers['access-control-request-method'], 'access-control-allow-headers': req.headers['access-control-request-headers'] ?? '' }); res.end(); return;
    }
    const { cookie, ...headers } = req.headers;
    Object.assign(headers, { 'x-forwarded-prefix': PATH, 'x-forwarded-for': req.socket.remoteAddress, 'x-forwarded-host': headers.host, 'x-forwarded-proto': 'http' });
    const on = request({ host: '127.0.0.1', port, path, method: req.method, headers }, (reply) => {
      const back = { ...reply.headers };
      for (const name of Object.keys(back)) if (name.startsWith('access-control-') || ['set-cookie', 'clear-site-data', 'service-worker-allowed', 'strict-transport-security', 'alt-svc', 'nel', 'report-to', 'accept-ch', 'critical-ch'].includes(name)) delete back[name];
      // Safari's engine needs the address beside 'self' when the page has no origin.
      const policy = back['content-security-policy']?.replaceAll("'self'", `'self' http://${headers.host}`);
      if (!/^application\/pdf(?:;|$)/i.test(back['content-type'])) back['content-security-policy'] = [policy, FENCE].filter(Boolean);
      res.writeHead(reply.statusCode, { ...back, ...OPEN }); reply.pipe(res);
    });
    on.on('error', () => { if (!res.headersSent) res.writeHead(502, OPEN); res.end(); }); res.on('close', () => on.destroy()); req.pipe(on);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return { url: `http://localhost:${server.address().port}${PATH}`, stop: () => new Promise((done) => { server.close(done); server.closeAllConnections(); }) };
};
