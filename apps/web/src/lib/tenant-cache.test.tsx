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
 * sent, and observe effects from real mutation hooks. The first 13 cases
 * were originally exercised against the WP-01 checkpoint (d7775dfc).
 */

import '@testing-library/jest-dom';
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Providers from '@/app/providers';
import LoginForm from '@/components/auth/LoginForm';
import RegisterForm from '@/components/auth/RegisterForm';
import Navbar from '@/components/layout/Navbar';
import Sidebar from '@/components/layout/Sidebar';
import { apiRequest, getOrganizationId, setOrganizationId } from './api';
import { persistSession } from './auth-api';
import { queryKeys, useCreateMember, useRetentionAnalysis } from './hooks';
import { clearTokens, getAccessToken, getRefreshToken, setTokens } from './token-store';
import type { Member, RetentionAnalysisResponse } from './types';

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

const retentionResult: RetentionAnalysisResponse = {
  organization_id: 'org-a',
  retention_rate: 0.8,
  total_members: 10,
  at_risk_count: 0,
  at_risk_members: [],
  summary: 'old private analysis',
  generated_at: '2026-12-03T00:00:00Z',
};

it.each([
  { transition: 'tenant switch', outcome: 'success' },
  { transition: 'tenant switch', outcome: 'failure' },
  { transition: 'logout', outcome: 'success' },
  { transition: 'logout/login', outcome: 'success' },
  { transition: 'logout/login', outcome: 'failure' },
  { transition: 'no transition', outcome: 'success' },
  { transition: 'no transition', outcome: 'failure' },
])('guards mutation effects on $transition with $outcome', async ({ transition, outcome }) => {
  seedSession('user-a', 'org-a');
  const member = deferred<Member>();
  const analysis = deferred<RetentionAnalysisResponse>();
  const memberStarted = jest.fn(() => member.promise);
  const analysisStarted = jest.fn(() => analysis.promise);
  const fetchMock = jest.fn().mockResolvedValue(mockResponse(200, {}));
  globalThis.fetch = fetchMock;

  const notification = jest.fn();
  const success = jest.fn(() => {
    notification('saved');
    mockRouterPush('/members/new');
    void apiRequest('/v1/members/follow-up');
  });
  const error = jest.fn(() => notification('failed'));
  const settled = jest.fn();
  const perCallSettled = jest.fn();
  const operations: Promise<unknown>[] = [];
  let activeClient!: ReturnType<typeof useQueryClient>;

  function MutationProbe() {
    const client = useQueryClient();
    React.useEffect(() => { activeClient = client; }, [client]);
    const create = useCreateMember({
      mutationFn: memberStarted,
      onSuccess: success,
      onError: error,
      onSettled: settled,
    });
    const analyze = useRetentionAnalysis({ mutationFn: analysisStarted });
    return (
      <button onClick={() => {
        operations.push(
          create.mutateAsync({ first_name: 'Synthetic', last_name: 'Member' }, {
            onSettled: perCallSettled,
          }).catch((reason: unknown) => reason),
          analyze.mutateAsync({ orgId: 'org-a', payload: {} }).catch((reason: unknown) => reason),
        );
      }}>Start writes</button>
    );
  }

  render(<Providers><MutationProbe /></Providers>);
  const oldClient = activeClient;
  const invalidate = jest.spyOn(oldClient, 'invalidateQueries');
  const write = jest.spyOn(oldClient, 'setQueryData');
  fireEvent.click(screen.getByRole('button', { name: 'Start writes' }));
  await waitFor(() => {
    expect(memberStarted).toHaveBeenCalledTimes(1);
    expect(analysisStarted).toHaveBeenCalledTimes(1);
  });

  act(() => {
    if (transition === 'tenant switch') setOrganizationId('org-b');
    if (transition === 'logout' || transition === 'logout/login') {
      setOrganizationId(null);
      clearTokens();
    }
    if (transition === 'logout/login') {
      persistSession({ accessToken: tokenFor('user-b'), refreshToken: 'refresh-b' });
      setOrganizationId('org-b');
    }
  });

  const transitioned = transition !== 'no transition';
  if (transitioned) {
    expect(activeClient).not.toBe(oldClient);
    activeClient.setQueryData(['new-context'], 'new private data');
  }

  await act(async () => {
    if (outcome === 'success') {
      member.resolve({ id: 'same-id' } as Member);
    } else {
      member.reject(new Error('old private error'));
    }
    analysis.resolve(retentionResult);
    await Promise.all(operations);
  });

  if (transitioned) {
    expect(invalidate).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    expect(activeClient.getQueryData(['new-context'])).toBe('new private data');
    expect(oldClient.getQueryCache().getAll()).toEqual([]);
    expect(success).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    expect(settled).not.toHaveBeenCalled();
    expect(perCallSettled).not.toHaveBeenCalled();
    expect(notification).not.toHaveBeenCalled();
    expect(mockRouterPush).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await Promise.all(operations)).toEqual([
      expect.objectContaining({ name: 'SessionChangedError' }),
      expect.objectContaining({ name: 'SessionChangedError' }),
    ]);
  } else {
    expect(settled).toHaveBeenCalledTimes(1);
    expect(perCallSettled).toHaveBeenCalledTimes(1);
    expect(notification).toHaveBeenCalledWith(outcome === 'success' ? 'saved' : 'failed');
    expect(activeClient.getQueryData(queryKeys.ai.retentionAnalysis('org-a', {}))).toEqual(retentionResult);
    if (outcome === 'success') {
      expect(invalidate).toHaveBeenCalledTimes(1);
      expect(mockRouterPush).toHaveBeenCalledWith('/members/new');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } else {
      expect(error).toHaveBeenCalledWith(expect.objectContaining({ message: 'old private error' }),
        expect.anything(), undefined, expect.anything());
      expect(fetchMock).not.toHaveBeenCalled();
    }
  }
});

it('prevents an old mutation from sending a request after its onMutate wait', async () => {
  seedSession('user-a', 'org-a');
  const entered = deferred<void>();
  const resume = deferred<void>();
  let operation!: Promise<unknown>;
  const fetchMock = jest.fn().mockResolvedValue(mockResponse(200, { id: 'same-id' }));
  globalThis.fetch = fetchMock;

  function ProbeMutation() {
    const mutation = useCreateMember({ onMutate: () => { entered.resolve(); return resume.promise; } });
    return <button onClick={() => {
      operation = mutation.mutateAsync({ first_name: 'Synthetic', last_name: 'Member' })
        .catch((reason: unknown) => reason);
    }}>Start member creation</button>;
  }

  render(<Providers><ProbeMutation /></Providers>);
  fireEvent.click(screen.getByRole('button', { name: 'Start member creation' }));
  await entered.promise;
  act(() => setOrganizationId('org-b'));
  await act(async () => { resume.resolve(); await operation; });
  expect(fetchMock).not.toHaveBeenCalled();
  expect(await operation).toMatchObject({ name: 'SessionChangedError' });
});

it('abandons the real registration-to-login follow-up after a session transition', async () => {
  const registration = deferred<Response>();
  const fetchMock = jest.fn().mockReturnValueOnce(registration.promise);
  globalThis.fetch = fetchMock;
  render(<Providers><RegisterForm /></Providers>);
  fireEvent.submit(screen.getByRole('button', { name: 'Create account' }).closest('form')!);
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/v1\/auth\/register$/);

  act(() => persistSession({ accessToken: tokenFor('user-b'), refreshToken: 'refresh-b' }));
  await act(async () => { registration.resolve(mockResponse(201, {})); });

  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(getRefreshToken()).toBe('refresh-b');
  expect(mockRouterPush).not.toHaveBeenCalled();
});

describe.each([
  ['Navbar', <Navbar key="navbar" userName="Alice" />],
  ['Sidebar', <Sidebar key="sidebar" userName="Alice" userRole="Administrator" />],
])('%s delayed logout', (_name, component) => {
  it.each(['success', '401', 'transport error'])('keeps real login B after old logout %s', async (outcome) => {
    seedSession('user-a', 'org-a');
    const accessTokenA = getAccessToken();
    expect(accessTokenA).toBeTruthy();
    queryBehaviour = () => Promise.resolve('A-secret');
    const logout = deferred<Response>();
    const sessionB = { accessToken: tokenFor('user-b'), refreshToken: 'refresh-b' };
    const fetchMock = jest.fn()
      .mockReturnValueOnce(logout.promise)
      .mockResolvedValueOnce(mockResponse(200, sessionB))
      .mockResolvedValue(mockResponse(200, {}));
    globalThis.fetch = fetchMock;
    renderWithProviders(<>{component}<LoginForm /></>);
    expect(await screen.findByText('probe-data:A-secret')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Sign out'));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0];
    const headers = new Headers(init.headers);
    expect(String(url)).toMatch(/\/v1\/auth\/logout$/);
    expect(headers.get('Authorization')).toBe(`Bearer ${accessTokenA}`);
    expect(headers.get('X-Organization-Id')).toBe('org-a');
    expect(JSON.parse(init.body)).toEqual({ refreshToken: 'refresh-user-a' });

    queryBehaviour = () => Promise.resolve('B-secret');
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'user-b@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(mockRouterPush).toHaveBeenCalledWith('/dashboard'));
    expect(String(fetchMock.mock.calls[1][0])).toMatch(/\/v1\/auth\/login$/);
    act(() => setOrganizationId('org-b'));
    expect(await screen.findByText('probe-data:B-secret')).toBeInTheDocument();
    mockRouterPush.mockClear();

    await act(async () => {
      if (outcome === 'transport error') {
        logout.reject(new Error('old network failure'));
      } else {
        logout.resolve(mockResponse(outcome === 'success' ? 200 : 401));
      }
    });

    expect(getAccessToken()).toBe(sessionB.accessToken);
    expect(getRefreshToken()).toBe(sessionB.refreshToken);
    expect(getOrganizationId()).toBe('org-b');
    expect(screen.getByText('probe-data:B-secret')).toBeInTheDocument();
    expect(screen.queryByText('probe-data:A-secret')).not.toBeInTheDocument();
    expect(mockRouterPush).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

it('binds an actual member write to A and discards its completion after switching to B', async () => {
  seedSession('user-a', 'org-a');
  const accessTokenA = getAccessToken();
  expect(accessTokenA).toBeTruthy();
  const pending = deferred<Response>();
  const fetchMock = jest.fn().mockReturnValueOnce(pending.promise);
  globalThis.fetch = fetchMock;
  const onSuccess = jest.fn();
  const onError = jest.fn();
  const onSettled = jest.fn();
  let observed!: Promise<unknown>;

  function CreateProbe() {
    const create = useCreateMember({ onSuccess, onError, onSettled });
    return <button onClick={() => {
      observed = create.mutateAsync({ first_name: 'Synthetic', last_name: 'Member' })
        .catch((error: unknown) => error);
    }}>Create member</button>;
  }

  render(<Providers><CreateProbe /></Providers>);
  fireEvent.click(screen.getByRole('button', { name: 'Create member' }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  const [url, init] = fetchMock.mock.calls[0];
  const headers = new Headers(init.headers);
  expect(String(url)).toMatch(/\/v1\/members$/);
  expect(init.method).toBe('POST');
  expect(headers.get('Authorization')).toBe(`Bearer ${accessTokenA}`);
  expect(headers.get('X-Organization-Id')).toBe('org-a');
  expect(JSON.parse(init.body)).toEqual({ first_name: 'Synthetic', last_name: 'Member' });

  act(() => setOrganizationId('org-b'));
  await act(async () => {
    pending.resolve(mockResponse(201, { id: 'same-id' }));
    await observed;
  });
  expect(await observed).toMatchObject({ name: 'SessionChangedError' });
  expect(onSuccess).not.toHaveBeenCalled();
  expect(onError).not.toHaveBeenCalled();
  expect(onSettled).not.toHaveBeenCalled();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
