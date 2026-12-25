/** The shop's router. Most of them can be asked, by UPnP, to lead whoever comes from the internet to one computer in the shop. The app asks for an hour at a time, and
 *  again before that is over, so what it opened closes by itself when the app is gone. What somebody else has set there stays as it is.
 *
 *  Anyone in the network can say they are the router. So the app goes only to an address inside the network, to nobody but the one who answered, follows none that sends
 *  it on, and reads no more than an honest one has to say. */
import { createSocket } from 'node:dgram';
import { BlockList, isIPv4 } from 'node:net';
import { addressHere, isHome, isNear } from './network.mjs';
import { OwnerError } from './owner.mjs';

const EVERYONE = '239.255.255.250', DEVICES = ['InternetGatewayDevice:1', 'InternetGatewayDevice:2'], OURS = 'Recued Workshop', HOUR = 3600;
/** What leads into the shop goes by one of these names. A router of the second kind has only the second one. */
const SERVICES = ['WANIPConnection:1', 'WANIPConnection:2', 'WANPPPConnection:1'];

/** Asks everyone in the network who the router is, and gives back where each one that answers describes itself. */
const everyone = (from, ms = 3000) => new Promise((done) => {
  const socket = createSocket({ type: 'udp4', reuseAddr: true }), found = new Set(); let soon, again;
  const end = () => { for (const timer of [late, soon, again]) clearTimeout(timer); try { socket.close(); } catch { /* it is closed */ } done([...found]); }, late = setTimeout(end, ms);
  const ask = () => { for (const kind of DEVICES) socket.send(`M-SEARCH * HTTP/1.1\r\nHOST: ${EVERYONE}:1900\r\nMAN: "ssdp:discover"\r\nMX: 2\r\nST: urn:schemas-upnp-org:device:${kind}\r\n\r\n`, 1900, EVERYONE, (error) => { if (error) end(); }); };
  socket.on('error', end); socket.on('message', (said) => { const at = /^location:[ \t]*(\S+)/im.exec(String(said))?.[1]; if (at !== undefined) { found.add(at); soon ??= setTimeout(end, 300); } });
  // Where a computer is on several networks, this says which one it asks. What is sent this way can get lost, so it is asked twice.
  socket.bind(0, from, () => { try { socket.setMulticastInterface(from); ask(); again = setTimeout(ask, 600); } catch { end(); } });
});

/** The first thing of this name in what a router says. They write it with and without a prefix. */
const read = (says, name) => new RegExp(`<(?:[\\w.-]+:)?${name}(?:\\s[^>]*)?>([^<]*)</`, 'i').exec(says)?.[1].trim().replaceAll('&amp;', '&');
const textOf = async (reply, most = 200_000) => { const words = new TextDecoder(); let text = ''; for await (const part of reply.body ?? []) { text += words.decode(part, { stream: true }); if (text.length > most) throw new Error('It says too much.'); } return text; };
/** The router said no, with a number for why. */
class No extends Error { constructor(code, says) { super(says ? `${says} (${code})` : String(code)); this.code = code; } }

/** Addresses that a provider has for shops which share one on the internet. */
const SHARED = new BlockList(); SHARED.addSubnet('100.64.0.0', 10, 'ipv4'); SHARED.addSubnet('192.0.0.0', 24, 'ipv4');
/** How the router stands to the internet, by the address it says it has there: `own` · `behind` another router · `shared` with others, so nobody can come in · `unsaid`. */
const standing = (outside) => (outside === undefined || !isIPv4(outside) || outside.startsWith('0.') ? 'unsaid' : SHARED.check(outside, 'ipv4') ? 'shared' : isHome(outside) ? 'behind' : 'own');

/** `address`, `search`, `get` and `isInside` take the place of this computer's network in a test. */
export const makeRouter = ({ address = addressHere, search = everyone, get = fetch, isInside = (host) => isIPv4(host) && isNear(host) && !host.startsWith('127.') } = {}) => {
  const tell = async ({ kind, url }, action, given = []) => {
    const service = `urn:schemas-upnp-org:service:${kind}`, body = `<?xml version="1.0"?>\n<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:${action} xmlns:u="${service}">${given.map(([name, value]) => `<${name}>${value}</${name}>`).join('')}</u:${action}></s:Body></s:Envelope>`;
    const reply = await get(url, { method: 'POST', redirect: 'error', headers: { 'content-type': 'text/xml; charset="utf-8"', soapaction: `"${service}#${action}"` }, body, signal: AbortSignal.timeout(5000) }), says = await textOf(reply), code = read(says, 'errorCode');
    if (code !== undefined) throw new No(Number(code), read(says, 'errorDescription'));
    // A page that says something else, as one for people does, is no yes.
    if (!new RegExp(`<(?:[\\w.-]+:)?${action}Response[\\s/>]`).test(says)) throw new No(reply.status);
    return says;
  };
  const servicesAt = async (at) => {
    const { protocol, hostname } = new URL(at); if (protocol !== 'http:' || !isInside(hostname)) return [];
    const says = await textOf(await get(at, { redirect: 'error', signal: AbortSignal.timeout(5000) })), base = read(says, 'URLBase') || at;
    const all = [...says.matchAll(/<(?:[\w.-]+:)?service>([\s\S]*?)<\/(?:[\w.-]+:)?service>/gi)].map(([, one]) => ({ kind: read(one, 'serviceType')?.replace('urn:schemas-upnp-org:service:', ''), url: new URL(read(one, 'controlURL') ?? '', base) }));
    return SERVICES.flatMap((kind) => all.filter((one) => one.kind === kind && one.url.protocol === 'http:' && one.url.hostname === hostname));
  };
  /** The router and its address on the internet, or nothing when none answers. One that says an address comes before one that does not. */
  const find = async () => {
    const from = await address(); if (from === null) return undefined; let other;
    for (const at of await search(from)) for (const service of await servicesAt(at).catch(() => [])) {
      let outside; try { outside = read(await tell(service, 'GetExternalIPAddress'), 'NewExternalIPAddress'); } catch (error) { if (!(error instanceof No)) continue; }
      const router = { ...service, from, outside, stands: standing(outside) }; if (router.stands !== 'unsaid') return router; other ??= router;
    }
    return other;
  };

  const which = (outside) => [['NewRemoteHost', ''], ['NewExternalPort', outside], ['NewProtocol', 'TCP']];
  /** What is set there for a port: where it leads, and whether the app had it set. `null`: nothing. `undefined`: this router does not say. */
  const setFor = async (router, outside) => {
    try { const says = await tell(router, 'GetSpecificPortMappingEntry', which(outside)); return { to: read(says, 'NewInternalClient'), inside: Number(read(says, 'NewInternalPort')), on: read(says, 'NewEnabled') !== '0', ours: read(says, 'NewPortMappingDescription') === OURS }; } catch (error) { if (error instanceof No) return [713, 714].includes(error.code) ? null : undefined; throw error; }
  };
  /** What the app has led here, by the port outside, and the router it asked. */
  const led = new Map(); let known;
  const leadOne = async (router, outside, inside, was) => {
    const { from } = router, now = await setFor(router, outside);
    // Somebody has set just this, by hand and for good.
    if (now && !now.ours && now.on && now.to === from && now.inside === inside) return;
    // The one that led to where this computer was before is still the app's own. Any other belongs to somebody.
    if (now && !(now.ours && [from, was, led.get(outside)].includes(now.to))) throw new OwnerError('router_taken', now.to);
    if (now && now.to !== from) await tell(router, 'DeletePortMapping', which(outside));
    try { await tell(router, 'AddPortMapping', [...which(outside), ['NewInternalPort', inside], ['NewInternalClient', from], ['NewEnabled', 1], ['NewPortMappingDescription', OURS], ['NewLeaseDuration', HOUR]]); } catch (error) {
      if (!(error instanceof No)) throw error;
      // It would only do it for good, and then nobody closes it when the app is gone.
      throw error.code === 725 ? new OwnerError('router_forever') : error.code === 718 ? new OwnerError('router_taken') : new OwnerError('router_refuses', error.message);
    }
    led.set(outside, from);
  };
  /** One thing after the other: what is taken back must not come before what was asked for. */
  let last = Promise.resolve(); const inTurn = (task) => { const next = last.then(task); last = next.catch(() => undefined); return next; };
  return {
    look: async () => { const router = await find(); return router && { from: router.from, outside: router.outside, stands: router.stands }; },
    /** Leads ports outside to ports of this computer for the next hour, such as `[[443, 443], [80, 80]]`, and gives back this computer's address. Only the first has to
     *  work. `was`: the address this computer had when the app last asked. */
    lead: (ports, was) => inTurn(async () => {
      const router = await find(); if (router === undefined) throw new OwnerError('router_silent'); known = router;
      for (const [i, [outside, inside]] of ports.entries()) try { await leadOne(router, outside, inside, was); } catch (error) { if (i === 0) throw error instanceof OwnerError ? error : new OwnerError('router_silent', error.message); }
      return router.from;
    }),
    /** Takes back what the app led here, and nothing else. Where the router does not answer any more, the hour ends it. */
    leave: () => inTurn(async () => {
      const all = [...led]; led.clear(); try { for (const [outside, to] of all) { const now = await setFor(known, outside); if (now === undefined || (now?.ours && now.to === to)) await tell(known, 'DeletePortMapping', which(outside)); } } catch { /* as above */ }
    }),
  };
};
