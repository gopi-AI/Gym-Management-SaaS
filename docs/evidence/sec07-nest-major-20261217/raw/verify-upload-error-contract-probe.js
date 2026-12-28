'use strict';

/**
 * SEC-07 compiled-byte upload error-contract probe.
 * Usage: APP_ROOT=<worktree-with-dist-and-node_modules> node verify-upload-error-contract-probe.js
 * Boots the compiled DocumentsController + MulterUploadErrorFilter from APP_ROOT
 * against an in-process Nest app and records status/body for synthetic uploads.
 * Paths in error bodies are normalized to <APP_ROOT>.
 */
const path = require('path');
const fs = require('fs');

const APP_ROOT = path.resolve(process.env.APP_ROOT || path.resolve(__dirname, '../../../..'));
const req = (p) => require(path.join(APP_ROOT, 'node_modules', p));
req('reflect-metadata');
const common = req('@nestjs/common');
const testing = req('@nestjs/testing');
const { MulterUploadErrorFilter } = require(path.join(APP_ROOT, 'dist/members/controllers/multer-upload-error.filter.js'));
const { DocumentsController } = require(path.join(APP_ROOT, 'dist/members/controllers/documents.controller.js'));
const { DocumentsService } = require(path.join(APP_ROOT, 'dist/members/services/documents.service.js'));

function normalize(value) {
  if (typeof value === 'string') return value.split(APP_ROOT).join('<APP_ROOT>');
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = normalize(value[key]);
    return out;
  }
  return value;
}

const MEMBER_ID = '11111111-1111-4111-8111-111111111111';

async function main() {
  const calls = [];
  const moduleRef = await testing.Test.createTestingModule({
    controllers: [DocumentsController],
    providers: [
      MulterUploadErrorFilter,
      {
        provide: DocumentsService,
        useValue: { upload: async (...args) => { calls.push(args); return { id: 'document-1' }; } },
      },
    ],
  }).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  app.useGlobalPipes(new common.ValidationPipe({ whitelist: true, transform: true }));
  await app.listen(0, '127.0.0.1');
  const base = `http://127.0.0.1:${app.getHttpServer().address().port}`;
  const url = `${base}/v1/members/${MEMBER_ID}/documents`;

  async function send(label, form) {
    const response = await fetch(url, { method: 'POST', body: form });
    const text = await response.text();
    let body;
    try { body = JSON.parse(text); } catch { body = normalize(text); }
    return [label, { status: response.status, body: normalize(body) }];
  }
  const baseForm = () => {
    const f = new FormData();
    f.set('document_type', 'consent_form');
    f.set('file_name', 'fixture.txt');
    f.append('file', new Blob(['upload fixture'], { type: 'text/plain' }), 'fixture.txt');
    return f;
  };

  const results = {};
  results.valid = (await send('valid', baseForm()))[1];
  {
    const f = new FormData();
    f.set('document_type', 'consent_form');
    f.set('file_name', 'fixture.txt');
    f.append('other', new Blob(['other'], { type: 'text/plain' }), 'other.txt');
    results.unexpectedError = (await send('unexpected', f))[1];
  }
  {
    const f = new FormData();
    f.set('document_type', 'consent_form');
    f.set('file_name', 'fixture.txt');
    f.append('file', new Blob(['first'], { type: 'text/plain' }), 'first.txt');
    f.append('file', new Blob(['second'], { type: 'text/plain' }), 'second.txt');
    results.duplicateFileParts = (await send('duplicate', f))[1];
  }
  {
    const f = new FormData();
    f.set('document_type', 'consent_form');
    f.set('file_name', 'fixture.txt');
    f.set('padding', 'P'.repeat(1024 * 1024 + 16));
    f.append('file', new Blob(['upload fixture'], { type: 'text/plain' }), 'fixture.txt');
    results.oversizedFieldValue = (await send('oversized-field', f))[1];
  }
  {
    const f = new FormData();
    f.set('document_type', 'consent_form');
    f.set('file_name', 'fixture.txt');
    for (let i = 0; i < 1001; i += 1) f.set(`extra_${i}`, 'x');
    f.append('file', new Blob(['upload fixture'], { type: 'text/plain' }), 'fixture.txt');
    results.partsOver1000 = (await send('parts-over-1000', f))[1];
  }
  {
    const f = new FormData();
    f.set('file_name', 'fixture.txt');
    f.append('file', new Blob(['upload fixture'], { type: 'text/plain' }), 'fixture.txt');
    results.missingDocumentType = (await send('missing-document-type', f))[1];
  }

  await app.close();
  console.log(JSON.stringify(normalize({
    node_version: process.version,
    upload_calls: calls.length,
    results,
  }), null, 2));
}

main().catch((error) => { console.error(error); process.exit(1); });
