'use strict';

/**
 * SEC-03B bcrypt 6.0.0 runtime and compatibility verification.
 *
 * Run from the repository root: node docs/evidence/sec03b-bcrypt-20261216/raw/verify-bcrypt-runtime.js
 * Exits 0 only when the native module loads and every compatibility assertion passes.
 */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '../../../..');
const bcryptDir = path.join(repoRoot, 'node_modules', 'bcrypt');
const bcrypt = require(bcryptDir);
const baseline = require(path.join(__dirname, 'bcrypt5-baseline.json'));
const nodeGypBuild = require(path.join(repoRoot, 'node_modules', 'node-gyp-build'));

async function main() {
  const version = require(path.join(bcryptDir, 'package.json')).version;
  const bindingPath = nodeGypBuild.path(bcryptDir);
  const bindingBytes = fs.readFileSync(bindingPath);
  const bindingSha256 = crypto.createHash('sha256').update(bindingBytes).digest('hex');
  const password = baseline.historical_password_fixture;
  const boundary = 'A'.repeat(72);

  const historical = {
    exact_2b: await bcrypt.compare(password, baseline.historical_hash_2b),
    wrong_2b: await bcrypt.compare('wrong-password', baseline.historical_hash_2b),
    exact_2a: await bcrypt.compare(password, baseline.legacy_hash_2a),
    exact_2y: await bcrypt.compare(password, baseline.legacy_hash_2y),
    boundary_72: await bcrypt.compare(boundary, baseline.boundary_hash_2b),
    boundary_73: await bcrypt.compare(boundary + 'B', baseline.boundary_hash_2b),
    empty: await bcrypt.compare('', baseline.historical_hash_2b),
  };

  const newHash = await bcrypt.hash(password, 10);
  const generated = {
    format_2b_cost_10: /^\$2b\$10\$/.test(newHash),
    rounds: bcrypt.getRounds(newHash),
    verifies_password: await bcrypt.compare(password, newHash),
    rejects_wrong_password: await bcrypt.compare('wrong-password', newHash),
  };

  const result = {
    version,
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    native_binding_path: bindingPath,
    native_binding_sha256: bindingSha256,
    native_binding_bytes: bindingBytes.length,
    historical_baseline: baseline,
    historical_bcrypt6_checks: historical,
    new_hash: newHash,
    new_hash_checks: generated,
  };

  assert.equal(version, '6.0.0');
  assert.equal(historical.exact_2b, true);
  assert.equal(historical.wrong_2b, false);
  assert.equal(historical.exact_2a, true);
  assert.equal(historical.exact_2y, baseline.legacy_verify_2y);
  assert.equal(historical.boundary_72, baseline.boundary_72_verify);
  assert.equal(historical.boundary_73, baseline.boundary_73_verify);
  assert.equal(historical.empty, baseline.empty_verify);
  assert.equal(generated.format_2b_cost_10, true);
  assert.equal(generated.rounds, 10);
  assert.equal(generated.verifies_password, true);
  assert.equal(generated.rejects_wrong_password, false);

  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
