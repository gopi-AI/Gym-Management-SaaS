'use strict';

/**
 * SEC-06 continuation Swagger/OpenAPI probe.
 * Usage: APP_ROOT=<worktree-with-node_modules> node verify-openapi-probe.js
 * Builds a NestJS application with Swagger-decorated DTOs and controllers, creates the
 * OpenAPI document with SwaggerModule.createDocument, serves the JSON and YAML routes
 * with SwaggerModule.setup, and verifies semantic JSON/YAML equivalence including
 * schemas, references, security declarations and endpoint inventory.
 * Prints deterministic JSON on stdout; exits non-zero on probe failure.
 */
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

const APP_ROOT = path.resolve(process.env.APP_ROOT || path.resolve(__dirname, '../../../..'));
const SWAGGER_ROOT = path.join(APP_ROOT, 'node_modules', '@nestjs', 'swagger');
const swaggerRequire = createRequire(path.join(SWAGGER_ROOT, 'package.json'));
const jsyamlEntry = swaggerRequire.resolve('js-yaml');
const jsyaml = require(jsyamlEntry);
function packageJsonOf(entry) {
  let dir = path.dirname(entry);
  while (!fs.existsSync(path.join(dir, 'package.json'))) {
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error('package.json not found for ' + entry);
    dir = parent;
  }
  return JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
}
const jsyamlPkg = packageJsonOf(jsyamlEntry);
const swaggerPkg = JSON.parse(fs.readFileSync(path.join(SWAGGER_ROOT, 'package.json'), 'utf8'));

require(path.join(APP_ROOT, 'node_modules', 'reflect-metadata'));
const common = require(path.join(APP_ROOT, 'node_modules', '@nestjs', 'common'));
const core = require(path.join(APP_ROOT, 'node_modules', '@nestjs', 'core'));
const swagger = require(path.join(APP_ROOT, 'node_modules', '@nestjs', 'swagger'));

function normalizePath(p) {
  return p.split(APP_ROOT).join('<APP_ROOT>');
}

function sha256(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function canonical(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(canonical);
  const out = {};
  for (const key of Object.keys(value).sort()) {
    if (value[key] !== undefined) out[key] = canonical(value[key]);
  }
  return out;
}

function canonicalString(value) {
  return JSON.stringify(canonical(value));
}

function canonicalHash(value) {
  return sha256(canonicalString(value));
}

function defineProperty(Dto, key, type, opts, optional) {
  Reflect.defineMetadata('design:type', type, Dto.prototype, key);
  const decorator = optional ? swagger.ApiPropertyOptional : swagger.ApiProperty;
  decorator(opts || {})(Dto.prototype, key);
}

// --- DTOs mirroring the repository's Swagger-decorated DTOs ---
class DocumentRefDto {}
defineProperty(DocumentRefDto, 'document_id', String, { example: '6f1c2a3b-4d5e-4f60-9a7b-8c9d0e1f2a3b' });
defineProperty(DocumentRefDto, 'file_name', String, { example: 'consent.pdf' });
defineProperty(DocumentRefDto, 'mime_type', String, { example: 'application/pdf' }, true);

class GrantConsentDto {}
defineProperty(GrantConsentDto, 'consent_type', String, {
  enum: ['health', 'marketing', 'data_processing'],
  example: 'health',
});
defineProperty(GrantConsentDto, 'is_given', Boolean, { example: true });
defineProperty(GrantConsentDto, 'given_at', String, { example: '2026-12-16T00:00:00.000Z' });
defineProperty(GrantConsentDto, 'expires_at', String, { example: '2027-12-16T00:00:00.000Z' }, true);
defineProperty(GrantConsentDto, 'document_id', String, { format: 'uuid' }, true);
defineProperty(GrantConsentDto, 'version', Number, { example: 1 }, true);

class RevokeConsentDto {}
defineProperty(RevokeConsentDto, 'consent_type', String, {
  enum: ['health', 'marketing', 'data_processing'],
  example: 'health',
});
defineProperty(RevokeConsentDto, 'revoked_at', String, { example: '2026-12-16T00:00:00.000Z' });
defineProperty(RevokeConsentDto, 'revocation_reason', String, { example: 'member request' }, true);

class UploadDocumentDto {}
defineProperty(UploadDocumentDto, 'document_type', String, {
  enum: ['id_proof', 'consent_form', 'medical_record'],
  example: 'consent_form',
});
defineProperty(UploadDocumentDto, 'file_name', String, { example: 'consent.pdf' });
defineProperty(UploadDocumentDto, 'mime_type', String, { example: 'application/pdf' }, true);
defineProperty(UploadDocumentDto, 'file_size_bytes', Number, { minimum: 0, example: 1024 }, true);

class ConsentResponseDto {}
defineProperty(ConsentResponseDto, 'id', String, { format: 'uuid' });
defineProperty(ConsentResponseDto, 'consent_type', String, { enum: ['health', 'marketing', 'data_processing'] });
defineProperty(ConsentResponseDto, 'is_given', Boolean);
defineProperty(ConsentResponseDto, 'document', Object, { type: () => DocumentRefDto }, true);

// --- Controllers with manual decorator application (plain JS) ---
class ConsentController {
  list() {}

  grant() {}

  revoke() {}
}
common.Controller('members/:memberId/consents')(ConsentController);
swagger.ApiTags('members')(ConsentController);

{
  const proto = ConsentController.prototype;
  let desc = Object.getOwnPropertyDescriptor(proto, 'list');
  common.Get()(proto, 'list', desc);
  common.Param('memberId')(proto, 'list', 0);
  Reflect.defineMetadata('design:paramtypes', [String], proto, 'list');
  Reflect.defineMetadata('design:returntype', Array, proto, 'list');
  swagger.ApiOperation({ summary: 'List member consents' })(proto, 'list', desc);
  swagger.ApiParam({ name: 'memberId', description: 'Member identifier' })(proto, 'list', desc);
  swagger.ApiQuery({ name: 'limit', required: false, type: Number })(proto, 'list', desc);
  swagger.ApiBearerAuth('bearer')(proto, 'list', desc);
  swagger.ApiResponse({ status: 200, description: 'Consent list', type: [ConsentResponseDto] })(proto, 'list', desc);
}
{
  const proto = ConsentController.prototype;
  let desc = Object.getOwnPropertyDescriptor(proto, 'grant');
  common.Post()(proto, 'grant', desc);
  common.Param('memberId')(proto, 'grant', 0);
  common.Body()(proto, 'grant', 1);
  Reflect.defineMetadata('design:paramtypes', [String, GrantConsentDto], proto, 'grant');
  Reflect.defineMetadata('design:returntype', ConsentResponseDto, proto, 'grant');
  swagger.ApiOperation({ summary: 'Grant member consent' })(proto, 'grant', desc);
  swagger.ApiParam({ name: 'memberId' })(proto, 'grant', desc);
  swagger.ApiSecurity('bearer')(proto, 'grant', desc);
  swagger.ApiResponse({ status: 201, description: 'Consent granted', type: ConsentResponseDto })(proto, 'grant', desc);
  swagger.ApiResponse({ status: 400, description: 'Invalid consent payload' })(proto, 'grant', desc);
}
{
  const proto = ConsentController.prototype;
  let desc = Object.getOwnPropertyDescriptor(proto, 'revoke');
  common.Delete(':consentId')(proto, 'revoke', desc);
  common.Param('memberId')(proto, 'revoke', 0);
  common.Param('consentId')(proto, 'revoke', 1);
  common.Body()(proto, 'revoke', 2);
  Reflect.defineMetadata('design:paramtypes', [String, String, RevokeConsentDto], proto, 'revoke');
  swagger.ApiOperation({ summary: 'Revoke member consent' })(proto, 'revoke', desc);
  swagger.ApiParam({ name: 'memberId' })(proto, 'revoke', desc);
  swagger.ApiParam({ name: 'consentId' })(proto, 'revoke', desc);
  swagger.ApiBearerAuth('bearer')(proto, 'revoke', desc);
  swagger.ApiResponse({ status: 200, description: 'Consent revoked', type: ConsentResponseDto })(proto, 'revoke', desc);
}

class DocumentController {
  upload() {}
}
common.Controller('members/:memberId/documents')(DocumentController);
swagger.ApiTags('members')(DocumentController);
{
  const proto = DocumentController.prototype;
  let desc = Object.getOwnPropertyDescriptor(proto, 'upload');
  common.Post()(proto, 'upload', desc);
  common.Param('memberId')(proto, 'upload', 0);
  common.Body()(proto, 'upload', 1);
  Reflect.defineMetadata('design:paramtypes', [String, UploadDocumentDto], proto, 'upload');
  Reflect.defineMetadata('design:returntype', DocumentRefDto, proto, 'upload');
  swagger.ApiOperation({ summary: 'Upload member document metadata' })(proto, 'upload', desc);
  swagger.ApiParam({ name: 'memberId' })(proto, 'upload', desc);
  swagger.ApiResponse({ status: 201, description: 'Document recorded', type: DocumentRefDto })(proto, 'upload', desc);
  swagger.ApiBearerAuth('bearer')(proto, 'upload', desc);
}

class ProbeModule {}
common.Module({ controllers: [ConsentController, DocumentController] })(ProbeModule);

function collectRefs(value, out) {
  if (value === null || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const item of value) collectRefs(item, out);
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    if (key === '$ref' && typeof child === 'string') out.push(child);
    else collectRefs(child, out);
  }
}

function resolvePointer(doc, ref) {
  if (!ref.startsWith('#/')) return { found: false };
  const parts = ref
    .slice(2)
    .split('/')
    .map((p) => decodeURIComponent(p).replace(/~1/g, '/').replace(/~0/g, '~'));
  let cur = doc;
  for (const part of parts) {
    if (cur === null || typeof cur !== 'object' || !Object.prototype.hasOwnProperty.call(cur, part)) {
      return { found: false };
    }
    cur = cur[part];
  }
  return { found: true, value: cur };
}

function inventory(doc) {
  const entries = [];
  for (const [p, item] of Object.entries(doc.paths || {})) {
    for (const method of Object.keys(item).sort()) {
      if (['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'].includes(method)) {
        const op = item[method];
        entries.push({
          method: method.toUpperCase(),
          path: p,
          operationId: (op && op.operationId) || null,
          tags: (op && op.tags) || [],
          responseCodes: Object.keys((op && op.responses) || {}).sort(),
        });
      }
    }
  }
  entries.sort((a, b) => `${a.method} ${a.path}`.localeCompare(`${b.method} ${b.path}`));
  return entries;
}

async function main() {
  const app = await core.NestFactory.create(ProbeModule, { logger: false });
  let result;
  try {
    const config = new swagger.DocumentBuilder()
      .setTitle('Gym Management API Probe')
      .setDescription('SEC-06 Swagger/OpenAPI JSON/YAML semantic equivalence probe')
      .setVersion('1.0.0')
      .addServer('http://127.0.0.1:3000')
      .addTag('members', 'Member consent and document endpoints')
      .addBearerAuth(
        { type: 'http', scheme: 'bearer', bearerFormat: 'JWT', description: 'JWT access token' },
        'bearer',
      )
      .addSecurityRequirements('bearer')
      .build();
    const document = swagger.SwaggerModule.createDocument(app, config);
    const normalizedDocument = JSON.parse(JSON.stringify(document));

    swagger.SwaggerModule.setup('api-docs', app, document, {
      jsonDocumentUrl: 'api-docs-json',
      yamlDocumentUrl: 'api-docs-yaml',
    });
    await app.listen(0, '127.0.0.1');
    const address = app.getHttpServer().address();
    const base = `http://127.0.0.1:${address.port}`;
    const jsonRes = await fetch(`${base}/api-docs-json`);
    const jsonText = await jsonRes.text();
    const jsonContentType = jsonRes.headers.get('content-type') || '';
    const yamlRes = await fetch(`${base}/api-docs-yaml`);
    const yamlText = await yamlRes.text();
    const yamlContentType = yamlRes.headers.get('content-type') || '';

    const httpJson = JSON.parse(jsonText);
    const parsedYaml = jsyaml.load(yamlText);
    const directYaml = jsyaml.dump(document, { skipInvalid: true, noRefs: true });

    const refs = [];
    collectRefs(normalizedDocument, refs);
    const unresolvedRefs = [];
    for (const ref of [...new Set(refs)].sort()) {
      const resolved = resolvePointer(normalizedDocument, ref);
      if (!resolved.found) unresolvedRefs.push(ref);
    }

    const endpoints = inventory(normalizedDocument);
    const expectedEndpoints = [
      'DELETE /members/{memberId}/consents/{consentId}',
      'GET /members/{memberId}/consents',
      'POST /members/{memberId}/consents',
      'POST /members/{memberId}/documents',
    ];
    const actualEndpointKeys = endpoints.map((e) => `${e.method} ${e.path}`);
    assert.deepStrictEqual(actualEndpointKeys, expectedEndpoints, 'endpoint inventory mismatch');
    assert.ok(normalizedDocument.components, 'components missing');
    assert.ok(normalizedDocument.components.securitySchemes, 'securitySchemes missing');
    assert.ok(normalizedDocument.components.securitySchemes.bearer, 'bearer security scheme missing');
    assert.ok(Array.isArray(normalizedDocument.security), 'document security missing');
    assert.ok(
      normalizedDocument.security.some((s) => Array.isArray(s.bearer)),
      'document bearer security requirement missing',
    );
    assert.ok(
      normalizedDocument.paths['/members/{memberId}/consents'].post.security,
      'operation-level security missing',
    );

    const schemaNames = Object.keys(normalizedDocument.components.schemas || {}).sort();
    for (const requiredSchema of [
      'ConsentResponseDto',
      'DocumentRefDto',
      'GrantConsentDto',
      'RevokeConsentDto',
      'UploadDocumentDto',
    ]) {
      assert.ok(schemaNames.includes(requiredSchema), 'missing schema ' + requiredSchema);
    }
    const operationSecurity = {};
    for (const [p, item] of Object.entries(normalizedDocument.paths || {})) {
      for (const method of Object.keys(item).sort()) {
        if (item[method] && item[method].security) operationSecurity[`${method.toUpperCase()} ${p}`] = item[method].security;
      }
    }

    let jsonEqualsDocument = false;
    let yamlEqualsJson = false;
    try {
      assert.deepStrictEqual(httpJson, normalizedDocument);
      jsonEqualsDocument = true;
    } catch (err) {
      jsonEqualsDocument = false;
    }
    try {
      assert.deepStrictEqual(parsedYaml, normalizedDocument);
      yamlEqualsJson = true;
    } catch (err) {
      yamlEqualsJson = false;
    }

    result = {
      node_version: process.version,
      swagger_version: swaggerPkg.version,
      swagger_js_yaml_dependency: swaggerPkg.dependencies && swaggerPkg.dependencies['js-yaml'],
      js_yaml_version: jsyamlPkg.version,
      js_yaml_path: normalizePath(path.dirname(jsyamlEntry)),
      document_canonical_sha256: canonicalHash(normalizedDocument),
      schemas_count: schemaNames.length,
      schemas_names: schemaNames,
      schemas_sha256: canonicalHash(normalizedDocument.components.schemas),
      ref_count: refs.length,
      unique_ref_count: [...new Set(refs)].length,
      refs: [...new Set(refs)].sort(),
      unresolved_refs: unresolvedRefs,
      refs_resolve: unresolvedRefs.length === 0,
      endpoint_count: endpoints.length,
      endpoints,
      endpoint_inventory_sha256: canonicalHash(endpoints),
      document_security: normalizedDocument.security,
      security_schemes: normalizedDocument.components.securitySchemes,
      security_schemes_sha256: canonicalHash(normalizedDocument.components.securitySchemes),
      operation_security: operationSecurity,
      security_declarations_sha256: canonicalHash({
        document: normalizedDocument.security,
        operation: operationSecurity,
        schemes: normalizedDocument.components.securitySchemes,
      }),
      http_json_status: jsonRes.status,
      http_json_content_type: jsonContentType,
      http_yaml_status: yamlRes.status,
      http_yaml_content_type: yamlContentType,
      yaml_length: yamlText.length,
      yaml_sha256: sha256(yamlText),
      http_yaml_sha256: sha256(yamlText),
      direct_dump_equals_http_yaml: directYaml === yamlText,
      json_parse_equals_document: jsonEqualsDocument,
      yaml_parse_equals_document: yamlEqualsJson,
      yaml_parse_equals_http_json: canonicalString(parsedYaml) === canonicalString(httpJson),
    };
  } finally {
    await app.close();
  }

  assert.equal(result.http_json_status, 200, 'JSON route status');
  assert.equal(result.http_yaml_status, 200, 'YAML route status');
  assert.ok(result.http_json_content_type.includes('application/json'), 'JSON content type');
  assert.ok(result.http_yaml_content_type.includes('text/yaml'), 'YAML content type');
  assert.equal(result.json_parse_equals_document, true, 'JSON response differs from document');
  assert.equal(result.yaml_parse_equals_document, true, 'YAML response differs semantically from document');
  assert.equal(result.yaml_parse_equals_http_json, true, 'YAML response differs semantically from JSON response');
  assert.equal(result.refs_resolve, true, 'unresolved OpenAPI references');
  assert.equal(result.direct_dump_equals_http_yaml, true, 'direct dump differs from YAML route');
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
}

main().catch((err) => {
  process.stderr.write((err && err.stack) || String(err));
  process.exit(1);
});
