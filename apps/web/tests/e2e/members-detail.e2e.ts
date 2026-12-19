import { expect, test, type Response } from '@playwright/test';
import {
  clearSession,
  getTestCredentials,
  isIsolatedApiRun,
  signInAndSelectOrg,
} from './helpers/auth';
import { expectDetailHttpError } from './helpers/detail-http-error';

const ISOLATION_SKIP =
  'Requires an isolated API; set E2E_API_ISOLATED=1 only after confirming the backend uses a throwaway database.';

/**
 * Member detail route: /members/[id]
 *
 * The page wraps AuthGuard and fetches the Member 360 header via
 * GET /v1/members/{id}/360/header (useMember360Header). A 404 from that
 * endpoint triggers notFound(). Other errors render an Alert.
 */
test.describe('Member detail route protection', () => {
  test.beforeEach(async ({ page }) => {
    await clearSession(page);
  });

  test('redirects to /login when unauthenticated', async ({ page }) => {
    // Any UUID works for the redirect check; the guard runs before the fetch.
    await page.goto('/members/00000000-0000-0000-0000-000000000000');
    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page.getByRole('heading', { name: 'Sign in to your account', exact: true }),
    ).toBeVisible();
  });
});

test.describe('Member detail authenticated behavior', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(!isIsolatedApiRun(), ISOLATION_SKIP);
    const { email, password } = getTestCredentials();
    await signInAndSelectOrg(page, email, password);
  });

  test('renders loading state, then the Member 360 header for a valid member', async ({
    page,
  }) => {
    // We cannot create a member in this suite (no fixture API), so we rely on
    // whatever seeded data exists in the isolated environment. The test is
    // written to pass when a member is present and to surface a clear failure
    // when the environment is empty.
    //
    // Follow the directory's View link for the seeded member.
    await page.goto('/members');
    await expect(page.getByRole('heading', { name: 'Members', exact: true })).toBeVisible();

    const memberRow = page.getByRole('row').filter({
      has: page.getByRole('link', { name: 'View', exact: true }),
    }).first();
    const viewLink = memberRow.getByRole('link', { name: 'View', exact: true });
    await expect(viewLink).toBeVisible({ timeout: 15_000 });

    const href = await viewLink.getAttribute('href');
    // When E2E_API_ISOLATED=1, the environment is advertised as ready for E2E.
    // Missing seeded data is a configuration failure, not a reason to skip.
    expect(href, 'No members seeded in the isolated environment; cannot test detail view.').toBeTruthy();

    const memberName = (await memberRow.getByRole('cell').first().innerText()).trim();
    await viewLink.click();
    await expect(page).toHaveURL(/\/members\/[^/]+$/);

    // The header card should render with the member's name as the page title.
    await expect(page.getByRole('heading', { name: memberName, level: 3, exact: true })).toBeVisible({ timeout: 15_000 });

    // The tabs should be present (Memberships, PT, Workouts, Diet, Loyalty).
    await expect(page.getByRole('tablist')).toBeVisible();
    for (const tab of ['Memberships', 'PT', 'Workouts', 'Diet', 'Loyalty']) {
      await expect(page.getByRole('tab', { name: tab, exact: true })).toBeVisible();
    }
  });

  test('shows 404 (not-found page) for a non-existent member id', async ({ page }) => {
    const nonExistentId = 'f5dbe32a-9e7c-4431-8b56-2b7695546fa0';
    const response = page.waitForResponse((result) =>
      result.request().method() === 'GET' &&
      new URL(result.url()).pathname === `/v1/members/${nonExistentId}/360/header`,
    );
    await page.goto(`/members/${nonExistentId}`);
    expect((await response).status()).toBe(404);

    // The page calls notFound() when the header endpoint returns 404.
    // Next.js renders the global not-found.tsx.
    const notFound = page.getByRole('main');
    await expect(notFound.getByText('404 — Page not found', { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(notFound.getByText("The page you were looking for doesn't exist or has been moved.", {
      exact: true,
    })).toBeVisible();
    await expect(notFound.getByRole('link', { name: 'Back to dashboard', exact: true })).toHaveAttribute('href', '/dashboard');
  });

  test('shows an error alert when the API returns a non-404 error', async ({ page }) => {
    const tabResponses: Response[] = [];
    page.on('response', (response) => {
      const url = new URL(response.url());
      if (url.origin === 'http://localhost:3000' &&
          url.pathname.startsWith('/v1/memberships/member/') &&
          response.request().method() === 'GET') {
        tabResponses.push(response);
      }
    });

    await expectDetailHttpError(page, {
      directory: '/members',
      apiSuffix: '/360/header',
      verify: async ({ id, name, organizationId }) => {
        await expect(page.getByRole('heading', { name, level: 3, exact: true })).toHaveCount(0);
        const tab = page.getByRole('tab', { name: 'Memberships', exact: true });
        await expect(tab).toBeVisible();
        const panel = page.getByRole('tabpanel', { name: 'Memberships', exact: true });
        await expect(panel.getByRole('table')).toBeVisible();
        const tabResponse = tabResponses.find((response) =>
          new URL(response.url()).pathname === `/v1/memberships/member/${id}`,
        );
        expect(tabResponse?.status(), 'Expected a successful real Memberships tab response').toBe(200);
        expect((await tabResponse?.request().allHeaders())?.['x-organization-id'] === organizationId,
          'The Memberships tab must use the selected organization').toBe(true);
        await test.info().attach('Memberships tab HTTP status', {
          body: JSON.stringify({ status: tabResponse?.status() }),
          contentType: 'application/json',
        });
      },
    });
  });
});