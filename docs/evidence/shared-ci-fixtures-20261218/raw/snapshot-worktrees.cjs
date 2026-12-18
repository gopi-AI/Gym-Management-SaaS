'use strict';

const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { lstatSync, readFileSync, readlinkSync } = require('node:fs');
const path = require('node:path');
const prior = require('../../ci-finance-fixtures-20261218/raw/preservation-post.json');
const names = new Set([...Object.keys(prior.protected_snapshot), 'gym-saas-campaign-active-20261215', 'gym-saas-ci-finance-0829d613']);
const git = (cwd, ...args) => execFileSync('git', args, {
  cwd, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' }, maxBuffer: 64 * 1024 * 1024,
});
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const paths = String(git('.', 'worktree', 'list', '--porcelain', '-z')).split('\0')
  .filter((value) => value.startsWith('worktree ')).map((value) => value.slice(9));
const snapshots = {};
for (const directory of paths.filter((value) => names.has(path.basename(value))).sort()) {
  const untracked = String(git(directory, 'ls-files', '--others', '--exclude-standard', '-z')).split('\0').filter(Boolean).sort();
  const fingerprints = untracked.map((name) => {
    const file = path.join(directory, name);
    const metadata = lstatSync(file);
    const body = metadata.isSymbolicLink() ? Buffer.from(readlinkSync(file)) : readFileSync(file);
    return [name, metadata.mode, hash(body)];
  });
  snapshots[directory] = {
    head: String(git(directory, 'rev-parse', 'HEAD')).trim(),
    status: hash(git(directory, 'status', '--porcelain=v1', '-z', '-uall')),
    index: hash(git(directory, 'diff', '--cached', '--binary')),
    tracked: hash(git(directory, 'diff', '--binary')),
    untracked: hash(JSON.stringify(fingerprints)),
  };
}
if (Object.keys(snapshots).length !== names.size) throw new Error('Missing protected worktree');
console.log(JSON.stringify(snapshots, null, 2));
