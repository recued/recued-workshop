/** What makes a folder a Mac app: its description, its picture, and the program that a click starts. This needs a Mac with Apple's command line
 *  tools. Whoever builds it gets an app that runs on this Mac. For other Macs it has to be signed by somebody Apple knows. */
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { MAC_APP } from '../../app/server/by-itself.mjs';

const NAME = 'Recued Workshop', OLDEST = '13.5'; // as Node.js 24
const about = (version) => ({
  CFBundleIdentifier: MAC_APP, CFBundleName: NAME, CFBundleDisplayName: NAME, CFBundleExecutable: NAME, CFBundleIconFile: 'AppIcon',
  CFBundlePackageType: 'APPL', CFBundleInfoDictionaryVersion: '6.0', CFBundleShortVersionString: version, CFBundleVersion: version,
  LSMinimumSystemVersion: OLDEST, LSApplicationCategoryType: 'public.app-category.business', NSHighResolutionCapable: true, NSPrincipalClass: 'NSApplication',
  // What the Mac shows when it asks. Without this it gives no reason.
  NSLocalNetworkUsageDescription: 'Recued Workshop speaks to your Recued and to your router if they are on your network.',
});

/** Icons on a Mac leave a margin, so this one is as large as the others. */
const picture = async (svg, size) => {
  const drawn = Math.round(size * 824 / 1024), side = Math.floor((size - drawn) / 2), rest = size - drawn - side;
  return sharp(svg, { density: 72 * drawn / 64 }).resize(drawn, drawn).extend({ top: side, left: side, bottom: rest, right: rest, background: { r: 0, g: 0, b: 0, alpha: 0 } }).png();
};
const icon = async (svg, file) => {
  const scratch = await mkdtemp(join(tmpdir(), 'workshop-icon-')), set = join(scratch, 'AppIcon.iconset');
  try {
    await mkdir(set);
    await Promise.all([16, 32, 128, 256, 512].flatMap((size) => [1, 2].map(async (times) => (await picture(svg, size * times)).toFile(join(set, `icon_${size}x${size}${times === 2 ? '@2x' : ''}.png`)))));
    execFileSync('iconutil', ['-c', 'icns', '-o', file, set]);
  } finally { await rm(scratch, { recursive: true, force: true }); }
};

/** `contents`: the `Contents` of the app, with Node.js and the files there already. */
export const makeMacApp = async ({ contents, version, cpu }) => {
  await Promise.all(['MacOS', 'Resources'].map((folder) => mkdir(join(contents, folder), { recursive: true })));
  execFileSync('plutil', ['-convert', 'xml1', '-o', join(contents, 'Info.plist'), '-'], { input: JSON.stringify(about(version)) });
  await icon(await readFile(join(import.meta.dirname, '../../app/page/icon.svg')), join(contents, 'Resources/AppIcon.icns'));
  execFileSync('xcrun', ['clang', '-arch', cpu === 'x64' ? 'x86_64' : cpu, `-mmacosx-version-min=${OLDEST}`, '-fobjc-arc', '-Os', '-Wall', '-Werror', '-framework', 'Cocoa',
    join(import.meta.dirname, 'main.m'), '-o', join(contents, 'MacOS', NAME)], { stdio: ['ignore', 'ignore', 'inherit'] });
  execFileSync('codesign', ['--force', '--sign', '-', join(contents, '..')], { stdio: 'ignore' });
};
