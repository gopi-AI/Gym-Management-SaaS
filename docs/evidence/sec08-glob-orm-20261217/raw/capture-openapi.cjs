const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const { createRequire } = require('node:module');
const path = require('node:path');

const [appRoot, output] = process.argv.slice(2);
const load = createRequire(path.join(appRoot, 'package.json'));
const fromSwagger = createRequire(load.resolve('@nestjs/swagger'));
const yaml = fromSwagger('js-yaml');

function sorted(value) {
  if (Array.isArray(value)) return value.map(sorted);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, sorted(value[key])]));
}

function digest(value) {
  return createHash('sha256').update(value).digest('hex');
}

async function main() {
  load('reflect-metadata');
  const { NestFactory } = load('@nestjs/core');
  const { AppModule } = load('./dist/app.module.js');
  const { DocumentBuilder, SwaggerModule } = load('@nestjs/swagger');
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  try {
    const config = new DocumentBuilder().setTitle('Gym Management API').setVersion('1').build();
    const document = JSON.parse(JSON.stringify(SwaggerModule.createDocument(app, config)));
    const paths = Object.values(document.paths);
    const operations = paths.flatMap(item =>
      Object.entries(item).filter(([key]) => /^(get|post|put|patch|delete|head|options|trace)$/.test(key)));
    const refs = new Set(JSON.stringify(document).match(/"\$ref":"#[^"]+"/g) ?? []);
    assert.ok(operations.length > 4, 'full AppModule document required');
    assert.ok(document.paths['/v1/health']?.get, 'preserve the application health route');
    assert.ok(!Object.keys(document.paths).some(route => route.startsWith('/v1/v1/')));
    const body = JSON.stringify(sorted(document), null, 2) + '\n';
    fs.writeFileSync(output + '.json', body);
    const asYaml = yaml.dump(document);
    assert.deepStrictEqual(sorted(yaml.load(asYaml)), sorted(document));

    const unresolved = [];
    for (const ref of refs) {
      const pointer = JSON.parse(ref.slice('"$ref":'.length));
      const target = pointer.slice(2).split('/').reduce((value, part) =>
        value?.[decodeURIComponent(part).replace(/~1/g, '/').replace(/~0/g, '~')], document);
      if (target === undefined) unresolved.push(pointer);
    }
    fs.writeFileSync(output + '.summary.json', JSON.stringify({
      openapi: document.openapi,
      paths: paths.length,
      operations: operations.length,
      schemas: Object.keys(document.components?.schemas ?? {}).length,
      securitySchemes: Object.keys(document.components?.securitySchemes ?? {}).sort(),
      securedOperations: operations.filter(([, operation]) => operation.security?.length).length,
      refs: refs.size,
      unresolved,
      jsonSha256: digest(body),
      yamlSha256: digest(asYaml),
      yamlRoundTrip: true,
    }, null, 2) + '\n');
  } finally {
    await app.close();
  }
}

main().then(() => process.exit(0), error => {
  console.error(error?.stack ?? error);
  process.exit(1);
});
