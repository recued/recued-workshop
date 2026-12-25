#!/usr/bin/env node
/** A Tailscale for the tests: its command, which answers as the real one does, and keeps what it knows in the file that TAILSCALE_STAND_IN names. No test
 *  asks the Tailscale of this computer, and nothing goes on the internet. */
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeTailscale } from '../../app/server/tailscale.mjs';

const ME = fileURLToPath(import.meta.url), NAME = 'shop.tail1a2b.ts.net', LINK = 'https://login.tailscale.com/f/funnel?node=nTEST';
/** What `serve` keeps when something at `to` is on a port, and whether the internet gets there. */
export const served = (port, to, { funnel = true, path = '/' } = {}) => ({ TCP: { [port]: { HTTPS: true } }, Web: { [`${NAME}:${port}`]: { Handlers: { [path]: { Proxy: to } } } }, ...(funnel ? { AllowFunnel: { [`${NAME}:${port}`]: true } } : {}) });

/** One for a test. `is` changes it, `now` reads it, `told` is what it was asked to do. */
export const makeStandInTailscale = (folder, is = {}) => {
  const file = join(folder, 'tailscale.json'), now = () => JSON.parse(readFileSync(file, 'utf8')), set = (more) => writeFileSync(file, JSON.stringify({ ...(existsSync(file) ? now() : { state: 'Running', allowed: true, waits: false, may: true, serve: {}, told: [] }), ...more }));
  set(is); chmodSync(ME, 0o755);
  return { url: `https://${NAME}`, link: LINK, set, now, told: () => now().told.filter((line) => !/status/.test(line)), tailscale: makeTailscale({ env: { PATH: `${dirname(process.execPath)}:/usr/bin:/bin`, TAILSCALE_STAND_IN: file }, at: () => (now().gone ? undefined : ME) }) };
};

const answer = async (args) => {
  /** As the real one says it, 1.106.4. */
  const denied = 'sending serve config: Access denied: serve config denied\n\nUse \'sudo tailscale funnel\'.\nTo not require root, use \'sudo tailscale set --operator=$USER\' once.\n';
  const file = process.env.TAILSCALE_STAND_IN, now = () => JSON.parse(readFileSync(file, 'utf8')), is = now(), keep = (more) => writeFileSync(file, JSON.stringify({ ...now(), ...more })), line = args.join(' '), say = (text) => process.stdout.write(text), fail = (text) => { process.stderr.write(text); process.exitCode = 1; };
  keep({ told: [...is.told, line] });
  if (is.silent) return fail('failed to connect to local tailscaled; it doesn\'t appear to be running (sudo systemctl start tailscaled ?)\n');
  if (line === 'status --json --peers=false') return say(JSON.stringify({ Version: '1.106.4', BackendState: is.state, Self: is.state === 'NeedsLogin' ? { DNSName: '' } : { DNSName: `${NAME}.` } }, null, 2));
  if (line === 'serve status --json') return say(`${JSON.stringify(is.serve, null, 2)}\n`);
  const [, port] = /--https=(\d+)/.exec(line), host = `${NAME}:${port}`, { TCP = {}, Web = {}, AllowFunnel = {} } = is.serve ?? {};
  if (line === `funnel --https=${port} --set-path=/ off`) {
    if (!is.may) return fail(denied); if (Web[host]?.Handlers?.['/'] === undefined) return fail('error: failed to remove web serve: handler does not exist\n');
    const { '/': _gone, ...rest } = Web[host].Handlers, { [port]: _tcp, ...tcp } = TCP, { [host]: _web, ...web } = Web, { [host]: _on, ...on } = AllowFunnel;
    return keep({ serve: Object.keys(rest).length > 0 ? { TCP, Web: { ...web, [host]: { Handlers: rest } }, AllowFunnel } : { TCP: tcp, Web: web, AllowFunnel: on } });
  }
  const to = args.at(-1); if (line !== `funnel --bg --yes --https=${port} ${to}` || !['443', '8443', '10000'].includes(port)) return fail(`Error: ${line}\n`);
  if (!is.allowed) {
    say(`\nFunnel is not enabled on your tailnet.\nTo enable, visit:\n\n         ${LINK}\n\n`); if (!is.waits) return undefined;
    while (!now().allowed) await new Promise((done) => { setTimeout(done, 50); }); say('Success.\n');
  }
  if (!is.may) return fail(denied);
  const mine = served(port, to); keep({ serve: { ...is.serve, TCP: { ...TCP, ...mine.TCP }, Web: { ...Web, [host]: { Handlers: { ...Web[host]?.Handlers, ...mine.Web[host].Handlers } } }, AllowFunnel: { ...AllowFunnel, ...mine.AllowFunnel } } });
  return say(`Available on the internet:\n\nhttps://${NAME}${port === '443' ? '' : `:${port}`}/\n|-- proxy ${to}\n\nFunnel started and running in the background.\nTo disable the proxy, run: tailscale funnel --https=${port} off\n`);
};
if (process.argv[1] === ME) await answer(process.argv.slice(2));
