/** Explicitly requested setup only. Keep the optional Python tools separate from the
 *  operating system and from the ordinary Workshop install and startup commands. */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { delimiter, join, resolve } from 'node:path';

const windows = process.platform === 'win32';
const env = resolve(import.meta.dirname, '../../.venv-faces');
const bin = join(env, windows ? 'Scripts' : 'bin'), python = join(bin, windows ? 'python.exe' : 'python');
const run = (file, args, options = {}) => {
  const result = spawnSync(file, args, { stdio: 'inherit', ...options });
  if (result.status !== 0) {
    console.error(result.error?.message ?? 'Installation failed. Check that a C++ compiler is available.');
    if (result.error?.code === 'ENOENT') console.error('Install Python 3.12 or set WORKSHOP_PYTHON to its executable.');
    process.exit(1);
  }
};
if (!existsSync(join(env, 'pyvenv.cfg'))) {
  const choice = process.env.WORKSHOP_PYTHON;
  run(choice || (windows ? 'py' : 'python3.12'), [...(windows && !choice ? ['-3.12'] : []), '-m', 'venv', env]);
}
const settings = { env: { ...process.env, PATH: bin + delimiter + process.env.PATH, PIP_DISABLE_PIP_VERSION_CHECK: '1' } };
const install = (...packages) => run(python, ['-m', 'pip', 'install', '--no-cache-dir', ...packages], settings);
// face_recognition_models imports pkg_resources. dlib builds against CMake on this machine.
install('setuptools<81', 'wheel', 'cmake<4', 'numpy<2', 'pillow', 'click');
install('--no-build-isolation', 'face_recognition==1.3.0', 'dlib==20.0.1');
run(join(bin, windows ? 'face_recognition.exe' : 'face_recognition'), ['--help'], settings);
console.log('Local face matching is ready. Turn on “Scan for faces” in Workshop setup.');
