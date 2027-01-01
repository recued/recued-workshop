/** The app's own settings: where Recued is, the keys the app holds itself, where the pictures go, and the addresses it
 *  answers at. One file that only its owner can read. Everything about the shop is in Recued, never here. */
import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const configFile = () => process.env.WORKSHOP_CONFIG ?? join(homedir(), '.recued-workshop', 'config.json');

/** The commands belong to the computer that runs the app, even when the setup is open on a phone. */
export const commandsFor = (platform, beside) => {
  const windows = platform === 'win32', is = (path) => existsSync(join(beside, path));
  if (platform === 'darwin' && is('../MacOS/Recued Workshop')) return { start: 'Recued Workshop', setup: 'Recued Workshop', stop: 'Stop Workshop', desktop: 'mac' };
  if (windows && is('Open Workshop.cmd')) return { start: 'Open Workshop', setup: 'Open Workshop', stop: 'Stop Workshop', desktop: 'windows' };
  return windows ? { start: '.\\workshop.cmd start', setup: '.\\workshop.cmd setup', stop: '.\\workshop.cmd stop' }
    : { start: 'npm start', setup: 'npm run setup', stop: 'npm stop' };
};
export const commands = commandsFor(process.platform, join(import.meta.dirname, '../../..'));

export const DEFAULTS = {
  recued: 'http://127.0.0.1:7717',
  board_key: '', page_key: '',
  pictures: '',
  // Without an address of their own on the internet, customers have no page: their link would open nowhere.
  staff_url: 'http://127.0.0.1:8790', customer_url: '',
  staff_listen: { host: '127.0.0.1', port: 8790 }, customer_listen: { host: '127.0.0.1', port: 8791 },
};

export const readConfig = (file = configFile()) => {
  if (!existsSync(file)) return null;
  const config = { ...DEFAULTS, ...JSON.parse(readFileSync(file, 'utf8')) };
  if (typeof config.secret !== 'string' || config.secret.length < 40) throw new Error(`${file} has no secret. Run "${commands.setup}" again.`);
  return config;
};

/** Written whole, to the disk itself, and then put in place. So neither a crash nor a power cut leaves half a file, or an empty one. */
export const writePrivately = (file, text) => {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const next = `${file}.${process.pid}.new`;
  writeFileSync(next, text, { mode: 0o600, flush: true });
  chmodSync(next, 0o600);
  renameSync(next, file);
};

/** Changes some of the settings. They are written first and used then, so the app never goes by something that is in no file. */
export const saver = (settings, file = configFile()) => (more) => { writeConfig({ ...settings.current, ...more }, file); Object.assign(settings.current, more); };

/** A secret is made once and kept: a new one would close every link the shop has sent, and sign out every phone. */
export const writeConfig = (config, file = configFile()) => {
  const whole = { secret: randomBytes(32).toString('base64url'), ...config };
  writePrivately(file, `${JSON.stringify(whole, null, 2)}\n`);
  return whole;
};
