const assert = require('node:assert/strict');
const fs = require('node:fs');

function identities(filename) {
  const raw = fs.readFileSync(filename, 'utf8').replace(/\x1b\[[0-9;]*m/g, '');
  const out = { passed: [], failed: [], skipped: [] };
  const labels = { '✓': 'passed', '✘': 'failed', '-': 'skipped' };
  for (const line of raw.split('\n')) {
    const match = line.match(/^\s+(✓|✘|-)\s+\d+\s+(.*)$/);
    if (match) out[labels[match[1]]].push(match[2].replace(/\s*\(\d+(\.\d+)?m?s\)\s*$/, '').trim());
  }
  for (const entries of Object.values(out)) entries.sort();
  return { outcomes: out, status429: (raw.match(/ 429 /g) ?? []).length };
}

const [baseline, candidate] = process.argv.slice(2).map(identities);
assert.equal(baseline.outcomes.passed.length, 39);
assert.equal(baseline.outcomes.failed.length, 6);
assert.equal(baseline.outcomes.skipped.length, 3);
assert.deepEqual(candidate, baseline);
console.log(JSON.stringify({
  passed: candidate.outcomes.passed.length, failed: candidate.outcomes.failed, skipped: candidate.outcomes.skipped,
  status429: candidate.status429, outcomesMatchAcceptedControl: true,
}, null, 2));
