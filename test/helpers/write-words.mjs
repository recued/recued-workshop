/** Writes the list of words into LAYOUT.md: `node test/helpers/write-words.mjs`. A test fails while the list is not up to date. */
import { readFileSync, writeFileSync } from 'node:fs';
import { WORDS } from '../../app/page/words.js';

const FILE = new URL('../../app/LAYOUT.md', import.meta.url);
export const written = () => {
  const text = readFileSync(FILE, 'utf8'), [before, rest] = text.split('<!-- words -->'), after = rest.split('<!-- /words -->')[1];
  return { text, now: `${before}<!-- words -->\n\`\`\`json\n{\n${Object.entries(WORDS).map(([name, words]) => `  ${JSON.stringify(name)}: ${JSON.stringify(words)}`).join(',\n')}\n}\n\`\`\`\n<!-- /words -->${after}` };
};
if (import.meta.url === `file://${process.argv[1]}`) writeFileSync(FILE, written().now);
