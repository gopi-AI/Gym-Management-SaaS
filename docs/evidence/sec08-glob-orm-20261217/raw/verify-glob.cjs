const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createRequire } = require('node:module');
const path = require('node:path');

const loadApp = createRequire(path.join(process.argv[2], 'package.json'));
const app = path.dirname(loadApp.resolve('./package.json'));
const loadOrm = createRequire(loadApp.resolve('typeorm'));
const loadWebConfig = createRequire(loadApp.resolve('eslint-config-next', { paths: [path.join(app, 'apps/web')] }));
const loadWebLint = createRequire(loadWebConfig.resolve('typescript-eslint'));
const loadWebEstree = createRequire(loadWebLint.resolve('@typescript-eslint/typescript-estree'));
const loadRootEstree = createRequire(loadApp.resolve('@typescript-eslint/typescript-estree'));
const loadOrmGlob = createRequire(loadOrm.resolve('glob'));

function matcher(loader) {
  const implementation = loader('minimatch');
  return implementation.minimatch ?? implementation;
}

function version(loader, name) {
  let directory = path.dirname(loader.resolve(name));
  while (directory !== path.dirname(directory)) {
    const file = path.join(directory, 'package.json');
    if (fs.existsSync(file)) {
      const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (manifest.name === name) return manifest.version;
    }
    directory = path.dirname(directory);
  }
  throw new Error('Package manifest not located for ' + name);
}

function testMatchers() {
  const cases = [
    ['src/domain/example.entity.ts', 'src/**/*.entity{.ts,.js}', true],
    ['src/domain/example.entity.js', 'src/**/*.entity{.ts,.js}', true],
    ['src/domain/example.entity.d.ts', 'src/**/*.entity{.ts,.js}', false],
    ['src/migrations/__specs__/first.spec.ts', 'src/migrations/*{.ts,.js}', false],
    ['src/.internal/test.ts', 'src/**/*.ts', false],
    ['src/.internal/test.ts', 'src/.internal/*.ts', true],
    ['src/spec1.ts', 'src/spec{1..3}.ts', true],
    ['src/spec4.ts', 'src/spec{1..3}.ts', false],
    ['src/Mixed.ts', 'src/mixed.ts', false],
    ['src/nested/file.ts', 'src/*.ts', false],
  ];
  return [loadApp, loadRootEstree, loadWebEstree, loadOrmGlob].map(loader => {
    const mm = matcher(loader);
    for (const [filename, pattern, expected] of cases) assert.equal(mm(filename, pattern), expected, pattern);
    const loadMinimatch = createRequire(loader.resolve('minimatch'));
    const brace = loadMinimatch('brace-expansion');
    const expand = brace.expand ?? brace;
    assert.deepEqual(expand('a{b,c}{01..02}'), ['ab01', 'ab02', 'ac01', 'ac02']);
    assert.deepEqual(expand('a\\{b,c\\}'), ['a{b,c}']);
    return { minimatch: version(loader, 'minimatch'), braceExpansion: version(loadMinimatch, 'brace-expansion'), passed: cases.length + 2 };
  });
}

const glob = loadOrm('glob');
assert.equal(typeof glob.sync, 'function');
const ormFiles = Object.fromEntries([
  ['entities', 'src/**/*.entity{.ts,.js}'],
  ['migrations', 'src/migrations/*{.ts,.js}'],
].map(([key, pattern]) => [key, glob.sync(path.join(app, pattern)).map(file => path.relative(app, file)).sort()]));
assert.equal(ormFiles.migrations.length, 68);
assert.ok(ormFiles.entities.length > 0);
assert.equal(new Set(ormFiles.entities).size, ormFiles.entities.length);

console.log(JSON.stringify({
  controls: testMatchers(), glob: version(loadOrm, 'glob'), ormFiles,
}, null, 2));
