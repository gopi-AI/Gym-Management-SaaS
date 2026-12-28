'use strict';

/**
 * SEC-04 bounded synthetic upload-security probe.
 *
 * Assumes the compiled application is already running on BASE_URL against a
 * disposable pre-migrated PostgreSQL/Redis environment. It seeds one synthetic
 * tenant/member pair through the real public API + bootstrap:dev, then exercises
 * multipart valid, malformed, truncated, aborted, oversized, excessive-part,
 * unexpected-field, unauthorized and cross-tenant upload requests, tracking DB
 * rows and storage objects before/after each rejected request.
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const baseUrl = process.env.BASE_URL;
const storageRoot = process.env.STORAGE_ROOT;
const appRoot = process.env.APP_ROOT;
const port = Number(new URL(baseUrl).port);
const { Client } = require(path.join(appRoot, 'node_modules', 'pg'));
const BOUNDARY = '----Sec04UploadBoundary7d1f';
const PASSWORD = 'Sec04-Upload-Password-1!';

const results = [];
let failures = 0;
function record(name, ok, evidence) {
  results.push({ name, ok: Boolean(ok), evidence: String(evidence) });
  if (!ok) failures += 1;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function api(pathname, { method = 'GET', token, org, body, headers = {} } = {}) {
  const h = { ...headers };
  if (body !== undefined) h['Content-Type'] = 'application/json';
  if (token) h.Authorization = `Bearer ${token}`;
  if (org) h['X-Organization-Id'] = org;
  const response = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers: h,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const text = await response.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = undefined;
  }
  return { status: response.status, body: parsed, text };
}

function multipart({ fields = [], files = [], close = true, boundary = BOUNDARY } = {}) {
  const chunks = [];
  for (const [name, value] of fields) {
    chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`));
  }
  for (const file of files) {
    chunks.push(Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="${file.name}"; filename="${file.filename}"\r\n` +
      `Content-Type: ${file.contentType || 'application/octet-stream'}\r\n\r\n`,
    ));
    chunks.push(Buffer.isBuffer(file.data) ? file.data : Buffer.from(file.data));
    chunks.push(Buffer.from('\r\n'));
  }
  if (close) chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return Buffer.concat(chunks);
}

function rawPost({ pathname, token, org, contentType, body, declaredLength, abortAfterWriteMs, abortPrefix }) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const headers = { 'Content-Type': contentType };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (org) headers['X-Organization-Id'] = org;
    if (declaredLength !== undefined) headers['Content-Length'] = String(declaredLength);
    else if (body) headers['Content-Length'] = String(body.length);
    const req = http.request({ host: '127.0.0.1', port, path: pathname, method: 'POST', headers }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let parsed;
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = undefined;
        }
        finish({ status: res.statusCode, body: parsed, text, aborted: false, error: null });
      });
    });
    req.on('error', (error) => finish({ status: null, body: null, text: '', aborted: true, error: error.code || error.message }));
    if (abortAfterWriteMs !== undefined) {
      req.on('close', () => finish({ status: null, body: null, text: '', aborted: true, error: 'CLOSED' }));
      req.write(abortPrefix);
      setTimeout(() => req.destroy(new Error('probe_abort')), abortAfterWriteMs);
    } else {
      req.end(body);
    }
  });
}

function upload(pathname, token, org, options) {
  const boundary = options.boundary || BOUNDARY;
  const body = options.body || multipart({ ...options, boundary });
  const contentType = boundary ? `multipart/form-data; boundary=${boundary}` : (options.contentType || 'multipart/form-data');
  return rawPost({
    pathname, token, org, contentType, body,
    declaredLength: options.declaredLength,
    abortAfterWriteMs: options.abortAfterWriteMs,
    abortPrefix: options.abortPrefix,
  });
}

function walkFiles(root) {
  if (!fs.existsSync(root)) return [];
  const out = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) {
        const rel = path.relative(root, full);
        const hash = crypto.createHash('sha256').update(fs.readFileSync(full)).digest('hex');
        out.push(`${rel}:${hash}`);
      }
    }
  };
  walk(root);
  return out.sort();
}

async function main() {
  const db = new Client({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_DATABASE,
  });
  await db.connect();

  const stateSnapshot = async () => {
    const rows = await db.query('SELECT count(*)::int AS n FROM "MEMBERS_MEMBER_DOCUMENTS"');
    return JSON.stringify({ rows: rows.rows[0].n, files: walkFiles(storageRoot) });
  };
  const seedFailure = (message) => {
    record('seed_fixtures', false, message);
    return false;
  };

  let tokenA, orgA, branchA, memberA, actorA, tokenB, orgB, memberB;
  try {
    const registerA = await api('/v1/auth/register', {
      method: 'POST',
      body: { email: 'test2@example.com', password: PASSWORD, first_name: 'Sec', last_name: 'Probe' },
    });
    if (registerA.status !== 201) throw new Error(`register A status=${registerA.status} ${registerA.text.slice(0, 200)}`);

    const bootstrap = spawnSync(
      path.join(appRoot, 'node_modules', '.bin', 'ts-node'),
      ['--transpile-only', 'src/scripts/bootstrap-dev.ts'],
      { cwd: appRoot, env: process.env, encoding: 'utf8', timeout: 120000 },
    );
    if (bootstrap.status !== 0) {
      throw new Error(`bootstrap:dev exit=${bootstrap.status} stderr=${(bootstrap.stderr || '').slice(-400)}`);
    }

    const loginA = await api('/v1/auth/login', { method: 'POST', body: { email: 'test2@example.com', password: PASSWORD } });
    tokenA = loginA.body && loginA.body.accessToken;
    if (loginA.status !== 200 || !tokenA) throw new Error(`login A status=${loginA.status}`);

    const orgsA = await api('/v1/organizations', { token: tokenA });
    const devOrg = Array.isArray(orgsA.body) ? orgsA.body.find((org) => org.name === 'Development Gym') : undefined;
    orgA = devOrg && devOrg.id;
    if (!orgA) throw new Error(`Development Gym missing status=${orgsA.status}`);

    const actorRows = await db.query('SELECT id FROM "IDENTITY_USERS" WHERE email = $1', ['test2@example.com']);
    actorA = actorRows.rows[0] && actorRows.rows[0].id;

    const branchResponse = await api('/v1/branches', {
      method: 'POST', token: tokenA, org: orgA,
      body: { organization_id: orgA, name: 'Sec04 Upload Branch', address: '1 Upload Way', phone: '+1-555-0400' },
    });
    branchA = branchResponse.body && branchResponse.body.id;
    if (branchResponse.status !== 201 || !branchA) throw new Error(`branch A status=${branchResponse.status}`);

    const memberResponse = await api('/v1/members', {
      method: 'POST', token: tokenA, org: orgA,
      body: { first_name: 'Upload', last_name: 'Member', branch_id: branchA },
    });
    memberA = memberResponse.body && memberResponse.body.id;
    if (memberResponse.status !== 201 || !memberA) throw new Error(`member A status=${memberResponse.status}`);

    const orgBResponse = await api('/v1/organizations', {
      method: 'POST', token: tokenA,
      body: { name: 'Sec04 Tenant B', timezone: 'UTC', locale: 'en-US', currency: 'USD' },
    });
    orgB = orgBResponse.body && orgBResponse.body.id;
    if (orgBResponse.status !== 201 || !orgB) throw new Error(`org B status=${orgBResponse.status}`);

    const registerB = await api('/v1/auth/register', {
      method: 'POST',
      body: { email: 'sec04-user-b@example.com', password: PASSWORD, first_name: 'Sec', last_name: 'TenantB' },
    });
    if (registerB.status !== 201) throw new Error(`register B status=${registerB.status}`);

    const userB = await db.query('SELECT id FROM "IDENTITY_USERS" WHERE email = $1', ['sec04-user-b@example.com']);
    const roleOwner = await db.query('SELECT id FROM "IDENTITY_ROLES" WHERE name = $1 ORDER BY created_at ASC LIMIT 1', ['owner']);
    if (userB.rowCount !== 1 || roleOwner.rowCount !== 1) throw new Error('owner-role fixture lookup failed');
    const userBId = userB.rows[0].id;
    const ownerRoleId = roleOwner.rows[0].id;
    await db.query(
      'INSERT INTO "IDENTITY_USER_ROLES" (user_id, role_id) SELECT $1,$2 WHERE NOT EXISTS (SELECT 1 FROM "IDENTITY_USER_ROLES" WHERE user_id=$1 AND role_id=$2)',
      [userBId, ownerRoleId],
    );
    await db.query(
      `INSERT INTO "IDENTITY_USER_ORGANIZATIONS" (user_id, organization_id, role_id, is_active)
       VALUES ($1,$2,$3,true) ON CONFLICT (user_id, organization_id) DO UPDATE SET role_id=EXCLUDED.role_id, is_active=true`,
      [userBId, orgB, ownerRoleId],
    );

    const loginB = await api('/v1/auth/login', { method: 'POST', body: { email: 'sec04-user-b@example.com', password: PASSWORD } });
    tokenB = loginB.body && loginB.body.accessToken;
    if (loginB.status !== 200 || !tokenB) throw new Error(`login B status=${loginB.status}`);

    const branchBResponse = await api('/v1/branches', {
      method: 'POST', token: tokenB, org: orgB,
      body: { organization_id: orgB, name: 'Sec04 Upload Branch B', address: '2 Upload Way', phone: '+1-555-0401' },
    });
    if (branchBResponse.status !== 201 || !branchBResponse.body?.id) throw new Error(`branch B status=${branchBResponse.status}`);
    const memberBResponse = await api('/v1/members', {
      method: 'POST', token: tokenB, org: orgB,
      body: { first_name: 'Upload', last_name: 'MemberB', branch_id: branchBResponse.body.id },
    });
    memberB = memberBResponse.body && memberBResponse.body.id;
    if (memberBResponse.status !== 201 || !memberB) throw new Error(`member B status=${memberBResponse.status}`);

    record('seed_fixtures', Boolean(tokenA && orgA && memberA && actorA && tokenB && orgB && memberB),
      `orgA=${orgA} memberA=${memberA} orgB=${orgB} memberB=${memberB}`);
  } catch (error) {
    seedFailure(error.message);
  }

  if (!tokenA || !orgA || !memberA || !tokenB || !orgB || !memberB) {
    await db.end();
    process.stdout.write(JSON.stringify({ tests: results, passed: results.filter((r) => r.ok).length, failed: failures }, null, 2) + '\n');
    process.exit(1);
  }

  const uploadPath = `/v1/members/${memberA}/documents`;
  const uploadPathB = `/v1/members/${memberB}/documents`;
  const validFields = [['document_type', 'consent_form'], ['file_name', 'fixture.txt']];

  // 1. Valid upload: response, DB row, storage object and list contract.
  const validContent = Buffer.from('Sec04 synthetic member document fixture');
  const beforeValidDocs = (await db.query('SELECT count(*)::int AS n FROM "MEMBERS_MEMBER_DOCUMENTS"')).rows[0].n;
  const valid = await upload(uploadPath, tokenA, orgA, {
    fields: validFields,
    files: [{ name: 'file', filename: 'fixture.txt', contentType: 'text/plain', data: validContent }],
  });
  const validRow = valid.body?.id
    ? await db.query('SELECT organization_id, member_id, file_name, mime_type, file_size_bytes, uploaded_by, is_active, s3_key FROM "MEMBERS_MEMBER_DOCUMENTS" WHERE id = $1', [valid.body.id])
    : { rows: [] };
  const validFile = valid.body?.s3_key ? path.join(storageRoot, valid.body.s3_key) : null;
  const afterValidDocs = (await db.query('SELECT count(*)::int AS n FROM "MEMBERS_MEMBER_DOCUMENTS"')).rows[0].n;
  const listAfterValid = await api(uploadPath, { token: tokenA, org: orgA });
  record('valid_upload',
    valid.status === 201 && valid.body?.id &&
      valid.body.organization_id === orgA && valid.body.member_id === memberA &&
      valid.body.file_name === 'fixture.txt' && valid.body.mime_type === 'text/plain' &&
      valid.body.file_size_bytes === validContent.length &&
      validFile && fs.existsSync(validFile) && fs.readFileSync(validFile).equals(validContent) &&
      validRow.rows.length === 1 && validRow.rows[0].organization_id === orgA &&
      validRow.rows[0].member_id === memberA && validRow.rows[0].uploaded_by === actorA &&
      validRow.rows[0].is_active === true && afterValidDocs === beforeValidDocs + 1 &&
      listAfterValid.status === 200 && Array.isArray(listAfterValid.body) &&
      listAfterValid.body.some((doc) => doc.id === valid.body.id),
    `status=${valid.status} file_exists=${Boolean(validFile && fs.existsSync(validFile))} rows=${beforeValidDocs}->${afterValidDocs}`);
  const validUploadId = valid.body?.id;

  // 2. Malformed multipart content type (missing boundary).
  {
    const before = await stateSnapshot();
    const res = await upload(uploadPath, tokenA, orgA, {
      boundary: null,
      contentType: 'multipart/form-data',
      body: Buffer.from('malformed multipart body without boundary'),
    });
    await sleep(100);
    const after = await stateSnapshot();
    record('malformed_missing_boundary', res.status === 400 && before === after,
      `status=${res.status} unchanged=${before === after}`);
  }

  // 3. Truncated multipart body with a clean stream end (missing closing boundary).
  {
    const before = await stateSnapshot();
    const body = multipart({
      fields: validFields,
      files: [{ name: 'file', filename: 'truncated.txt', contentType: 'text/plain', data: Buffer.from('x'.repeat(4096)) }],
      close: false,
    });
    const res = await upload(uploadPath, tokenA, orgA, { body });
    await sleep(100);
    const after = await stateSnapshot();
    record('truncated_multipart', res.status === 400 && before === after,
      `status=${res.status} message=${(res.body && res.body.message) || res.text.slice(0, 120)} unchanged=${before === after}`);
  }

  // 4. Client abort mid-upload; server must stay alive and leave no row/object.
  {
    const before = await stateSnapshot();
    const full = multipart({
      fields: validFields,
      files: [{ name: 'file', filename: 'aborted.bin', contentType: 'application/octet-stream', data: Buffer.alloc(256 * 1024, 0x41) }],
    });
    const prefix = full.subarray(0, 4096);
    const res = await upload(uploadPath, tokenA, orgA, {
      body: null,
      declaredLength: full.length,
      abortAfterWriteMs: 25,
      abortPrefix: prefix,
    }).catch((error) => ({ status: null, error: error.message, body: null }));
    await sleep(350);
    const health = await api('/v1/health');
    const after = await stateSnapshot();
    record('aborted_upload',
      res.aborted === true && health.status === 200 && health.body?.status === 'ok' && before === after,
      `client_error=${res.error || 'none'} health=${health.status} unchanged=${before === after}`);
  }

  // 5. Oversized field value (> busboy default 1 MiB fieldSize) rejected without persistence.
  {
    const before = await stateSnapshot();
    const res = await upload(uploadPath, tokenA, orgA, {
      fields: [...validFields, ['padding', 'P'.repeat(1024 * 1024 + 16)]],
      files: [{ name: 'file', filename: 'field-limit.txt', contentType: 'text/plain', data: Buffer.from('small') }],
    });
    await sleep(100);
    const after = await stateSnapshot();
    record('oversized_field_value', res.status === 400 && before === after,
      `status=${res.status} message=${(res.body && res.body.message) || res.text.slice(0, 120)} unchanged=${before === after}`);
  }

  // 6. Bounded large file (no fileSize limit is configured in the existing upload contract).
  {
    const beforeDocs = (await db.query('SELECT count(*)::int AS n FROM "MEMBERS_MEMBER_DOCUMENTS"')).rows[0].n;
    const large = Buffer.alloc(2 * 1024 * 1024, 0x62);
    const res = await upload(uploadPath, tokenA, orgA, {
      fields: [['document_type', 'consent_form'], ['file_name', 'large.bin']],
      files: [{ name: 'file', filename: 'large.bin', contentType: 'application/octet-stream', data: large }],
    });
    const afterDocs = (await db.query('SELECT count(*)::int AS n FROM "MEMBERS_MEMBER_DOCUMENTS"')).rows[0].n;
    const largeFile = res.body?.s3_key ? path.join(storageRoot, res.body.s3_key) : null;
    const ok = res.status === 201 && res.body?.file_size_bytes === large.length &&
      largeFile && fs.existsSync(largeFile) && fs.statSync(largeFile).size === large.length &&
      afterDocs === beforeDocs + 1;
    record('oversized_file_bounded_2mib', ok,
      `status=${res.status} size=${res.body?.file_size_bytes} rows=${beforeDocs}->${afterDocs}`);
  }

  // 7. Excessive unexpected text fields + spoofed body fields (bounded 300 parts).
  {
    const beforeDocs = (await db.query('SELECT count(*)::int AS n FROM "MEMBERS_MEMBER_DOCUMENTS"')).rows[0].n;
    const fields = [
      ['document_type', 'consent_form'],
      ['file_name', 'spoof-name.txt'],
      ['organization_id', orgB],
      ['mime_type', 'application/x-spoofed'],
      ['is_active', 'false'],
      ...Array.from({ length: 300 }, (_, i) => [`extra_${i}`, `value-${i}`]),
    ];
    const content = Buffer.from('spoof-resistant fixture');
    const res = await upload(uploadPath, tokenA, orgA, {
      fields,
      files: [{ name: 'file', filename: 'safe.txt', contentType: 'text/plain', data: content }],
    });
    const afterDocs = (await db.query('SELECT count(*)::int AS n FROM "MEMBERS_MEMBER_DOCUMENTS"')).rows[0].n;
    const safeFile = res.body?.s3_key ? path.join(storageRoot, res.body.s3_key) : null;
    const ok = res.status === 201 && res.body?.organization_id === orgA &&
      res.body?.member_id === memberA && res.body?.file_name === 'safe.txt' &&
      res.body?.mime_type === 'text/plain' && res.body?.file_size_bytes === content.length &&
      res.body?.is_active === true && safeFile && fs.existsSync(safeFile) &&
      fs.readFileSync(safeFile).equals(content) && afterDocs === beforeDocs + 1;
    record('excessive_parts_and_unexpected_fields', ok,
      `status=${res.status} org=${res.body?.organization_id} file_name=${res.body?.file_name} size=${res.body?.file_size_bytes} rows=${beforeDocs}->${afterDocs}`);
  }

  // 8. Unexpected file field and a second file part (file count contract = 1).
  {
    const before = await stateSnapshot();
    const unexpectedField = await upload(uploadPath, tokenA, orgA, {
      fields: validFields,
      files: [{ name: 'other', filename: 'other.txt', contentType: 'text/plain', data: Buffer.from('other') }],
    });
    const secondPart = await upload(uploadPath, tokenA, orgA, {
      fields: validFields,
      files: [
        { name: 'file', filename: 'first.txt', contentType: 'text/plain', data: Buffer.from('first') },
        { name: 'file', filename: 'second.txt', contentType: 'text/plain', data: Buffer.from('second') },
      ],
    });
    await sleep(100);
    const after = await stateSnapshot();
    record('unexpected_and_duplicate_file_parts',
      unexpectedField.status === 400 && secondPart.status === 400 && before === after,
      `unexpected_status=${unexpectedField.status} duplicate_status=${secondPart.status} unchanged=${before === after}`);
  }

  // 9. Unauthorized and cross-tenant uploads leave no row/object effects.
  {
    const before = await stateSnapshot();
    const unauth = await upload(uploadPath, null, null, {
      fields: validFields,
      files: [{ name: 'file', filename: 'unauth.txt', contentType: 'text/plain', data: Buffer.from('unauth') }],
    });
    const foreignMember = await upload(uploadPath, tokenB, orgB, {
      fields: validFields,
      files: [{ name: 'file', filename: 'foreign.txt', contentType: 'text/plain', data: Buffer.from('foreign') }],
    });
    const foreignMemberFromA = await upload(uploadPathB, tokenA, orgA, {
      fields: validFields,
      files: [{ name: 'file', filename: 'foreign-b.txt', contentType: 'text/plain', data: Buffer.from('foreign-b') }],
    });
    const mismatchedHeader = await upload(uploadPath, tokenA, orgB, {
      fields: validFields,
      files: [{ name: 'file', filename: 'mismatch.txt', contentType: 'text/plain', data: Buffer.from('mismatch') }],
    });
    await sleep(100);
    const after = await stateSnapshot();
    const ok = unauth.status === 401 && foreignMember.status === 404 &&
      foreignMemberFromA.status === 404 && mismatchedHeader.status === 403 &&
      before === after;
    record('unauthorized_and_cross_tenant', ok,
      `unauth=${unauth.status} foreignB=${foreignMember.status} foreignA=${foreignMemberFromA.status} mismatch=${mismatchedHeader.status} unchanged=${before === after}`);
  }

  // 10. Resource cleanup / service recovery after rejected and aborted requests.
  {
    const health = await api('/v1/health');
    const recoveryContent = Buffer.from('Sec04 recovery upload after rejects');
    const recovery = await upload(uploadPath, tokenA, orgA, {
      fields: validFields,
      files: [{ name: 'file', filename: 'recovery.txt', contentType: 'text/plain', data: recoveryContent }],
    });
    const recoveryFile = recovery.body?.s3_key ? path.join(storageRoot, recovery.body.s3_key) : null;
    const list = await api(uploadPath, { token: tokenA, org: orgA });
    const ok = health.status === 200 && health.body?.status === 'ok' &&
      recovery.status === 201 && recoveryFile && fs.existsSync(recoveryFile) &&
      fs.readFileSync(recoveryFile).equals(recoveryContent) &&
      list.status === 200 && Array.isArray(list.body) &&
      list.body.some((doc) => doc.id === validUploadId) &&
      list.body.some((doc) => doc.id === recovery.body?.id);
    record('service_recovery_after_rejections', ok,
      `health=${health.status} recovery=${recovery.status} existing_document_present=${Boolean(validUploadId)}`);
  }

  await db.end();
  const output = {
    app_root: appRoot,
    node: process.version,
    tests: results,
    passed: results.filter((r) => r.ok).length,
    failed: failures,
  };
  process.stdout.write(JSON.stringify(output, null, 2) + '\n');
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
