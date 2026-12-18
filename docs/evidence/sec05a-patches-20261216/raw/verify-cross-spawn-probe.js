'use strict';

/**
 * SEC-05A cross-spawn dependency behavior probe.
 * Usage: APP_ROOT=<worktree-with-node_modules> node verify-cross-spawn-probe.js
 * Prints deterministic JSON on stdout; exits non-zero on probe failure.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const APP_ROOT = path.resolve(process.env.APP_ROOT || path.resolve(__dirname, '../../../..'));

function pkgVersion(name) {
  return JSON.parse(fs.readFileSync(path.join(APP_ROOT, 'node_modules', name, 'package.json'), 'utf8')).version;
}
function nodeRequire(name) {
  return require(path.join(APP_ROOT, 'node_modules', name));
}

function spawnAsync(crossSpawn, command, args) {
  return new Promise((resolve, reject) => {
    let stdout = '';
    let stderr = '';
    const child = crossSpawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('error', reject);
    child.on('close', (code, signal) => resolve({ code, signal, stdout, stderr }));
  });
}

async function main() {
  const crossSpawn = nodeRequire('cross-spawn');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sec05a-cross-spawn-'));
  const results = {};
  try {
    const nodeCode = 'process.stdout.write(JSON.stringify({argv:process.argv.slice(1),env:process.env.SEC05A_PROBE||null}))';
    const args = ['hello world', 'quote"here', 'semi;colon', '$HOME', 'back\\slash', "single'quote"];
    const syncRun = crossSpawn.sync(process.execPath, ['-e', nodeCode, ...args], {
      encoding: 'utf8',
      env: { ...process.env, SEC05A_PROBE: 'probe-env' },
    });
    results.sync_args_env = {
      status: syncRun.status,
      stdout: syncRun.stdout,
      stderr: syncRun.stderr,
      error: syncRun.error ? syncRun.error.code : null,
    };

    const exitRun = crossSpawn.sync(
      process.execPath,
      ['-e', 'process.stdout.write("out");process.stderr.write("err");process.exit(7)'],
      { encoding: 'utf8' },
    );
    results.exit_code = { status: exitRun.status, stdout: exitRun.stdout, stderr: exitRun.stderr };

    const missing = crossSpawn.sync('nonexistent-sec05a-command', [], { encoding: 'utf8' });
    results.missing_command = { status: missing.status, error: missing.error ? missing.error.code : null };

    const shellRun = crossSpawn.sync('echo shell-ok', [], { shell: true, encoding: 'utf8' });
    results.shell_true = { status: shellRun.status, stdout: shellRun.stdout, stderr: shellRun.stderr };

    const script = path.join(tmp, 'shebang-probe');
    fs.writeFileSync(script, '#!/usr/bin/env node\nprocess.stdout.write(JSON.stringify(process.argv.slice(2)));\n', { mode: 0o755 });
    const shebangRun = crossSpawn.sync(script, ['from-shebang', 'two words'], { encoding: 'utf8' });
    results.shebang_executable = {
      status: shebangRun.status,
      stdout: shebangRun.stdout,
      stderr: shebangRun.stderr,
      error: shebangRun.error ? shebangRun.error.code : null,
    };

    results.spawn_async = await spawnAsync(crossSpawn, process.execPath, [
      '-e',
      'process.stdout.write("async-out");process.stderr.write("async-err");process.exit(3)',
    ]);

    const typeormCli = spawnSync(process.execPath, [path.join(APP_ROOT, 'node_modules', 'typeorm', 'cli.js'), '--version'], {
      encoding: 'utf8',
    });
    results.typeorm_cli_version = {
      status: typeormCli.status,
      stdout: typeormCli.stdout.trim(),
      stderr: typeormCli.stderr.trim(),
    };

    results.platform = process.platform;
    results.windows_batch_path_exercised = false;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const output = {
    version: pkgVersion('cross-spawn'),
    resolved: require.resolve(path.join(APP_ROOT, 'node_modules', 'cross-spawn')),
    results,
  };
  process.stdout.write(JSON.stringify(output, null, 2) + '\n');
}

main().catch((err) => {
  process.stderr.write((err && err.stack) || String(err));
  process.exit(1);
});
