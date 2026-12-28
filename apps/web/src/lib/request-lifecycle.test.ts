/** @jest-environment jsdom */

import { apiRequest, getOrganizationId, setOrganizationId } from './api';
import { persistSession } from './auth-api';
import { clearTokens, getAccessToken, getRefreshToken } from './token-store';

const originalFetch = globalThis.fetch;

function tokens(principal: string, version: string) {
  const payload = btoa(JSON.stringify({ sub: principal, version }));
  return { accessToken: `header.${payload}.signature`, refreshToken: `refresh-${version}` };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

function response(status: number, data?: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(data),
    json: async () => data,
    headers: new Headers(),
  } as Response;
}

function expectBinding(fetchMock: jest.Mock, index: number, access: string, org: string) {
  const headers = new Headers(fetchMock.mock.calls[index][1].headers);
  expect(headers.get('Authorization')).toBe(`Bearer ${access}`);
  expect(headers.get('X-Organization-Id')).toBe(org);
}

const sessionA = tokens('principal-a', 'first');
const rotatedA = tokens('principal-a', 'rotated');

beforeEach(() => {
  localStorage.clear();
  persistSession(sessionA);
  setOrganizationId('org-a');
});

afterEach(() => { globalThis.fetch = originalFetch; });

it.each([200, 204, 401, 403])('rejects an original A HTTP %i after A→B→A', async (status) => {
  const pending = deferred<Response>();
  const fetchMock = jest.fn().mockReturnValueOnce(pending.promise);
  globalThis.fetch = fetchMock;
  const old = apiRequest('/v1/members/same-id');
  setOrganizationId('org-b');
  setOrganizationId('org-a');
  pending.resolve(response(status, { message: 'first A response' }));

  // A vulnerable implementation either delivers the old result or attempts refresh.
  fetchMock.mockImplementation(async (url: string) => url.endsWith('/v1/auth/refresh')
    ? response(200, rotatedA)
    : response(200, { message: 'fresh A response' }));
  await expect(old).rejects.toMatchObject({ name: 'SessionChangedError' });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expectBinding(fetchMock, 0, sessionA.accessToken, 'org-a');
  await expect(apiRequest('/v1/members/same-id')).resolves.toEqual({ message: 'fresh A response' });
  expectBinding(fetchMock, 1, sessionA.accessToken, 'org-a');
});

it.each(['success body', 'error body', 'network error'])('rejects a stale %s', async (phase) => {
  const entered = deferred<void>();
  const body = deferred<string>();
  const pending = deferred<Response>();
  const fetchMock = jest.fn().mockReturnValueOnce(pending.promise);
  globalThis.fetch = fetchMock;
  const old = apiRequest('/v1/members/same-id');

  if (phase !== 'network error') {
    const res = response(phase === 'success body' ? 200 : 403);
    const read = () => { entered.resolve(); return body.promise; };
    pending.resolve({ ...res, text: read, json: read });
    await entered.promise;
  }
  setOrganizationId('org-b');
  if (phase === 'network error') {
    pending.reject(new Error('old transport error'));
  } else {
    body.resolve('{"message":"old body"}');
  }
  await expect(old).rejects.toMatchObject({ name: 'SessionChangedError' });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it.each([200, 401, 503])('abandons the original request when refresh returns %i after tenant ABA', async (status) => {
  const refreshing = deferred<Response>();
  const entered = deferred<void>();
  const fetchMock = jest.fn()
    .mockResolvedValueOnce(response(401, { message: 'expired' }))
    .mockImplementationOnce(() => { entered.resolve(); return refreshing.promise; })
    .mockResolvedValue(response(200, { member: 'new visit' }));
  globalThis.fetch = fetchMock;
  const old = apiRequest('/v1/members/same-id');
  await entered.promise;
  expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ refreshToken: sessionA.refreshToken });
  setOrganizationId('org-b');
  setOrganizationId('org-a');
  refreshing.resolve(response(status, rotatedA));

  await expect(old).rejects.toMatchObject({ name: 'SessionChangedError' });
  expect(fetchMock).toHaveBeenCalledTimes(2);
  const expectedPair = status === 200 ? rotatedA : sessionA;
  expect(getAccessToken()).toBe(expectedPair.accessToken);
  expect(getRefreshToken()).toBe(expectedPair.refreshToken);
  await expect(apiRequest('/v1/members/same-id')).resolves.toEqual({ member: 'new visit' });
  expectBinding(fetchMock, 2, expectedPair.accessToken, 'org-a');
});

it('discards a retry response if A→B→A occurs during the retry itself', async () => {
  const retry = deferred<Response>();
  const entered = deferred<void>();
  const fetchMock = jest.fn()
    .mockResolvedValueOnce(response(401, { message: 'expired' }))
    .mockResolvedValueOnce(response(200, rotatedA))
    .mockImplementationOnce(() => { entered.resolve(); return retry.promise; });
  globalThis.fetch = fetchMock;
  const old = apiRequest('/v1/members/same-id');
  await entered.promise;
  expectBinding(fetchMock, 2, rotatedA.accessToken, 'org-a');
  setOrganizationId('org-b');
  setOrganizationId('org-a');
  retry.resolve(response(200, { member: 'old visit' }));
  await expect(old).rejects.toMatchObject({ name: 'SessionChangedError' });
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

it.each([200, 401, 503])('keeps a same-principal replacement session when the old refresh returns %i', async (status) => {
  setOrganizationId(null);
  const refreshing = deferred<Response>();
  const entered = deferred<void>();
  const fetchMock = jest.fn()
    .mockResolvedValueOnce(response(401, { message: 'expired' }))
    .mockImplementationOnce(() => { entered.resolve(); return refreshing.promise; })
    .mockResolvedValue(response(200, { member: 'old session replay' }));
  globalThis.fetch = fetchMock;
  const old = apiRequest('/v1/members/same-id');
  await entered.promise;

  // Leave the organization unchanged to isolate the session generation.
  clearTokens();
  persistSession(sessionA);
  refreshing.resolve(response(status, rotatedA));
  await expect(old).rejects.toMatchObject({ name: 'SessionChangedError' });
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(getAccessToken()).toBe(sessionA.accessToken);
  expect(getRefreshToken()).toBe(sessionA.refreshToken);
  expect(getOrganizationId()).toBeNull();
});

it.each([200, 401])('does not overwrite or clear a newer token rotation after an old refresh returns %i', async (status) => {
  const refreshing = deferred<Response>();
  const entered = deferred<void>();
  const fetchMock = jest.fn()
    .mockResolvedValueOnce(response(401, { message: 'expired' }))
    .mockImplementationOnce(() => { entered.resolve(); return refreshing.promise; })
    .mockResolvedValueOnce(response(200, { member: 'current visit' }));
  globalThis.fetch = fetchMock;
  const request = apiRequest('/v1/members/same-id');
  await entered.promise;
  // A peer tab can already have rotated the token pair for this same session.
  localStorage.setItem('gym.accessToken', rotatedA.accessToken);
  localStorage.setItem('gym.refreshToken', rotatedA.refreshToken);
  refreshing.resolve(response(status, tokens('principal-a', 'obsolete')));

  await expect(request).resolves.toEqual({ member: 'current visit' });
  expect(fetchMock).toHaveBeenCalledTimes(3);
  expectBinding(fetchMock, 2, rotatedA.accessToken, 'org-a');
  expect(getRefreshToken()).toBe(rotatedA.refreshToken);
});
