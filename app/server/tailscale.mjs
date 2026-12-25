/** An address on the internet for the customers' page, with no name of one's own and nothing to change in the router: “Funnel”, of the Tailscale on this
 *  computer. The app tells that program what somebody would tell it in a terminal, and nothing goes on the internet but the customers' door.
 *
 *  Its command also ends well when it did nothing, because Funnel has to be allowed first. So what counts is only what it says it does afterwards. */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { OwnerError } from './owner.mjs';

/** The ports it lets in from the internet. The first of them needs no number in the address. */
const PORTS = [443, 8443, 10_000];
/** Where it lies when the app was started with less around it than a terminal has. On a Mac the app itself is also the command, if it is told so. */
const PLACES = {
  darwin: () => ['/usr/local/bin/tailscale', '/opt/homebrew/bin/tailscale', '/Applications/Tailscale.app/Contents/MacOS/Tailscale'],
  win32: (env) => [env.ProgramFiles, env.ProgramW6432].filter(Boolean).map((folder) => join(folder, 'Tailscale', 'tailscale.exe')),
};
export const findTailscale = (env = process.env, platform = process.platform, there = existsSync) => [...(env.PATH ?? env.Path ?? '').split(delimiter).filter(Boolean).map((folder) => join(folder, platform === 'win32' ? 'tailscale.exe' : 'tailscale')),
  ...(PLACES[platform]?.(env) ?? ['/usr/bin/tailscale', '/usr/local/bin/tailscale', '/snap/bin/tailscale'])].find((path) => there(path));

const LINK = /https:\/\/\S+/;
/** That this account may not, the page says in its own words, with what helps. Of anything else it has only what Tailscale says. */
const refusal = (said) => (/access denied/i.test(said) ? new OwnerError('funnel_denied') : new OwnerError('funnel', said || undefined));
/** What a program prints and says. One that waits until somebody has allowed something is ended once it has named the page for that. */
const tell = (program, args, { env, ms = 20_000, link = false }) => new Promise((done) => {
  const child = spawn(program, args, { env: { ...env, TAILSCALE_BE_CLI: '1' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }); let out = '', said = '', named;
  const late = setTimeout(() => child.kill(), ms), over = (ok) => { clearTimeout(late); clearTimeout(named); done({ ok, out, said: said.trim() }); };
  child.stdout.on('data', (text) => { out += text; if (link && named === undefined && LINK.test(out)) named = setTimeout(() => child.kill(), 500); }); child.stderr.on('data', (text) => { said += text; });
  child.once('error', (error) => { said += error.message; over(false); }); child.once('close', (code) => over(code === 0));
});
const read = (text) => { try { const said = JSON.parse(text); return typeof said === 'object' ? said ?? {} : undefined; } catch { return undefined; } };

/** `run(program, args, more)` and `at` take the place of the program in a test. */
export const makeTailscale = ({ env = process.env, platform = process.platform, at = () => findTailscale(env, platform), run = (program, args, more = {}) => tell(program, args, { env, ...more }) } = {}) => {
  /** What it does now for the customers' door: `{ url, ours }`, both empty when nothing, and which ports something is on. */
  const look = async (port) => {
    const program = at(); if (program === undefined) throw new OwnerError('no_tailscale');
    const asked = await run(program, ['status', '--json', '--peers=false']), status = read(asked.out); if (!asked.ok || status?.BackendState === undefined) throw new OwnerError('tailscale_silent', asked.said || undefined);
    if (status.BackendState !== 'Running') throw new OwnerError('tailscale_out'); const name = String(status.Self?.DNSName ?? '').replace(/\.$/, ''); if (name === '') throw new OwnerError('tailscale_silent');
    const served = await run(program, ['serve', 'status', '--json']), all = read(served.out); if (!served.ok || all === undefined) throw new OwnerError('tailscale_silent', served.said || undefined);
    const leads = (one) => { const to = all.Web?.[`${name}:${one}`]?.Handlers?.['/']?.Proxy; return all.AllowFunnel?.[`${name}:${one}`] === true && [`http://127.0.0.1:${port}`, `http://localhost:${port}`].includes(to?.replace(/\/$/, '')); };
    const ours = PORTS.filter(leads), taken = [all, ...Object.values(all.Foreground ?? {})].flatMap((one) => [...Object.keys(one?.TCP ?? {}), ...Object.keys(one?.Web ?? {}).map((host) => host.split(':').at(-1))]).map(Number);
    return { program, ours, taken, url: ours.length === 0 ? undefined : `https://${name}${ours[0] === 443 ? '' : `:${ours[0]}`}` };
  };
  return {
    look: async (port) => (await look(port)).url,
    /** Funnel is on for a whole port, so the app takes one that nothing is on: what somebody serves on another stays theirs, and off the internet. */
    on: async (port) => {
      const before = await look(port); if (before.url) return before.url;
      const free = PORTS.find((one) => !before.taken.includes(one)); if (free === undefined) throw new OwnerError('tailscale_full');
      const { out, said } = await run(before.program, ['funnel', '--bg', '--yes', `--https=${free}`, `http://127.0.0.1:${port}`], { ms: 40_000, link: true }), { url } = await look(port); if (url) return url;
      const link = LINK.exec(out)?.[0]; if (link) throw new OwnerError('funnel_allow', link);
      throw refusal(said || out.trim());
    },
    /** Takes off the customers' door, and nothing else that is on the port. */
    off: async (port) => {
      const { program, ours } = await look(port); let last = { said: '' };
      for (const one of ours) last = await run(program, ['funnel', `--https=${one}`, '--set-path=/', 'off']);
      if ((await look(port)).url) throw refusal(last.said);
    },
  };
};
