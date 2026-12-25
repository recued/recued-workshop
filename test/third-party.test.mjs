/** What others have made is declared with its license: every package that `npm install` brings, and the program that the app fetches itself. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { it } from 'node:test';
import { CADDY } from '../app/server/caddy.mjs';

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8').replaceAll('\r\n', '\n'), said = read('THIRD-PARTY.md');
it('⛔ every package stands in THIRD-PARTY.md with its version and its license, and none that is gone', () => {
  // `sharp` has one for each kind of computer. Those with the same license are one row.
  const rows = [...new Set(Object.entries(JSON.parse(read('package-lock.json')).packages).filter(([path]) => path !== '').map(([path, { version, license }]) => `| ${path.split('node_modules/').at(-1).replace(/^(@img\/sharp(-libvips)?)-.+$/, '$1-…')} | ${version} | ${license} |`))].sort();
  assert.ok(rows.length > 30 && rows.every((row) => !row.includes('undefined')), 'each says its license'); assert.deepEqual([...said.matchAll(/^\| [@\w./…-]+ \| \d[\w.-]* \| .+ \|$/gm)].map(([row]) => row).sort(), rows, `it has to say:\n${rows.join('\n')}`);
});
it('⛔ Caddy stands there in the version that the app fetches', () => { assert.ok(said.includes(`(https://caddyserver.com) ${CADDY.version} is`) && said.includes(`/blob/v${CADDY.version}/LICENSE`)); assert.equal(read('README.md').includes('(THIRD-PARTY.md)'), true); });
