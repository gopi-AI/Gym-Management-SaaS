const assert = require('node:assert/strict');
const fs = require('node:fs');

const [before, after] = process.argv.slice(2).map(file => JSON.parse(fs.readFileSync(file, 'utf8')));
const { schemaDrift: baselineDrift, ...baseline } = before;
const { schemaDrift: candidateDrift, ...candidate } = after;
assert.deepEqual(candidate, baseline);
const drift = {};
for (const kind of ['up', 'down']) {
  const a = baselineDrift[kind].map(row => JSON.stringify(row));
  const b = candidateDrift[kind].map(row => JSON.stringify(row));
  const orderEqual = JSON.stringify(a) === JSON.stringify(b);
  assert.deepEqual(b.sort(), a.sort(), 'generated schema-diff statement multiset ' + kind);
  drift[kind] = { statements: a.length, orderEqual, multisetEqual: true };
}
console.log(JSON.stringify({ entitiesMigrationsRlsEqual: true, drift }, null, 2));
