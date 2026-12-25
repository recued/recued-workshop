/** The app's own program on a computer that is not one: what a Mac does with its list of what starts by itself, a few lines here do. They read the entry
 *  as the app wrote it, and start what it says with as little around it as a Mac gives. So no test ever puts something on a real list.
 *
 *  `node test/helpers/program.mjs …` takes what `app/server/main.mjs` takes, and `off` and `on` for the computer itself. With `win32` before that it is one
 *  with Windows, which looks after nothing that it has started: what the app starts there itself is only noted. Its home is the one the test gives it, and
 *  what is around a name on the internet stands in `around.json` there. Without that file no router answers, and nobody has a Caddy. */
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from '../../app/server/main.mjs';
import { inPlace, made, makeMakers } from './named.mjs';

const home = process.env.HOME, kept = join(home, 'computer.json'), loaded = () => JSON.parse(existsSync(kept) ? readFileSync(kept, 'utf8') : '{}');
/** When the program with this number started, or nothing once it is over. A number goes to another program later, and that one is not to be ended. */
const born = (pid) => {
  try {
    if (process.platform !== 'linux') return execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8' }).trim();
    const [state, ...more] = readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ').at(-1).split(' '); return state === 'Z' ? '' : more[18];
  } catch { return ''; }
};
const plain = (text) => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

const DOES = {
  enable: async () => ({ ok: true, said: '' }),
  bootout: async (target) => {
    const label = target.split('/').at(-1), { [label]: one, ...rest } = loaded(); if (one === undefined) return { ok: false, said: 'Boot-out failed: 3: No such process' };
    if (born(one.pid) === one.born) process.kill(one.pid, 'SIGTERM'); while (born(one.pid) === one.born) await new Promise((done) => { setTimeout(done, 20); });
    writeFileSync(kept, JSON.stringify(rest)); return { ok: true, said: '' };
  },
  bootstrap: async (_session, file) => {
    const text = readFileSync(file, 'utf8'), label = plain(/<key>Label<\/key><string>([^<]*)</.exec(text)[1]); if (loaded()[label] !== undefined) return { ok: false, said: 'Bootstrap failed: 5: Input/output error' };
    const [program, ...args] = [...text.split('<key>ProgramArguments</key>')[1].split('</array>')[0].matchAll(/<string>([^<]*)</g)].map(([, one]) => plain(one));
    const child = spawn(program, args, { cwd: '/', env: { HOME: home, PATH: '/usr/bin:/bin:/usr/sbin:/sbin' }, detached: true, stdio: 'ignore' }); child.unref();
    writeFileSync(kept, JSON.stringify({ ...loaded(), [label]: { pid: child.pid, born: born(child.pid) || 'over' } })); return { ok: true, said: '' };
  },
};
const computer = async (command, [does, ...more]) => { appendFileSync(join(home, 'computer.log'), `${command} ${does}\n`); return command === 'launchctl' && DOES[does] ? DOES[does](...more) : { ok: false, said: `no ${command} ${does}` }; };

/** `off`: this computer was turned off. `on`: somebody signs in again, and it starts what is on its list. */
const list = join(home, 'Library', 'LaunchAgents'), entries = () => (existsSync(list) ? readdirSync(list) : []);
if (process.argv[2] === 'off') { for (const label of Object.keys(loaded())) await DOES.bootout(label); process.exit(0); }
if (process.argv[2] === 'on') { for (const name of entries()) await DOES.bootstrap('', join(list, name)); process.exit(0); }

const around = join(home, 'around.json'), one = made('2.0.0'), there = { folder: join(home, '.recued-workshop'), its: one, makers: makeMakers(one.bytes), router: { gone: true }, given: {}, names: [], ...(existsSync(around) ? JSON.parse(readFileSync(around, 'utf8')) : { taken: new Error('nobody has a port') }) };
const its = { home, account: home, main: fileURLToPath(import.meta.url), run: computer, named: inPlace(there, (line) => console.log(line)) }, begin = (command) => { appendFileSync(join(home, 'computer.log'), `begins ${command.slice(2).join(' ')}\n`); return true; };
if (process.argv[2] === 'win32') await run(process.argv.slice(3), { ...its, platform: 'win32', env: { APPDATA: home }, begin }); else await run(process.argv.slice(2), { ...its, platform: 'darwin', uid: 501 });
