import hashlib
import json
import os
import stat
import subprocess
from pathlib import Path

base = Path('/home/cyberbeast/Projects')
protected_names = [
    'Gym-Management-SaaS',
    'gym-saas-campaign-frontend-cache',
    'gym-saas-campaign-p006-20261201',
    'gym-saas-def-26-implementation',
    'gym-saas-def-26-organization-deactivation',
]
other_names = [
    'gym-saas-campaign-active-20261215',
    'gym-saas-sec02b-remediation-47dbd88f',
    'gym-saas-sec03b-bcrypt-a6d8e39f',
    'gym-saas-sec04-multer-feeb80a1',
    'gym-saas-sec05-patches-2e9c9164',
    'gym-saas-sec05a-patches-ef3bcd10',
    'gym-saas-sec06-serializer-60f8f508',
    'gym-saas-wp04c3-reconciliation-9001ed51',
    'gym-saas-sec07-nest-4987e4fd',
    'gym-saas-sec07-baseline-4987e4fd',
]


def digest(contents):
    return hashlib.sha256(contents).hexdigest()


def git(root, *args):
    return subprocess.check_output(
        ['git', '-C', str(root), *args], env={**os.environ, 'GIT_OPTIONAL_LOCKS': '0'}
    )


def snapshot(root):
    status = git(root, 'status', '--porcelain=v1', '-z', '--untracked-files=all')
    entries = git(root, 'ls-files', '--others', '--exclude-standard', '-z').split(b'\0')
    untracked = hashlib.sha256()
    for entry in filter(None, entries):
        path = root / os.fsdecode(entry)
        mode = path.lstat().st_mode
        data = os.fsencode(os.readlink(path)) if stat.S_ISLNK(mode) else path.read_bytes()
        untracked.update(entry + b'\0' + str(mode).encode() + b'\0' + digest(data).encode() + b'\n')
    head, tree = git(root, 'rev-parse', 'HEAD', 'HEAD^{tree}').decode().splitlines()
    return {
        'head': head,
        'tree': tree,
        'status_sha256': digest(status),
        'working_diff_sha256': digest(git(root, 'diff', '--binary', '--no-ext-diff')),
        'index_diff_sha256': digest(git(root, 'diff', '--cached', '--binary', '--no-ext-diff')),
        'untracked_path_mode_content_sha256': untracked.hexdigest(),
        'untracked_files': len(entries) - 1,
    }


def canonical(obj):
    return json.dumps(obj, sort_keys=True, separators=(',', ':')).encode()


names = protected_names + other_names
snap = {name: snapshot(base / name) for name in names}
protected = {name: snap[name] for name in protected_names}
out = {
    'recorded_at': '2026-12-17',
    'protected_pretty_sha256': digest(json.dumps(protected, indent=2, sort_keys=True).encode()),
    'protected_canonical_sha256': digest(canonical(protected)),
    'protected_snapshot': protected,
    'snapshot': snap,
}
print(json.dumps(out, indent=2, sort_keys=True))
