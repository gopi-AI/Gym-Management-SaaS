import { expect, test } from '@playwright/test';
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
 * Membership detail route: /memberships/[id]
 *
 * The page wraps AuthGuard and fetches the membership via
 * GET /v1/memberships/{id} (useMembership). A 404 triggers notFound().
 * Other errors render an Alert.
 */
test.describe('Membership detail route protection', () => {
  test.beforeEach(async ({ page }) => {
    await clearSession(page);
  });

  test('redirects to /login when unauthenticated', async ({ page }) => {
    await page.goto('/memberships/00000000-0000-0000-0000-000000000000');
    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page.getByRole('heading', { name: 'Sign in to your account', exact: true }),
    ).toBeVisible();
  });
});

test.describe('Membership detail authenticated behavior', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(!isIsolatedApiRun(), ISOLATION_SKIP);
    const { email, password } = getTestCredentials();
    await signInAndSelectOrg(page, email, password);
  });

  test('renders loading state, then the membership detail for a valid membership', async ({
    page,
  }) => {
    // Visit the memberships list first, grab the first membership's "View" link.
    await page.goto('/memberships');
    await expect(page.getByRole('heading', { name: 'Memberships', exact: true })).toBeVisible();

    const viewLink = page.getByRole('link', { name: 'View', exact: true }).first();
    await expect(viewLink).toBeVisible({ timeout: 15_000 });

    const href = await viewLink.getAttribute('href');
    // When E2E_API_ISOLATED=1, the environment is advertised as ready for E2E.
    // Missing seeded data is a configuration failure, not a reason to skip.
    expect(href, 'No memberships seeded in the isolated environment; cannot test detail view.').toBeTruthy();

    await viewLink.click();
    await expect(page).toHaveURL(/\/memberships\/[^/]+$/);

    // The page title should be "Membership" (from AppLayout title prop).
    await expect(page.getByRole('heading', { name: 'Membership', exact: true })).toBeVisible({
      timeout: 15_000,
    });

    const lifecycle = page.locator('.card').filter({
      has: page.getByRole('heading', { name: 'Lifecycle actions', exact: true }),
    });
    await expect(lifecycle.getByRole('heading', { name: 'Lifecycle actions', exact: true })).toBeVisible();
    for (const action of ['Pause', 'Freeze', 'Cancel']) {
      await expect(lifecycle.getByRole('button', { name: action, exact: true })).toBeVisible();
    }

    const summary = page.locator('.card').filter({
      has: page.getByRole('heading', { name: 'Summary', exact: true }),
    });
    await expect(summary.getByRole('heading', { name: 'Summary', exact: true })).toBeVisible();
    const statusBadge = summary.locator('.badge');
    await expect(statusBadge).toBeVisible();
    await expect(statusBadge).toHaveText('active');
    for (const detail of ['Member', 'Plan', 'Branch', 'Start date', 'End date']) {
      await expect(summary.getByText(detail, { exact: true })).toBeVisible();
    }
  });

  // Keep the historical case title for regression identity.
  test('shows an error alert for a non-existent membership id', async ({ page }) => {
    const nonExistentId = '3d327a50-0dc1-45b3-8f97-6ccf8f2006c8';
    const response = page.waitForResponse((result) =>
      result.request().method() === 'GET' &&
      new URL(result.url()).pathname === `/v1/memberships/${nonExistentId}`,
    );
    await page.goto(`/memberships/${nonExistentId}`);

    const missingMembership = await response;
    expect(missingMembership.status()).toBe(404);
    expect(await missingMembership.json()).toMatchObject({ message: 'Membership not found' });
    const notFound = page.getByRole('main');
    await expect(notFound.getByText('404 — Page not found', { exact: true })).toBeVisible();
    await expect(notFound.getByText("The page you were looking for doesn't exist or has been moved.", {
      exact: true,
    })).toBeVisible();
    await expect(notFound.getByRole('link', { name: 'Back to dashboard', exact: true })).toHaveAttribute('href', '/dashboard');
  });

  test('shows an error alert when the API returns a non-404 error', async ({ page }) => {
    await expectDetailHttpError(page, {
      directory: '/memberships',
      verify: async () => {
        await expect(page.getByRole('heading', { name: 'Summary', exact: true })).toHaveCount(0);
        await expect(page.getByRole('heading', { name: 'Lifecycle actions', exact: true })).toHaveCount(0);
        for (const label of ['Pause', 'Freeze', 'Cancel', 'Resume', 'Unfreeze']) {
          await expect(page.getByRole('button', { name: label, exact: true })).toHaveCount(0);
        }
      },
    });
  });
});