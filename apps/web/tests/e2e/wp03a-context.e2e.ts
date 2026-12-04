import { existsSync } from 'node:fs';
import path from 'node:path';
import { expect, test as base, type Page, type Route } from '@playwright/test';
import { signInViaUI, signOut } from './helpers/auth';

const ORG_A = '10000000-0000-4000-8000-000000000001';
const ORG_B = '10000000-0000-4000-8000-000000000002';
const MEMBER = '20000000-0000-4000-8000-000000000001';
const PASSWORD = 'synthetic-password';
const A = 'alice@example.test';
const B = 'bob@example.test';
const OLD_DATA = 'Info from previous visit';
const MOCK_PREFIX = '/__wp03a_api';
const TABLER = 'https://cdn.jsdelivr.net/npm/@tabler/core@1.5.1/dist/js/tabler.min.js';
const tablerAsset = [
  path.resolve(process.cwd(), 'node_modules/@tabler/core/dist/js/tabler.min.js'),
  path.resolve(process.cwd(), '../../node_modules/@tabler/core/dist/js/tabler.min.js'),
].find(existsSync);

function tokenPair(email: string, revision = 'initial') {
  const claims = Buffer.from(JSON.stringify({ sub: email, email, revision })).toString('base64url');
  return { accessToken: `header.${claims}.signature`, refreshToken: `synthetic-${email}-${revision}` };
}

function rowLabel(email: string, organization: string | null) {
  return `${email === A ? 'Alice' : 'Bob'} ${organization === ORG_A ? 'Gym Alpha' : organization === ORG_B ? 'Gym Beta' : 'No Gym'}`;
}

interface Call {
  page: Page;
  path: string;
  method: string;
  authorization: string | null;
  organization: string | null;
  search: string | null;
  limit: string | null;
  payload: unknown;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

function dataset(label: string) {
  return {
    total: 1, page: 1, limit: 20,
    data: [{ id: MEMBER, first_name: label, last_name: '', local_id: 42, is_active: true }],
  };
}

interface HeldResponse {
  started: Promise<Call>;
  release: (outcome: number | 'transport') => void;
}

interface SyntheticApi {
  calls: Call[];
  holdNext: (match: (call: Call) => boolean) => HeldResponse;
}

const test = base.extend<{ api: SyntheticApi }>({
  api: async ({ context, baseURL }, supplyFixture) => {
    const calls: Call[] = [];
    const unexpected: string[] = [];
    const waiting: Array<{
      match: (call: Call) => boolean;
      entered: ReturnType<typeof deferred<Call>>;
      outcome: ReturnType<typeof deferred<number | 'transport'>>;
    }> = [];

    await context.route('**/*', async (route: Route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (request.url() === TABLER && tablerAsset) return route.fulfill({ path: tablerAsset });
      const appOrigin = new URL(baseURL!).origin;
      const defaultApi = ['http://localhost:3000', 'http://127.0.0.1:3000'].includes(url.origin);
      const sameOriginApi = url.origin === appOrigin && url.pathname.startsWith(MOCK_PREFIX + '/');
      if (!defaultApi && !sameOriginApi) {
        if (url.origin === appOrigin) return route.continue();
        unexpected.push(`external ${url.origin}${url.pathname}`);
        return route.abort('blockedbyclient');
      }
      const cors = {
        'access-control-allow-origin': appOrigin,
        'access-control-allow-methods': 'GET, POST, OPTIONS',
        'access-control-allow-headers': 'Authorization, Content-Type, X-Organization-Id',
      };
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      const respond = (json: unknown, status = 200) => route.fulfill({ status, json, headers: cors });

      const call: Call = {
        page: request.frame().page(),
        path: sameOriginApi ? url.pathname.slice(MOCK_PREFIX.length) : url.pathname,
        method: request.method(),
        authorization: request.headers().authorization ?? null,
        organization: request.headers()['x-organization-id'] ?? null,
        search: url.searchParams.get('search'),
        limit: url.searchParams.get('limit'),
        payload: request.postDataJSON(),
      };
      calls.push(call);
      const index = waiting.findIndex(({ match }) => match(call));
      if (index >= 0) {
        const [held] = waiting.splice(index, 1);
        held.entered.resolve(call);
        const status = await held.outcome.promise;
        if (status === 'transport') return route.abort('failed');
        const json = status === 200 && call.path === '/v1/members'
          ? dataset(OLD_DATA)
          : { message: 'Synthetic delayed response' };
        return respond(json, status);
      }

      const alice = call.authorization === bearer(A) || call.authorization === bearer(A, 'rotated');
      const bob = call.authorization === bearer(B);
      if (call.path === '/v1/auth/login' && call.method === 'POST') {
        const { email, password } = call.payload as { email: string; password: string };
        if ((email === A || email === B) && password === PASSWORD && !call.authorization && !call.organization) {
          return respond(tokenPair(email));
        }
      } else if (call.path === '/v1/auth/refresh' && call.method === 'POST') {
        if ((call.payload as { refreshToken: string }).refreshToken === tokenPair(A).refreshToken) {
          return respond(tokenPair(A, 'rotated'));
        }
      } else if (alice || bob) {
        if (call.path === '/v1/auth/logout' && call.method === 'POST') {
          return respond({ success: true });
        }
        if (call.path === '/v1/organizations') {
          return respond([[ORG_A, 'Gym Alpha'], [ORG_B, 'Gym Beta']].map(([id, name]) => ({
            id, name, timezone: 'UTC', locale: 'en', currency: 'USD',
          })));
        }
        if (call.path === '/v1/branches') return respond([]);
        if (call.path === '/v1/members' && call.method === 'GET') {
          if (call.search === 'rotate' && call.authorization === bearer(A)) {
            return respond({ message: 'Access expired' }, 401);
          }
          return respond(dataset(rowLabel(alice ? A : B, call.organization)));
        }
      }
      unexpected.push(`${call.method} ${call.path}`);
      return respond({ message: 'Unhandled synthetic request' }, 403);
    });

    expect(tablerAsset, 'installed Tabler bundle for an offline browser run').toBeDefined();
    const allHolds: typeof waiting = [];
    try {
      await supplyFixture({
        calls,
        holdNext: (match) => {
          const held = { match, entered: deferred<Call>(), outcome: deferred<number | 'transport'>() };
          waiting.push(held);
          allHolds.push(held);
          return { started: held.entered.promise, release: held.outcome.resolve };
        },
      });
    } finally {
      for (const held of allHolds) held.outcome.resolve('transport');
    }
    expect(unexpected, 'unexpected API calls or external resources').toEqual([]);
    expect(waiting, 'interceptions that never received their expected request').toEqual([]);
  },
});

function bearer(email: string, revision?: string) {
  return `Bearer ${tokenPair(email, revision).accessToken}`;
}

async function chooseOrganization(page: Page, organization: string) {
  if (!page.url().endsWith('/organizations')) await page.goto('/organizations');
  const row = page.getByRole('row', { name: organization === ORG_A ? /Gym Alpha/ : /Gym Beta/ });
  await row.getByRole('button', { name: 'Use', exact: true }).click();
  await expect(row.getByText('Active', { exact: true })).toBeVisible();
  await expect.poll(() => readOrganization(page)).toBe(organization);
}

function readOrganization(page: Page) {
  return page.evaluate(() => localStorage.getItem('gym.organizationId'));
}

async function readSession(page: Page) {
  return page.evaluate(() => ({
    accessToken: localStorage.getItem('gym.accessToken'),
    refreshToken: localStorage.getItem('gym.refreshToken'),
    organization: localStorage.getItem('gym.organizationId'),
  }));
}

async function expectMembers(page: Page, email: string, organization: string | null) {
  const row = page.getByRole('row', { name: new RegExp(rowLabel(email, organization)) });
  await expect(row).toBeVisible();
  await expect(row.getByText('#42', { exact: true })).toBeVisible();
}

function listCalls(api: SyntheticApi, page: Page) {
  return api.calls.filter((call) => call.page === page && call.path === '/v1/members' && call.limit === '20');
}

async function search(page: Page, value: string) {
  await page.getByPlaceholder('Search members by name…').fill(value);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
}

/** Let the browser's fetch continuation and React update run after network delivery. */
async function drainBrowser(page: Page) {
  await page.evaluate(() => new Promise<void>((done) => {
    requestAnimationFrame(() => requestAnimationFrame(() => done()));
  }));
}

async function openMembers(page: Page, email: string, organization: string | null) {
  await page.goto('/members');
  await expectMembers(page, email, organization);
}

test('organization switch reuses a resource identifier without reusing its data and survives reload', async ({ page, context, api }) => {
  await signInViaUI(page, A, PASSWORD);
  await chooseOrganization(page, ORG_A);
  const picker = await context.newPage();
  await openMembers(page, A, ORG_A);
  const documentStart = await page.evaluate(() => performance.timeOrigin);
  await chooseOrganization(picker, ORG_B);

  await expectMembers(page, A, ORG_B);
  await expect(page.getByText(rowLabel(A, ORG_A))).toHaveCount(0);
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentStart);
  expect(listCalls(api, page).map(({ authorization, organization }) => ({ authorization, organization }))).toEqual([
    { authorization: bearer(A), organization: ORG_A },
    { authorization: bearer(A), organization: ORG_B },
  ]);

  await page.reload();
  await expectMembers(page, A, ORG_B);
  expect(await readSession(page)).toEqual({ ...tokenPair(A), organization: ORG_B });
  expect(listCalls(api, page).at(-1)).toMatchObject({ authorization: bearer(A), organization: ORG_B });
});

test('delayed tenant A query cannot appear after a cross-tab switch to B', async ({ page, context, api }) => {
  await signInViaUI(page, A, PASSWORD);
  await chooseOrganization(page, ORG_A);
  const picker = await context.newPage();
  const held = api.holdNext((call) => call.page === page && call.path === '/v1/members' && call.limit === '20' && call.organization === ORG_A);
  await page.goto('/members');
  expect(await held.started).toMatchObject({ authorization: bearer(A), organization: ORG_A });
  await chooseOrganization(picker, ORG_B);
  await expectMembers(page, A, ORG_B);

  const old = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith('/v1/members')
    && response.request().headers()['x-organization-id'] === ORG_A);
  held.release(200);
  await (await old).finished();
  await drainBrowser(page);
  await expectMembers(page, A, ORG_B);
  await expect(page.getByText(OLD_DATA)).toHaveCount(0);
  expect(listCalls(api, page)).toHaveLength(2);
});

test('cross-tab A→B→A abandons the first visit’s delayed 401 without refresh or retry', async ({ page, context, api }) => {
  await signInViaUI(page, A, PASSWORD);
  await chooseOrganization(page, ORG_A);
  const picker = await context.newPage();
  const held = api.holdNext((call) => call.page === page && call.path === '/v1/members' && call.limit === '20' && call.organization === ORG_A);
  await page.goto('/members');
  expect(await held.started).toMatchObject({ organization: ORG_A, authorization: bearer(A) });
  await chooseOrganization(picker, ORG_B);
  await expectMembers(page, A, ORG_B);
  await chooseOrganization(picker, ORG_A);
  await expectMembers(page, A, ORG_A);

  const old = page.waitForResponse((response) => response.status() === 401);
  held.release(401);
  await (await old).finished();
  await drainBrowser(page);
  await expectMembers(page, A, ORG_A);
  expect(listCalls(api, page).map((call) => call.organization)).toEqual([ORG_A, ORG_B, ORG_A]);
  expect(api.calls.filter(({ path: endpoint }) => endpoint === '/v1/auth/refresh')).toHaveLength(0);
});

for (const organization of [ORG_A, null]) {
  test(`logout then another principal logs in ${organization ? 'and selects the same organization' : 'with no organization selected'}`, async ({ page, api }) => {
    await signInViaUI(page, A, PASSWORD);
    if (organization) await chooseOrganization(page, organization);
    await openMembers(page, A, organization);
    await signOut(page);
    expect(await readSession(page)).toEqual({ accessToken: null, refreshToken: null, organization: null });

    await signInViaUI(page, B, PASSWORD);
    expect(await readOrganization(page)).toBeNull();
    if (organization) await chooseOrganization(page, organization);
    await openMembers(page, B, organization);
    await expect(page.getByText(rowLabel(A, organization))).toHaveCount(0);
    expect(listCalls(api, page).at(-1)).toMatchObject({ authorization: bearer(B), organization });
    expect(api.calls.find(({ path: endpoint }) => endpoint === '/v1/auth/logout')).toMatchObject({
      authorization: bearer(A), organization, payload: { refreshToken: tokenPair(A).refreshToken },
    });
  });
}

test('cross-tab logout clears the peer and guards its protected route', async ({ page, context, api }) => {
  await signInViaUI(page, A, PASSWORD);
  await chooseOrganization(page, ORG_A);
  const peer = await context.newPage();
  await openMembers(page, A, ORG_A);
  await openMembers(peer, A, ORG_A);
  await signOut(peer);

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText(rowLabel(A, ORG_A))).toHaveCount(0);
  expect(await readSession(page)).toEqual({ accessToken: null, refreshToken: null, organization: null });
  expect(listCalls(api, page)).toHaveLength(1);
});

test('invalidated access and refresh credentials clear the tenant session in both tabs', async ({ page, context, api }) => {
  await signInViaUI(page, A, PASSWORD);
  await chooseOrganization(page, ORG_A);
  await openMembers(page, A, ORG_A);
  const peer = await context.newPage();
  await openMembers(peer, A, ORG_A);

  const access = api.holdNext(call => call.path === '/v1/members' && call.search === 'invalidated');
  const refresh = api.holdNext(call => call.path === '/v1/auth/refresh');
  await search(page, 'invalidated');
  await access.started;
  access.release(401);
  expect(await refresh.started).toMatchObject({ payload: { refreshToken: tokenPair(A).refreshToken } });
  refresh.release(401);

  for (const tab of [page, peer]) {
    await expect(tab).toHaveURL(/\/login(?:\?|$)/);
    await expect(tab.getByRole('row', { name: /Alice Gym Alpha/ })).toHaveCount(0);
    expect(await readSession(tab)).toEqual({ accessToken: null, refreshToken: null, organization: null });
  }
  expect(api.calls.filter(call => call.path === '/v1/auth/refresh')).toHaveLength(1);
  await signInViaUI(peer, B, PASSWORD);
  await chooseOrganization(peer, ORG_A);
  await openMembers(peer, B, ORG_A);
  await expect(peer.getByRole('row', { name: /Alice Gym Alpha/ })).toHaveCount(0);
});

for (const [entry, outcome] of [['Sidebar', 200], ['Navbar', 401], ['Sidebar', 'transport']] as const) {
  test(`${entry} delayed logout ${outcome} cannot disturb a login in a peer tab`, async ({ page, context, api }) => {
    await signInViaUI(page, A, PASSWORD);
    await chooseOrganization(page, ORG_A);
    await openMembers(page, A, ORG_A);
    const peer = await context.newPage();
    const held = api.holdNext((call) => call.path === '/v1/auth/logout');
    if (entry === 'Navbar') {
      // The desktop vertical layout hides the shipped top header by default.
      await page.addStyleTag({ content: '.page > header.navbar { display: flex !important; }' });
    }
    const menu = page.getByRole(entry === 'Navbar' ? 'banner' : 'complementary');
    await menu.getByRole('link', { name: 'Open user menu' }).click();
    await menu.getByRole('link', { name: 'Sign out', exact: true }).click();
    expect(await held.started).toMatchObject({
      authorization: bearer(A), organization: ORG_A, payload: { refreshToken: tokenPair(A).refreshToken },
    });

    await signInViaUI(peer, B, PASSWORD);
    await chooseOrganization(peer, ORG_B);
    await expectMembers(page, B, ORG_B);
    const settled = outcome === 'transport'
      ? page.waitForEvent('requestfailed', (request) => request.url().endsWith('/v1/auth/logout'))
      : page.waitForResponse((response) => response.url().endsWith('/v1/auth/logout'))
        .then((response) => response.finished());
    const memberRequestCount = listCalls(api, page).length;
    held.release(outcome);
    await settled;
    await drainBrowser(page);

    await expect(page).toHaveURL(/\/members$/);
    await expectMembers(page, B, ORG_B);
    await expect(page.getByText(rowLabel(A, ORG_A))).toHaveCount(0);
    expect(await readSession(page)).toEqual({ ...tokenPair(B), organization: ORG_B });
    expect(await readSession(peer)).toEqual({ ...tokenPair(B), organization: ORG_B });
    expect(listCalls(api, page)).toHaveLength(memberRequestCount);
    expect(api.calls.filter(({ path: endpoint }) => /auth\/(logout|refresh)$/.test(endpoint))).toHaveLength(1);
  });
}

test('peer refresh rotates the same user’s tokens without discarding the current cache', async ({ page, context, api }) => {
  await signInViaUI(page, A, PASSWORD);
  await chooseOrganization(page, ORG_A);
  await openMembers(page, A, ORG_A);
  const peer = await context.newPage();
  await openMembers(peer, A, ORG_A);
  const searchBox = page.getByPlaceholder('Search members by name…');
  await searchBox.fill('draft-filter');

  await search(peer, 'rotate');
  await expect.poll(() => listCalls(api, peer).filter((call) => call.search === 'rotate').map((call) => call.authorization))
    .toEqual([bearer(A), bearer(A, 'rotated')]);
  await expect.poll(() => readSession(page)).toEqual({ ...tokenPair(A, 'rotated'), organization: ORG_A });
  await expectMembers(page, A, ORG_A);
  await expect(searchBox).toHaveValue('draft-filter');
  expect(listCalls(api, page)).toHaveLength(1);
  expect(api.calls.filter(({ path: endpoint }) => endpoint === '/v1/auth/refresh')).toHaveLength(1);

  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expectMembers(page, A, ORG_A);
  await expect.poll(() => listCalls(api, page).at(-1)).toMatchObject({
    authorization: bearer(A, 'rotated'), organization: ORG_A, search: 'draft-filter',
  });
});

test('same-principal logout/login in a peer tab invalidates an old request even with identical tokens', async ({ page, context, api }) => {
  await signInViaUI(page, A, PASSWORD);
  const peer = await context.newPage();
  await openMembers(peer, A, null);
  const held = api.holdNext((call) => call.page === page && call.path === '/v1/members' && call.limit === '20');
  await page.goto('/members');
  expect(await held.started).toMatchObject({ authorization: bearer(A), organization: null });
  await signOut(peer);
  await expect(page).toHaveURL(/\/login$/);
  await signInViaUI(peer, A, PASSWORD);
  await expect.poll(() => readSession(page)).toEqual({ ...tokenPair(A), organization: null });

  const old = page.waitForResponse((response) => response.status() === 401);
  held.release(401);
  await (await old).finished();
  await drainBrowser(page);
  expect(api.calls.filter(({ path: endpoint }) => endpoint === '/v1/auth/refresh')).toHaveLength(0);
  expect(listCalls(api, page)).toHaveLength(1);
  await openMembers(page, A, null);
  expect(listCalls(api, page).at(-1)).toMatchObject({ authorization: bearer(A), organization: null });
});
