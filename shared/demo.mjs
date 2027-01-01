/** Build one portable HTML file. Only the listed browser modules and two
 * shipped photos are eligible. No server, live SDK or installed data. */
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const files = new Set(['app/page/ui.js', 'app/page/look.js', 'app/page/blocks/register-clock.js', 'app/page/pricing.js',
  'app/page/blocks/roster.js', 'shared/sample/register-columns.js', 'shared/sample/sheets.js', 'shared/sample/menu.js',
  'shared/sample/forms.js', 'shared/sample/blueprint.js', 'shared/sample/scenarios.js', 'shared/sample/web.js', 'shared/sample/choices.js', 'shared/sample/welcome.js', 'shared/sample/studio.js', 'shared/sample/model.js', 'shared/sample/service.js', 'shared/sample/industries.js']);
const hash = content => "'sha256-" + createHash('sha256').update(content).digest('base64') + "'";

// Rewrite relative ES module sources to self-contained data URLs. Browsers
// still parse each file as a module, including when opened from disk.
function inline(name, ancestors = []) {
  const path = resolve(root, name);
  if (!files.has(name) || ancestors.includes(name)) throw new Error('Unexpected demo dependency: ' + name);
  const source = readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
  return source.replace(/^(import .*? from )'([^']+)';$/gm, (_, statement, spec) => {
    const target = relative(root, resolve(dirname(path), spec)).replaceAll('\\', '/');
    const code = inline(target, [...ancestors, name]);
    return statement + "'data:text/javascript;base64," + Buffer.from(code).toString('base64') + "';";
  });
}

export function buildDemo() {
  const excelRoot = new URL('.', import.meta.resolve('read-excel-file/package.json'));
  const excel = name => readFileSync(new URL(name, excelRoot), 'utf8').replace(/\r\n/g, '\n');
  const reader = '/*' + excel('LICENSE') + '*/\n' +
    excel('bundle/read-excel-file.min.js').split('//# sourceMappingURL=')[0];
  const script = inline('shared/sample/web.js');
  const style = readFileSync(resolve(root, 'shared/sample/style.css'), 'utf8').replace(/\r\n/g, '\n');
  const photo = name => readFileSync(resolve(root, 'app/page/practice-' + name + '.jpg')).toString('base64');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${hash(script)} ${hash(reader)} data:; style-src ${hash(style)}; img-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'">
<meta name="referrer" content="no-referrer">
<title>Try Recued Workshop · Five sample businesses</title>
<link rel="icon" href="data:,">
<style>${style}</style>
</head>
<body class="lab-host">
<header class="lab-web"><strong>Recued Workshop</strong><span>Interactive demo · No account needed</span></header>
<main id="demo"><noscript>Enable JavaScript to try the sample businesses.</noscript></main>
<div id="photos" hidden><img alt="" src="data:image/jpeg;base64,${photo('portrait')}"><img alt="" src="data:image/jpeg;base64,${photo('wide')}"></div>
<script>${reader}</script>
<script type="module">${script}</script>
</body>
</html>\n`;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const dest = resolve(root, 'demo/index.html');
  const page = buildDemo();
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, page);
  console.log('Open ' + dest + ' in a browser, or serve this single file as a static page.');
}
