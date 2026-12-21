import hashlib
import json
from pathlib import Path
import re
import sys

control, candidate, prior_audit = map(Path, sys.argv[1:])
raw = candidate / 'coverage/wp10-f01'

def load(file):
    return json.loads(file.read_bytes())

def digest(data):
    return hashlib.sha256(data).hexdigest()

def document_hash(value):
    return digest(json.dumps(value, sort_keys=True, separators=(',', ':')).encode())

def generated_files(root, directory):
    result = {}
    for file in sorted((root / directory).rglob('*')):
        if not file.is_file():
            continue
        body = file.read_bytes()
        if file.relative_to(root).as_posix() == 'dist/build-info.json':
            info = json.loads(body)
            assert info.pop('built_at')
            body = json.dumps(info, sort_keys=True).encode()
        result[file.relative_to(root).as_posix()] = digest(body)
    assert result, directory
    return result

def compare_compiled(directory):
    diff_left = generated_files(control, directory)
    diff_right = generated_files(candidate, directory)
    assert diff_left == diff_right, (directory, sorted(diff_left.keys() ^ diff_right.keys()),
        [name for name in diff_left.keys() & diff_right.keys() if diff_left[name] != diff_right[name]][:12])
    return {'files':len(diff_left), 'inventorySha256':document_hash(diff_left)}

def relative(file, repo):
    return Path(file).relative_to(repo).as_posix()

def jest(label, where, repo):
    run = load(raw / f'{label}-{where}-jest.json')
    assert run['success'] and run['numFailedTests'] == run['numPendingTests'] == 0
    cases = sorted((relative(suite['name'], repo),case['fullName'],case['status'])
                   for suite in run['testResults'] for case in suite['assertionResults'])
    coverage = load(raw / f'{label}-{where}-cov/coverage-summary.json')
    details = {relative(file,repo): value for file,value in coverage.items() if file != 'total'}
    assert len(cases) == run['numPassedTests'] and all(case[-1] == 'passed' for case in cases)
    assert len(details) == 2 and all(entry['lines']['covered'] > 0 for entry in details.values())
    return (cases, details, coverage['total'])

def next_manifest(repo, name):
    out = repo / 'apps/web/.next'
    build_id = (out / 'BUILD_ID').read_text().strip()
    obj = json.loads((out / name).read_text().replace(build_id,'<BUILD_ID>'))
    if name == 'prerender-manifest.json':
        obj.pop('preview', None)
    return obj

def route_summary(label):
    log = (raw / f'{label}-web-build.log').read_text()
    lines = [line.strip() for line in log.splitlines()
             if re.match(r'^[┌├└] [○●ƒ] ',line.strip())]
    assert lines, log[-2200:]
    return lines

def web_semver(repo):
    out = repo / 'apps/web/.next/standalone'
    assert out.is_dir()
    return {f.relative_to(out).as_posix(): json.loads(f.read_text()).get('version')
            for f in out.rglob('semver/package.json')}

def audit_shape(vulns):
    return {name:(row['severity'],tuple(sorted(row['nodes'])),
           tuple(sorted((item['url'], item['name'], item['range']) if isinstance(item,dict) else ('',item,'')
                        for item in row['via'])))
            for name,row in vulns.items()}

builds = {k:compare_compiled(k) for k in ('dist','packages/contracts/dist')}
for where in ('root','web'):
    ctrl_jest = jest('control',where,control)
    cand_jest = jest('candidate',where,candidate)
    assert ctrl_jest == cand_jest, where
    builds[where+'Jest'] = {'testCases':len(cand_jest[0]), 'coverage':cand_jest[1], 'assertionsSha256':document_hash(cand_jest[0])}
for name in ('routes-manifest.json','prerender-manifest.json','server/app-paths-manifest.json'):
    a,b=(next_manifest(root,name) for root in (control,candidate))
    assert a==b, name
    builds[name] = {'sha256':document_hash(a)}
routes=route_summary('control')
assert routes==route_summary('candidate')
assert web_semver(control)==web_semver(candidate)
builds['webBuild']={'routes':len(routes),'routeInventorySha256':document_hash(routes),'standaloneSemver':web_semver(candidate)}
for gate in ('root-lint','web-lint','root-typecheck','web-typecheck'):
    left = (raw / f'control-{gate}.log').read_text().replace(str(control), '<repo>')
    right = (raw / f'candidate-{gate}.log').read_text().replace(str(candidate), '<repo>')
    if gate.endswith('-lint'):
        # ESLint aligns rule IDs to the longest message before path normalization.
        padding = r" {3,}(?=(?:[@\w-]+/)+[\w-]+$)"
        left, right = (re.sub(padding, '  ', log, flags=re.M) for log in (left, right))
    assert left == right, gate
    builds[gate]={'diagnosticsSha256':digest(left.encode())}

original = audit_shape(load(prior_audit)['vulnerabilities'])
assert len(original)==30 and original['semver'][2][0][0].endswith('GHSA-rfgr-cjwv-66j6')
del original['semver']
audit_full = load(raw/'audit-full.json')
audit_now = audit_shape(audit_full['vulnerabilities'])
assert audit_now == original, {
    'new': sorted(set(audit_now)-set(original)), 'missing':sorted(set(original)-set(audit_now)),
    'changed':[name for name in audit_now.keys() & original.keys() if audit_now[name]!=original[name]],
}
audit = {}
for label, expected in [('full',29),('production',0),('web-production',0)]:
    scan = load(raw/f'audit-{label}.json')
    totals = scan['metadata']['vulnerabilities']
    assert totals['total'] == totals['moderate'] == expected and len(scan['vulnerabilities'])==expected
    direct = sorted({v['url'].rsplit('/',1)[-1] for entry in scan['vulnerabilities'].values() for v in entry['via'] if isinstance(v,dict)})
    assert 'GHSA-rfgr-cjwv-66j6' not in direct
    if label == 'full':
        assert direct == sorted(['GHSA-c6wh-w8c3-cv3g','GHSA-c859-jr93-m5j4','GHSA-g3hv-75wg-m249'])
    audit[label] = dict(entries=expected, distinctAdvisories=direct)
for label in ('candidate','control'):
    assert len((raw/f'{label}.commands').read_text().splitlines())==9
    assert re.search(r'^added 942 packages', (raw/f'{label}-install.log').read_text(), re.M)
result = {'toolingAndBuildParity':builds,'audit':audit,'signatures':load(raw/'signatures.json'),
          'resolvedGraph':load(raw/'resolution.json'),'registryAndProvenance':load(raw/'registry.json')}
(raw/'results.json').write_text(json.dumps(result,indent=2)+'\n')
print(json.dumps({'compiled':{k:builds[k]['files'] for k in ('dist','packages/contracts/dist')},
    'tests':{k:builds[k]['testCases'] for k in ('rootJest','webJest')},
    'webRoutes':builds['webBuild']['routes'], 'findings':audit, 'signatures':result['signatures']}, indent=2))
