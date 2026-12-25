/** The shop's own network: the address phones reach this computer at, and who counts as being in the shop. */
import { createSocket } from 'node:dgram';
import { BlockList, connect, isIPv4 } from 'node:net';
import { networkInterfaces } from 'node:os';

const PRIVATE = new BlockList(), NEAR = new BlockList();
for (const [address, bits] of [['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16]]) for (const list of [PRIVATE, NEAR]) list.addSubnet(address, bits, 'ipv4');
// This computer, a network without a router, and a private one such as Tailscale.
for (const [address, bits] of [['127.0.0.0', 8], ['169.254.0.0', 16], ['100.64.0.0', 10]]) NEAR.addSubnet(address, bits, 'ipv4');
NEAR.addAddress('::1', 'ipv6'); NEAR.addSubnet('fe80::', 10, 'ipv6'); NEAR.addSubnet('fc00::', 7, 'ipv6');

/** Whether a request comes from this computer or its own network. */
export const isNear = (address = '') => { const plain = address.replace(/^::ffff:/i, '').replace(/%.*$/, ''); return plain !== '' && NEAR.check(plain, isIPv4(plain) ? 'ipv4' : 'ipv6'); };
/** Whether it was made there too. What passes requests on, on this computer or in its network, says for whom: whatever somebody has led here from the
 *  internet, by mistake or not, comes from near and was made far away. */
export const isInside = ({ socket, headers }) => [socket.remoteAddress ?? '', ...String(headers['x-forwarded-for'] ?? '').split(',').map((one) => one.trim()).filter(Boolean)].every((one) => isNear(one));

/** Whether an address is one that a router gives out in its own network. */
export const isHome = (address) => isIPv4(address) && PRIVATE.check(address, 'ipv4');

/** Whether a port of this computer is free: nothing answers there. */
export const nobodyAt = (port) => new Promise((done) => { const socket = connect({ port, host: '127.0.0.1', timeout: 1500 }), say = (free) => () => { socket.destroy(); done(free); }; socket.once('connect', say(false)); socket.once('timeout', say(false)); socket.once('error', say(true)); });
/** The first port from there on that nobody has. */
export const freeFrom = async (first) => { let port = first; while (!await nobodyAt(port)) port += 1; return port; };

/** The address this computer would speak from to the world. Asking for it sends nothing. */
const spokenFrom = () => new Promise((done) => {
  const socket = createSocket('udp4'), end = (address) => { try { socket.close(); } catch { /* it is closed */ } done(address); };
  socket.once('error', () => end(undefined)); socket.connect(53, '192.0.2.1', () => end(socket.address().address));
});
/** Networks that programs make on this computer for themselves. No phone is on them. */
const MADE_HERE = /^(docker|br-|bridge|veth|virbr|vmnet|vboxnet|utun|tun|tap|wg|zt|tailscale)/i;
/** The address of this computer in the shop, or null when it is on no network. */
export const addressHere = async (interfaces = networkInterfaces(), spoken = spokenFrom) => {
  const all = Object.entries(interfaces).filter(([name]) => !MADE_HERE.test(name)).flatMap(([, list]) => list ?? [])
    .filter((one) => (one.family === 'IPv4' || one.family === 4) && !one.internal && PRIVATE.check(one.address, 'ipv4')).map((one) => one.address);
  const first = await spoken();
  return all.includes(first) ? first : all[0] ?? null;
};
