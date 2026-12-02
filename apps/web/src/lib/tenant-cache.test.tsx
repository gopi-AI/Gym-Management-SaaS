/**
 * @jest-environment jsdom
 */

/**
 * WP-03A — tenant/session cache isolation.
 *
 * Security invariant: data obtained under one authenticated principal and
 * organization must not become visible, reusable or actionable under a
 * different principal or organization.
 *
 * These tests deliberately drive the real `Providers` tree and the real
 * `apiRequest` client. They assert what is rendered and which credentials are
 * sent, not merely that a mock was called. The same file is used as the
 * negative control against the vulnerable baseline (d7775dfc); it must
 * therefore import only APIs that exist in both revisions.
 */

import '@testing-library/jest-dom';
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useQuery } from '@tanstack/react-query';
import Providers from '@/app/providers';
import Navbar from '@/components/layout/Navbar';
import Sidebar from '@/components/layout/Sidebar';
import { apiRequest, setOrganizationId } from './api';
import { queryKeys } from './hooks';
import { clearTokens, setTokens } from './token-store';

const mockRouterPush = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockRouterPush,
    replace: jest.fn(),
  }),
}));

/* ── Test data ─────────────────────────────────────────────────────────── */

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: Error) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/**
 * A display-only JWT. The client decoder does not verify signatures; the API
 * remains the authority. A real `sub` is required so the session partition
 * changes when the authenticated user changes.
 */
function tokenFor(sub: string): string {
  const payload = btoa(
    JSON.stringify({
      sub,
      email: `${sub}@example.com`,
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  );
  return `header.${payload.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.signature`;
}

function seedSession(sub: string, organizationId: string | null): void {
  setTokens({ accessToken: tokenFor(sub), refreshToken: `refresh-${sub}` });
  setOrganizationId(organizationId);
}

function mockResponse(status: number, body?: unknown) {
  const text = body === undefined ? '' : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    text: async () => text,
    json: async () => JSON.parse(text || 'null'),
  } as unknown as Response;
}

/* ── Probe and query control ───────────────────────────────────────────── */

let queryBehaviour: (() => Promise<string>) | null = null;
let pendingQueries: Deferred<string>[] = [];

function Probe() {
  const query = useQuery<string, Error>({
    queryKey: ['wp03a-probe'],
    queryFn: () => {
      if (queryBehaviour) return queryBehaviour();
      const next = deferred<string>();
      pendingQueries.push(next);
      return next.promise;
    },
    retry: false,
    staleTime: 0,
    gcTime: Infinity,
  });

  if (query.isPending) return <div>probe-loading</div>;
  if (query.isError) return <div>probe-error:{query.error.message}</div>;
  return <div>probe-data:{query.data}</div>;
}

function renderWithProviders(extra?: React.ReactNode) {
  return render(
    <Providers>
      <Probe />
      {extra}
    </Providers>,
  );
}

async function waitForQueryCount(count: number): Promise<void> {
  await waitFor(() => expect(pendingQueries.length).toBeGreaterThanOrEqual(count));
}

async function resolveQuery(index: number, value: string): Promise<void> {
  await waitForQueryCount(index + 1);
  await act(async () => {
    pendingQueries[index].resolve(value);
  });
}

/* ── Lifecycle ─────────────────────────────────────────────────────────── */

const originalFetch = globalThis.fetch;

beforeEach(() => {
  cleanup();
  window.localStorage.clear();
  setOrganizationId(null);
  mockRouterPush.mockClear();
  queryBehaviour = null;
  pendingQueries = [];
  globalThis.fetch = jest.fn();
});

afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
});

/* ── A. Organization A → B with identical resource identifiers ─────────── */

it('does not serve organization A data after switching to B', async () => {
  seedSession('user-a', 'org-a');
  queryBehaviour = () => Promise.resolve('A-secret');

  renderWithProviders();
  expect(await screen.findByText('probe-data:A-secret')).toBeInTheDocument();

  queryBehaviour = () => Promise.resolve('B-secret');
  act(() => setOrganizationId('org-b'));

  expect(await screen.findByText('probe-data:B-secret')).toBeInTheDocument();
  expect(screen.queryByText('probe-data:A-secret')).not.toBeInTheDocument();
});

/* ── B. An organization A query resolving after the switch to B ────────── */

it('does not display an organization A response that resolves after switching to B', async () => {
  seedSession('user-a', 'org-a');

  renderWithProviders();
  await waitForQueryCount(1);

  act(() => setOrganizationId('org-b'));
  await waitForQueryCount(2);

  await act(async () => {
    pendingQueries[0].resolve('A-late');
  });

  expect(screen.queryByText('probe-data:A-late')).not.toBeInTheDocument();
});

/* ── C. Rapid A → B → A with stale response rejection ──────────────────── */

it('rejects stale A and B responses after a rapid A → B → A switch', async () => {
  seedSession('user-a', 'org-a');

  renderWithProviders();
  await waitForQueryCount(1);

  act(() => setOrganizationId('org-b'));
  await waitForQueryCount(2);

  act(() => setOrganizationId('org-a'));
  await waitForQueryCount(3);

  await act(async () => {
    pendingQueries[0].resolve('A-first-stale');
    pendingQueries[1].resolve('B-stale');
  });
  expect(screen.queryByText('probe-data:A-first-stale')).not.toBeInTheDocument();
  expect(screen.queryByText('probe-data:B-stale')).not.toBeInTheDocument();

  await act(async () => {
    pendingQueries[2].resolve('A-fresh');
  });
  expect(await screen.findByText('probe-data:A-fresh')).toBeInTheDocument();
  expect(screen.queryByText('probe-data:A-first-stale')).not.toBeInTheDocument();
});

/* ── D. Logout, then login as another user in the same organization ────── */

it('clears the previous user cache when another user logs in with the same organization', async () => {
  seedSession('user-a', 'org-1');
  queryBehaviour = () => Promise.resolve('A-secret');

  renderWithProviders();
  expect(await screen.findByText('probe-data:A-secret')).toBeInTheDocument();

  queryBehaviour = () => Promise.resolve('B-secret');
  act(() => {
    clearTokens();
    setTokens({ accessToken: tokenFor('user-b'), refreshToken: 'refresh-user-b' });
  });

  expect(await screen.findByText('probe-data:B-secret')).toBeInTheDocument();
  expect(screen.queryByText('probe-data:A-secret')).not.toBeInTheDocument();
});

/* ── E. Logout, then login as another user while organization is null ──── */

it('clears the previous user cache when another user logs in with a null organization', async () => {
  seedSession('user-a', null);
  queryBehaviour = () => Promise.resolve('A-secret');

  renderWithProviders();
  expect(await screen.findByText('probe-data:A-secret')).toBeInTheDocument();

  queryBehaviour = () => Promise.resolve('B-secret');
  act(() => {
    clearTokens();
    setTokens({ accessToken: tokenFor('user-b'), refreshToken: 'refresh-user-b' });
  });

  expect(await screen.findByText('probe-data:B-secret')).toBeInTheDocument();
  expect(screen.queryByText('probe-data:A-secret')).not.toBeInTheDocument();
});

/* ── F. Logout while a query is in flight ──────────────────────────────── */

it('does not display an in-flight query result after logout', async () => {
  seedSession('user-a', 'org-1');

  renderWithProviders();
  await waitForQueryCount(1);

  act(() => clearTokens());
  await waitForQueryCount(2);

  await act(async () => {
    pendingQueries[0].resolve('A-late');
  });

  expect(screen.queryByText('probe-data:A-late')).not.toBeInTheDocument();
});

/* ── G. Refresh/retry cannot replay under a different session or org ───── */

it('aborts refresh/retry when the authenticated user changes mid-request', async () => {
  const tokenA = tokenFor('user-a');
  setTokens({ accessToken: tokenA, refreshToken: 'refresh-a' });
  setOrganizationId('org-a');

  const fetchMock = jest.fn(
    async (_input: RequestInfo | URL, _init?: RequestInit) => {
      if (fetchMock.mock.calls.length === 1) {
        clearTokens();
        setTokens({ accessToken: tokenFor('user-b'), refreshToken: 'refresh-b' });
        setOrganizationId('org-b');
        return mockResponse(401, { message: 'Invalid or expired token' });
      }
      return mockResponse(200, { data: 'B' });
    },
  );
  globalThis.fetch = fetchMock as unknown as typeof fetch;

  await expect(apiRequest('/v1/members')).rejects.toMatchObject({
    name: 'SessionChangedError',
  });
  expect(fetchMock).toHaveBeenCalledTimes(1);

  const firstHeaders = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
  expect(firstHeaders.get('Authorization')).toBe(`Bearer ${tokenA}`);
  expect(firstHeaders.get('X-Organization-Id')).toBe('org-a');
});

it('aborts refresh/retry when the organization changes mid-request', async () => {
  setTokens({ accessToken: tokenFor('user-a'), refreshToken: 'refresh-a' });
  setOrganizationId('org-a');

  const fetchMock = jest.fn(async () => {
    if (fetchMock.mock.calls.length === 1) {
      setOrganizationId('org-b');
      return mockResponse(401, { message: 'Invalid or expired token' });
    }
    return mockResponse(200, { data: 'B' });
  });
  globalThis.fetch = fetchMock as unknown as typeof fetch;

  await expect(apiRequest('/v1/members')).rejects.toMatchObject({
    name: 'SessionChangedError',
  });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

/* ── H. Every supported logout entry point ─────────────────────────────── */

it('the Navbar sign-out discards the previous cache', async () => {
  seedSession('user-a', 'org-a');
  queryBehaviour = () => Promise.resolve('A-secret');
  const fetchMock = jest.fn().mockResolvedValue(mockResponse(200, { success: true }));
  globalThis.fetch = fetchMock as unknown as typeof fetch;

  renderWithProviders(<Navbar userName="Alice" />);
  expect(await screen.findByText('probe-data:A-secret')).toBeInTheDocument();

  queryBehaviour = () => Promise.resolve('ANON');
  await act(async () => {
    fireEvent.click(screen.getByText('Sign out'));
  });

  expect(await screen.findByText('probe-data:ANON')).toBeInTheDocument();
  expect(screen.queryByText('probe-data:A-secret')).not.toBeInTheDocument();
  expect(mockRouterPush).toHaveBeenCalledWith('/login');
});

it('the Sidebar sign-out discards the previous cache', async () => {
  seedSession('user-a', 'org-a');
  queryBehaviour = () => Promise.resolve('A-secret');
  const fetchMock = jest.fn().mockResolvedValue(mockResponse(200, { success: true }));
  globalThis.fetch = fetchMock as unknown as typeof fetch;

  renderWithProviders(<Sidebar userName="Alice" userRole="Administrator" />);
  expect(await screen.findByText('probe-data:A-secret')).toBeInTheDocument();

  queryBehaviour = () => Promise.resolve('ANON');
  await act(async () => {
    fireEvent.click(screen.getByText('Sign out'));
  });

  expect(await screen.findByText('probe-data:ANON')).toBeInTheDocument();
  expect(screen.queryByText('probe-data:A-secret')).not.toBeInTheDocument();
  expect(mockRouterPush).toHaveBeenCalledWith('/login');
});

/* ── I. Same-session, same-organization behavior ──────────────────────── */

it('keeps cached data across a same-user token refresh and same-org selection', async () => {
  let calls = 0;
  seedSession('user-a', 'org-a');
  queryBehaviour = () => {
    calls += 1;
    return Promise.resolve('A-secret');
  };

  renderWithProviders();
  expect(await screen.findByText('probe-data:A-secret')).toBeInTheDocument();

  act(() => {
    setTokens({ accessToken: tokenFor('user-a'), refreshToken: 'rotated-refresh' });
    setOrganizationId('org-a');
  });

  expect(screen.getByText('probe-data:A-secret')).toBeInTheDocument();
  expect(calls).toBe(1);
});

/* ── J. Failed requests and org-switch errors do not expose stale data ─── */

it('does not expose organization A data when organization B fails', async () => {
  seedSession('user-a', 'org-a');
  queryBehaviour = () => Promise.resolve('A-secret');

  renderWithProviders();
  expect(await screen.findByText('probe-data:A-secret')).toBeInTheDocument();

  queryBehaviour = () => Promise.reject(new Error('B unavailable'));
  act(() => setOrganizationId('org-b'));

  expect(await screen.findByText('probe-error:B unavailable')).toBeInTheDocument();
  expect(screen.queryByText('probe-data:A-secret')).not.toBeInTheDocument();
});

/* ── Query keys are partitioned by session and organization ────────────── */

it('partitions query keys by organization and authenticated user', () => {
  seedSession('user-a', 'org-a');
  const organizationAKey = queryKeys.members.all;

  setOrganizationId('org-b');
  const organizationBKey = queryKeys.members.all;
  expect(organizationBKey).not.toEqual(organizationAKey);

  setTokens({ accessToken: tokenFor('user-b'), refreshToken: 'refresh-user-b' });
  const userBKey = queryKeys.members.all;
  expect(userBKey).not.toEqual(organizationBKey);
});
