import assert, { AssertionError } from 'node:assert/strict';
import { expect, test, type Page, type Response, type Route } from '@playwright/test';

const API_ORIGIN = 'http://localhost:3000';
const UNAVAILABLE = {
  statusCode: 503,
  error: 'Service Unavailable',
  message: 'Synthetic detail response: temporarily unavailable',
};

function readSession(page: Page) {
  return page.evaluate(() => ({
    accessToken: localStorage.getItem('gym.accessToken'),
    refreshToken: localStorage.getItem('gym.refreshToken'),
    organizationId: localStorage.getItem('gym.organizationId'),
  }));
}

interface DetailErrorOptions {
  directory: '/members' | '/membership-plans' | '/memberships';
  apiSuffix?: '/360/header';
  verify: (fixture: { id: string; name: string; organizationId: string }) => Promise<void>;
}

export async function expectDetailHttpError(page: Page, { directory, apiSuffix, verify }: DetailErrorOptions) {
  await page.goto(directory);
  const row = page.getByRole('row').filter({
    has: page.getByRole('link', { name: 'View', exact: true }),
  }).first();
  const viewLink = row.getByRole('link', { name: 'View', exact: true });
  await expect(viewLink, `A live authorized fixture is required in ${directory}`).toBeVisible();

  const href = await viewLink.getAttribute('href');
  const fixturePath = new RegExp(`^${directory}/([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$`, 'i');
  const id = href?.match(fixturePath)?.[1];
  assert(href && id, `Expected a same-origin detail link with a fixture UUID in ${directory}`);
  const name = (await row.getByRole('cell').first().innerText()).trim();
  const detailUrl = new URL(href, page.url());
  const apiUrl = new URL(`/v1${detailUrl.pathname}${apiSuffix ?? ''}`, API_ORIGIN);
  const session = await readSession(page);
  const { accessToken, refreshToken, organizationId } = session;
  assert(accessToken && refreshToken && organizationId, 'Expected a signed-in session with a selected organization');

  const matchesDetail = (url: URL) => url.href === apiUrl.href;
  const upstreamStatuses: number[] = [];
  const browserStatuses: number[] = [];
  const observeResponse = (response: Response) => {
    if (response.url() === apiUrl.href && response.request().method() === 'GET') {
      browserStatuses.push(response.status());
    }
  };

  let failInterception!: (error: Error) => void;
  const interceptionFailure = new Promise<never>((_, reject) => { failInterception = reject; });
  const intercept = async (route: Route) => {
    let stage = 'pass through a non-GET request';
    try {
      const request = route.request();
      if (request.method() !== 'GET') {
        await route.continue();
        return;
      }

      stage = 'read request headers';
      const headers = await request.allHeaders();
      assert(request.url() === apiUrl.href, 'Detail request URL did not match the live fixture');
      assert(headers.authorization === `Bearer ${accessToken}`, 'Detail request did not carry the signed-in bearer token');
      assert(headers['x-organization-id'] === organizationId, 'Detail request did not carry the selected organization');

      stage = 'forward the detail GET to Nest';
      const upstream = await route.fetch({ maxRedirects: 0 });
      assert(upstream.status() === 200, `Nest returned HTTP ${upstream.status()} for the authorized fixture GET; expected 200`);
      const upstreamHeaders = upstream.headers();
      assert(upstreamHeaders['access-control-allow-origin'] === detailUrl.origin,
        'Nest did not allow the browser origin on the detail response');

      stage = 'read the authorized fixture from Nest';
      const data = await upstream.json();
      assert((apiSuffix ? data?.member?.id : data?.id) === id, 'Nest response did not identify the requested fixture');
      upstreamStatuses.push(upstream.status());

      stage = 'fulfill the browser detail GET with HTTP 503';
      const cors = {
        'access-control-allow-origin': detailUrl.origin,
        ...(upstreamHeaders['access-control-allow-credentials'] === 'true'
          ? { 'access-control-allow-credentials': 'true' } : {}),
      };
      await route.fulfill({
        status: UNAVAILABLE.statusCode,
        headers: { ...cors, 'cache-control': 'no-store' },
        json: UNAVAILABLE,
      });
    } catch (error) {
      // Playwright transport errors can contain request headers. Propagate the
      // failed stage without including credentials or raw response bodies.
      const reason = error instanceof AssertionError ? error.message : stage;
      failInterception(new Error(`Detail response interception failed: ${reason}`));
      await route.abort();
    }
  };

  await page.route(matchesDetail, intercept);
  page.on('response', observeResponse);
  try {
    await Promise.race([
      interceptionFailure,
      (async () => {
        await viewLink.click();
        await expect.poll(() => browserStatuses.length, { message: 'Expected the browser detail GET' }).toBeGreaterThan(0);
        const alert = page.getByRole('alert').and(page.locator('.alert-danger'));
        await expect(alert.filter({ hasText: UNAVAILABLE.message })).toBeVisible();
        await expect(alert.filter({ hasText: UNAVAILABLE.message })).toHaveText(UNAVAILABLE.message);
        await expect(page).toHaveURL(detailUrl.href);
        await expect(page.getByText('404 — Page not found', { exact: true })).toHaveCount(0);
        await verify({ id, name, organizationId });
        const current = await readSession(page);
        expect(current.accessToken === accessToken && current.refreshToken === refreshToken,
          'The signed-in session must survive the HTTP 503').toBe(true);
        expect(current.organizationId === organizationId, 'The selected organization must survive the HTTP 503').toBe(true);
        expect(upstreamStatuses.length).toBeGreaterThan(0);
        expect(browserStatuses).toEqual(upstreamStatuses.map(() => UNAVAILABLE.statusCode));
        await test.info().attach('Detail HTTP status checks', {
          body: JSON.stringify({ upstreamStatuses, browserStatuses }),
          contentType: 'application/json',
        });
      })(),
    ]);
  } finally {
    page.off('response', observeResponse);
    await page.unroute(matchesDetail, intercept);
  }
}
