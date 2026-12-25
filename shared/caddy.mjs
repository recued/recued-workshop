/** Goes over to another version of Caddy, or looks again at the one the app knows: `npm run caddy -- 2.12.0`. It fetches what the makers of Caddy have for each kind of computer,
 *  holds it against their own list of sums, looks whether the program and its license are in it, and only then writes down what the app goes by. */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { CADDY, unpacked } from '../app/server/caddy.mjs';

const version = process.argv[2] ?? CADDY.version, sumOf = (bytes, kind) => createHash(kind).update(bytes).digest('hex');
const fetched = async (name) => { const url = `${CADDY.from}/v${version}/caddy_${version}_${name}`, reply = await fetch(url); if (!reply.ok) throw new Error(`${url} answered ${reply.status}.`); return Buffer.from(await reply.arrayBuffer()); };
const sums = new Map((await fetched('checksums.txt')).toString().split('\n').map((line) => line.split(/\s+/).reverse()));
const rows = await Promise.all(Object.entries(CADDY.files).map(async ([kind, [name]]) => {
  const bytes = await fetched(name); if (sumOf(bytes, 'sha512') !== sums.get(`caddy_${version}_${name}`)) throw new Error(`“${name}” is not what its makers have on their list.`);
  const files = await unpacked(bytes, name), program = files.get(kind.startsWith('win32') ? 'caddy.exe' : 'caddy'); if (!(program?.length > 10_000_000) || !/Apache License\s+Version 2\.0/.test(String(files.get('LICENSE')))) throw new Error(`“${name}” does not have the program and its license in it.`);
  return `    '${kind}': ['${name}', ${bytes.length.toLocaleString('en-US').replaceAll(',', '_')}, '${sumOf(bytes, 'sha256')}'],\n`;
}));
const change = (name, to) => { const file = new URL(`../${name}`, import.meta.url), was = readFileSync(file, 'utf8'), next = to(was); if (next !== was) writeFileSync(file, next); console.log(`${name}: ${next === was ? 'all is as it was' : 'written'}`); };
change('app/server/caddy.mjs', (text) => text.replace(/version: '[\d.]+'/, () => `version: '${version}'`).replace(/( files: \{\n)[^}]*(  \},\n)/, (_all, before, after) => `${before}${rows.join('')}${after}`));
change('THIRD-PARTY.md', (text) => text.replaceAll(CADDY.version, version));
