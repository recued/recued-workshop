/** The shop's router, asked to let customers in. The one here is made up (test/helpers/named.mjs) and answers as a real one does. No test asks the router of the network it runs in. */
import assert from 'node:assert/strict';
import { createSocket } from 'node:dgram';
import { afterEach, describe, it } from 'node:test';
import { makeRouter } from '../app/server/router.mjs';
import { makeStandInRouter } from './helpers/named.mjs';

const all = []; afterEach(async () => { for (const one of all.splice(0)) await one.end(); });
const make = async (is) => { const at = await makeStandInRouter(is); all.push(at); return at; }, ME = '192.168.1.5', BOTH = [[443, 8443], [80, 8080]], OURS = [`443 ${ME}:8443 Recued Workshop`, `80 ${ME}:8080 Recued Workshop`];
const why = async (task) => { try { await task; } catch (error) { return error.message === error.why ? error.why : [error.why, error.message]; } return assert.fail('it did not refuse'); };
const theirs = (more = {}) => ({ to: '192.168.1.77', inside: 443, name: 'Camera', for: 0, ...more });

describe('letting customers in', () => {
  it('⛔ leads two ports to this computer for an hour, asks for another hour in the same way, and takes them back', async () => {
    const at = await make(), router = at.router(); assert.deepEqual(await router.look(), { from: ME, outside: '203.0.113.7', stands: 'own' }); assert.equal(at.led.size, 0, 'to look changes nothing'); assert.equal(await router.lead(BOTH), ME); assert.deepEqual(at.leads(), OURS); assert.ok([...at.led.values()].every((one) => one.for === 3600));
    for (const one of at.led.values()) one.for = 5; assert.equal(await router.lead(BOTH, ME), ME); assert.ok([...at.led.values()].every((one) => one.for === 3600)); at.told.length = 0; await router.leave(); assert.deepEqual(at.leads(), []); assert.deepEqual(at.told.filter((one) => /^Delete/.test(one)), ['DeletePortMapping 443', 'DeletePortMapping 80']); at.told.length = 0; await router.leave(); assert.deepEqual(at.told, [], 'there is nothing left to take back');
  });
  it('⛔ finds the way in by each name routers have for it, however they write it', async () => {
    for (const is of [{ kind: 'WANIPConnection:1' }, { kind: 'WANIPConnection:2' }, { kind: 'WANPPPConnection:1' }, { none: 713 }, { prefix: 'ns0:' }, { control: 'ctl/here?a=1&amp;b=2' }]) { const at = await make(is), router = at.router(); assert.equal(await router.lead(BOTH), ME, JSON.stringify(is)); assert.deepEqual(at.leads(), OURS); await router.leave(); assert.equal(at.led.size, 0); }
    const based = await make(); based.base = based.url.replace('/rootDesc.xml', '/'); based.control = 'ctl/here'; assert.equal(await based.router().lead(BOTH), ME); assert.equal(await why((await make({ kind: 'WANEthernetLinkConfig:1' })).router().lead(BOTH)), 'router_silent', 'one that leads nothing in');
  });
  it('⛔ says whether anybody can come in through it: by the address it has on the internet', async () => {
    const stands = async (outside) => (await (await make({ outside })).router().look()).stands, IS = [['203.0.113.7', 'own'], ['100.63.255.255', 'own'], ['172.32.0.1', 'own'], ['100.64.0.1', 'shared'], ['100.127.255.254', 'shared'], ['192.0.0.4', 'shared'], ['10.0.0.8', 'behind'], ['172.16.0.1', 'behind'], ['192.168.0.2', 'behind'], ['0.0.0.0', 'unsaid'], ['', 'unsaid'], ['what', 'unsaid'], [undefined, 'unsaid']];
    assert.deepEqual(await Promise.all(IS.map(([outside]) => stands(outside))), IS.map(([, is]) => is));
    // Some networks have two that answer. The one with an address is the one that lets customers in.
    const mute = await make({ outside: undefined }), real = await make(); assert.equal((await mute.router({ search: async () => [mute.url, real.url] }).look()).outside, '203.0.113.7'); assert.equal((await mute.router({ search: async () => ['http://127.0.0.1:1/x', real.url] }).look()).outside, '203.0.113.7', 'one that does not answer is passed over');
  });
});

describe('⛔ what somebody else has set stays as it is', () => {
  it('a port that leads to another computer is not taken over, whoever set it', async () => {
    for (const name of ['Camera', 'Recued Workshop']) { const at = await make(), router = at.router(); at.led.set(443, theirs({ name })); assert.deepEqual(await why(router.lead(BOTH, '192.168.1.9')), ['router_taken', '192.168.1.77'], name); assert.deepEqual(at.leads(), [`443 192.168.1.77:443 ${name}`]); await router.leave(); assert.equal(at.led.size, 1); }
    const mute = await make({ mute: true }); mute.led.set(443, theirs()); assert.equal(await why(mute.router().lead(BOTH)), 'router_taken', 'one that does not say what it leads still says no'); assert.equal(mute.led.get(443).name, 'Camera');
    const other = await make({ mute: true }), its = other.router(); await its.lead(BOTH); assert.deepEqual(other.leads(), OURS); await its.leave(); assert.equal(other.led.size, 0, 'what it was asked for is taken back all the same');
  });
  it('one that somebody set by hand for this very computer serves, and is not taken back at the end', async () => {
    const at = await make(), router = at.router(), own = theirs({ to: ME, inside: 8443, name: 'web' }); at.led.set(443, own); assert.equal(await router.lead(BOTH), ME); assert.deepEqual(at.led.get(443), own); await router.leave(); assert.deepEqual(at.leads(), [`443 ${ME}:8443 web`]);
    // One that leads elsewhere here, or is turned off, is somebody's all the same.
    for (const more of [{ inside: 9000 }, { off: true }]) { const odd = await make(); odd.led.set(443, { ...own, ...more }); assert.deepEqual(await why(odd.router().lead(BOTH)), ['router_taken', ME]); assert.equal(odd.led.get(443).name, 'web'); }
  });
  it('the app’s own from where this computer was before is led anew, and only that', async () => {
    const at = await make(), before = at.router(); at.here = '192.168.1.4'; await before.lead(BOTH); at.here = ME; assert.equal(await at.router().lead(BOTH, '192.168.1.4'), ME, 'the app was started anew'); assert.deepEqual(at.leads(), OURS); at.here = '192.168.1.6'; const goes = at.router(); await goes.lead(BOTH, ME); at.here = '192.168.1.8'; assert.equal(await goes.lead(BOTH), '192.168.1.8', 'it remembers itself'); await goes.leave(); assert.equal(at.led.size, 0);
  });
  it('the second port is only for who forgets the https, so it is no reason to stop', async () => { const at = await make(), router = at.router(); at.led.set(80, theirs()); assert.equal(await router.lead(BOTH), ME); assert.deepEqual(at.leads(), [OURS[0], '80 192.168.1.77:443 Camera']); await router.leave(); assert.deepEqual(at.leads(), ['80 192.168.1.77:443 Camera']); });
  it('what was set to somebody else since is not taken away', async () => { const at = await make(), router = at.router(); await router.lead(BOTH); at.led.set(443, theirs()); await router.leave(); assert.deepEqual(at.leads(), ['443 192.168.1.77:443 Camera']); });
});

describe('one that does not do it', () => {
  it('⛔ leads nothing for good: nobody would close that when the app is gone', async () => { const at = await make({ forever: true }); assert.equal(await why(at.router().lead(BOTH)), 'router_forever'); assert.equal(at.led.size, 0); });
  it('says no in its own words, or nothing at all', async () => {
    assert.deepEqual(await why((await make({ no: 606 })).router().lead(BOTH)), ['router_refuses', 'Action not authorized (606)']); assert.deepEqual(await why((await make({ page: true })).router().lead(BOTH)), ['router_refuses', '200'], 'a page for people is no yes');
    const gone = await make({ gone: true }); assert.equal(await gone.router().look(), undefined); assert.equal(await why(gone.router().lead(BOTH)), 'router_silent'); assert.equal(await why((await make()).router({ address: async () => null }).lead(BOTH)), 'router_silent', 'this computer is on no network');
    // It goes away in between.
    const at = await make(), router = at.router(); await router.lead(BOTH); at.gone = true; assert.equal(await why(router.lead(BOTH)), 'router_silent'); await at.end(); await router.leave(); all.splice(all.indexOf(at), 1);
  });
  it('⛔ what is taken back never comes before what was asked for', async () => { const at = await make(), router = at.router(), leads = router.lead(BOTH); await router.leave(); await leads; assert.equal(at.led.size, 0); });
});

describe('⛔ whoever says they are the router is asked nothing outside this network', () => {
  it('it goes to no address but one inside, and to no name', async () => {
    const asked = []; for (const at of ['http://203.0.113.9/x.xml', 'http://router.local/x.xml', 'http://localhost/x.xml', 'http://127.0.0.1/x.xml', 'https://192.168.1.1/x.xml', 'http://[fe80::1]/x.xml', 'file:///etc/passwd', 'nothing']) assert.equal(await makeRouter({ address: async () => ME, search: async () => [at], get: async (url) => { asked.push(url); throw new Error('no'); } }).look(), undefined, at); assert.deepEqual(asked, []);
    await makeRouter({ address: async () => ME, search: async () => ['http://192.168.1.1:5000/x.xml'], get: async (url) => { asked.push(String(url)); throw new Error('no'); } }).look(); assert.deepEqual(asked, ['http://192.168.1.1:5000/x.xml']);
  });
  it('it follows nobody elsewhere, and reads no more than an honest one says', async () => {
    const other = await make(), at = await make({ control: `${other.url}` }); at.control = other.url.replace('127.0.0.1', 'localhost'); assert.equal(await at.router().look(), undefined, 'another address for what it is told'); assert.deepEqual(other.told, []); const sent = await make(); assert.equal(await sent.router({ search: async () => [sent.moved] }).look(), undefined, 'one that sends it on'); assert.equal(await (await make({ long: true })).router().look(), undefined);
  });
});

it('asks everybody in the network who the router is, from the address this computer has there', async (t) => {
  // Only this computer hears it: what is sent from its own inner address goes nowhere else.
  const at = await make(), heard = [], socket = createSocket({ type: 'udp4', reuseAddr: true }); let bound = true; await new Promise((done) => { socket.once('error', () => { bound = false; done(); }); socket.bind(1900, () => { try { socket.addMembership('239.255.255.250', '127.0.0.1'); } catch { bound = false; } done(); }); }); if (!bound) { t.skip('another program has the port for that'); return; }
  try {
    socket.on('message', (said, from) => { if (from.address !== '127.0.0.1' || !String(said).startsWith('M-SEARCH')) return; heard.push(String(said)); const kind = /^ST: (\S+)/m.exec(said)[1]; if (kind.endsWith(':2') && heard.length > 2) socket.send(`HTTP/1.1 200 OK\r\nCACHE-CONTROL: max-age=120\r\nST: ${kind}\r\nLOCATION: ${at.url}\r\n\r\n`, from.port, from.address); });
    const began = Date.now(), router = makeRouter({ address: async () => '127.0.0.1', isInside: (host) => host === '127.0.0.1' }); assert.deepEqual(await router.look(), { from: '127.0.0.1', outside: '203.0.113.7', stands: 'own' }); assert.ok(Date.now() - began < 2900, 'it does not wait for more once one has answered'); assert.ok(heard.length > 2, 'what is lost is asked again');
    assert.equal(heard[0], 'M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: "ssdp:discover"\r\nMX: 2\r\nST: urn:schemas-upnp-org:device:InternetGatewayDevice:1\r\n\r\n');
  } finally { socket.close(); }
});
