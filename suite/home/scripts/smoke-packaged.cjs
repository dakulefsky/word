'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');

if (process.platform !== 'win32') {
  throw new Error('The packaged Suite Home smoke test must run on Windows.');
}

const root = path.resolve(__dirname, '..');
const executable = path.join(root, 'release', 'win-unpacked', 'Sefer Suite.exe');
if (!fs.existsSync(executable)) {
  throw new Error('Packaged Suite Home executable not found: ' + executable);
}

for (const [label, args] of [
  ['protocol registration', ['--protocol-smoke-test']],
  ['packaged renderer', ['--smoke-test']],
]) {
  const result = spawnSync(executable, args, {
    cwd: path.dirname(executable),
    encoding: 'utf8',
    timeout: 60_000,
    windowsHide: true,
  });

  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) throw result.error;
  if (result.signal || result.status !== 0) {
    throw new Error('Packaged Suite Home ' + label + ' check failed (status ' + (result.status ?? 'unknown') + ', signal ' + (result.signal ?? 'none') + ').');
  }
  if (result.pid) {
    fs.rmSync(path.join(os.tmpdir(), 'SeferSuite-SmokeTests-' + result.pid), { recursive: true, force: true });
  }
}
process.stdout.write('Packaged Suite Home smoke tests passed.\\n');
