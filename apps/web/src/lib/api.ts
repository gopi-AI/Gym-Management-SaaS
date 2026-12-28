/**
 * Thin `fetch` wrapper for the Gym Management API.
 *
 * Responsibilities:
 * - Prefix every request with the configured base URL.
 * - Attach the `Authorization: Bearer` header when a token is available.
 * - Attach the `X-Organization-Id` tenant header when an org is selected.
 * - Normalise error responses into an `ApiError`.
 * - Transparently refresh the access token once on a 401 and retry.
 */

import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
  getSessionCacheKey,
  newLifecycleGeneration,
  setTokens,
  subscribeSession,
} from './token-store';
import type { AuthTokens } from './types';

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';

/** Reads the currently selected organization id (set by the org switcher). */
const ORG_ID_KEY = 'gym.organizationId';
const ORG_CONTEXT_KEY = 'gym.organizationContext';
const organizationListeners = new Set<() => void>();

/** Subscribe to organization changes in this tab and other browser tabs. */
export function subscribeOrganizationId(listener: () => void): () => void {
  organizationListeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === ORG_ID_KEY || event.key === ORG_CONTEXT_KEY || event.key === null) listener();
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
  }
  return () => {
    organizationListeners.delete(listener);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage);
    }
  };
}

interface OrganizationContext {
  id: string | null;
  generation: string | null;
}

function getOrganizationContext(): OrganizationContext {
  if (typeof window === 'undefined') return { id: null, generation: null };
  const stored = window.localStorage.getItem(ORG_CONTEXT_KEY);
  if (stored !== null) {
    try {
      const context = JSON.parse(stored) as OrganizationContext | null;
      if (context && (context.id === null || typeof context.id === 'string')
        && typeof context.generation === 'string') return context;
    } catch {
      // Fall back to the legacy selection if the metadata cannot be read.
    }
  }
  return { id: window.localStorage.getItem(ORG_ID_KEY), generation: null };
}

/** Partition by the current session and the specific visit to the selected tenant. */
export function getTenantCacheKey(): string {
  const { id, generation } = getOrganizationContext();
  return JSON.stringify([getSessionCacheKey(), generation, id]);
}

/** Subscribe to either half of the tenant cache key. */
export function subscribeTenantCache(listener: () => void): () => void {
  const unsubscribeSession = subscribeSession(listener);
  const unsubscribeOrganization = subscribeOrganizationId(listener);
  return () => {
    unsubscribeSession();
    unsubscribeOrganization();
  };
}

export function getOrganizationId(): string | null {
  return getOrganizationContext().id;
}

export function setOrganizationId(orgId: string | null): void {
  if (typeof window === 'undefined' || getOrganizationId() === orgId) return;
  // Publish the id and generation together so peer tabs cannot observe a half transition.
  const context: OrganizationContext = { id: orgId, generation: newLifecycleGeneration() };
  window.localStorage.setItem(ORG_CONTEXT_KEY, JSON.stringify(context));
  // Keep the plain legacy key readable by existing clients of the organization picker.
  if (orgId) {
    window.localStorage.setItem(ORG_ID_KEY, orgId);
  } else {
    window.localStorage.removeItem(ORG_ID_KEY);
  }
  organizationListeners.forEach((listener) => listener());
}

/**
 * A failed API call.
 *
 * `status` is not a range that can be used to detect failure:
 * - `0` means the request produced no HTTP response at all — the fetch itself
 *   failed (offline, DNS, connection reset).
 * - A 2xx status can appear here as well, from a refresh response that carried
 *   no usable token pair: the call succeeded, but it could not do its job.
 *
 * Callers must therefore not use range checks such as `status >= 400` to decide
 * whether a call failed — every `ApiError` is a failure whatever its status.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly details?: unknown;
  /**
   * Seconds to wait before retrying, read from the response's `Retry-After`
   * header when the server sent it in delta-seconds form. The throttler sets it
   * on a 429, and a degraded auth backend sets it on the 503 it answers with.
   */
  readonly retryAfter?: number;

  constructor(status: number, message: string, details?: unknown, retryAfter?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
    this.retryAfter = retryAfter;
  }
}

/**
 * The operation outlived the frontend context that originated it.
 */
export class SessionChangedError extends Error {
  constructor() {
    super('Authentication session changed while the request was in flight');
    this.name = 'SessionChangedError';
  }
}

export function assertTenantContext(tenantKey: string): void {
  if (getTenantCacheKey() !== tenantKey) throw new SessionChangedError();
}

interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  /** Skip attaching the Authorization header (used by auth endpoints). */
  skipAuth?: boolean;
  /** Skip the automatic refresh-and-retry behavior. */
  skipRefresh?: boolean;
  /** Query string parameters appended to the URL. */
  query?: Record<string, string | number | boolean | undefined | null>;
}

/**
 * The originating session and tenant. A retry can use a rotated access token
 * only after confirming that the original context is still current.
 */
interface RequestSession {
  accessToken: string | null;
  refreshToken: string | null;
  organizationId: string | null;
  /** Token/session identity, excluding the organization. */
  sessionKey: string;
  /** Session plus organization, used to abort org changes too. */
  tenantKey: string;
}

function buildUrl(path: string, query?: RequestOptions['query']): string {
  const url = `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
  if (!query) return url;

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') {
      params.append(key, String(value));
    }
  }
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

/**
 * Reads `Retry-After` in its delta-seconds form. The HTTP-date form is not
 * parsed, so callers see `undefined` when the server uses it.
 */
function parseRetryAfter(res: Response): number | undefined {
  const raw = res.headers.get('retry-after');
  if (raw === null) return undefined;
  const seconds = Number.parseInt(raw, 10);
  return Number.isNaN(seconds) || seconds < 0 ? undefined : seconds;
}

async function parseError(res: Response): Promise<ApiError> {
  let details: unknown;
  let message = `Request failed with status ${res.status}`;

  try {
    const data = await res.json();
    details = data;
    if (typeof data?.message === 'string') {
      message = data.message;
    } else if (Array.isArray(data?.message)) {
      message = data.message.join(', ');
    } else if (typeof data?.error === 'string') {
      message = data.error;
    }
  } catch {
    // Non-JSON error body — keep the generic message.
  }

  return new ApiError(res.status, message, details, parseRetryAfter(res));
}

async function performRequest(
  path: string,
  options: RequestOptions,
  session: RequestSession | null,
): Promise<Response> {
  const { body, skipAuth, query, headers, ...rest } = options;

  const finalHeaders = new Headers(headers);
  finalHeaders.set('Accept', 'application/json');
  if (body !== undefined && !finalHeaders.has('Content-Type')) {
    finalHeaders.set('Content-Type', 'application/json');
  }

  if (!skipAuth && session) {
    if (session.accessToken) {
      finalHeaders.set('Authorization', `Bearer ${session.accessToken}`);
    }
    if (session.organizationId) {
      finalHeaders.set('X-Organization-Id', session.organizationId);
    }
  }

  return fetch(buildUrl(path, query), {
    ...rest,
    headers: finalHeaders,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

let refreshPromise: {
  sessionKey: string;
  refreshToken: string | null;
  promise: Promise<RefreshResult>;
} | null = null;

/**
 * Outcome of an attempt to rotate the access token.
 *
 * - `refreshed` — the backend issued a new pair; the caller retries with it.
 * - `rejected` — the backend answered 401, i.e. this refresh token is invalid,
 *   expired, revoked or belongs to a gone account. The session is over.
 * - `unavailable` — the backend could not answer at all (5xx, 429, any other
 *   non-OK status, or no response). It never declared the session invalid, so
 *   the tokens are kept and the refresh failure is surfaced instead.
 */
export type RefreshResult =
  | { outcome: 'refreshed'; accessToken: string }
  | { outcome: 'rejected' }
  | { outcome: 'unavailable'; error: ApiError };

/**
 * Attempt to rotate the access token using **the refresh token captured when
 * the request began**. It never reads the store's current refresh token, so a
 * logout/login that happens while the refresh is in flight cannot make this
 * request borrow the new session's credential.
 */
async function refreshAccessToken(
  refreshToken: string | null,
  sessionKey: string,
): Promise<RefreshResult> {
  if (!refreshToken) {
    return { outcome: 'rejected' };
  }

  let res: Response;
  try {
    res = await fetch(buildUrl('/v1/auth/refresh'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
  } catch {
    // No HTTP response at all (offline, DNS, connection reset). The server
    // never rejected the token, so the session does not end over this.
    return {
      outcome: 'unavailable',
      error: new ApiError(0, 'Could not reach the server to refresh the session'),
    };
  }

  // 401 is the only status that means "this refresh token is rejected":
  // invalid, expired, revoked, wrong token type, or the account is gone
  // (see AuthService.refreshToken).
  if (res.status === 401) {
    return { outcome: 'rejected' };
  }

  // Every other non-OK status means the backend could not answer the question
  // rather than that it answered "no". An outage is not an invalid session:
  // keep the tokens and report the failure that actually happened.
  if (!res.ok) {
    return { outcome: 'unavailable', error: await parseError(res) };
  }

  const malformed = (): RefreshResult => ({
    outcome: 'unavailable',
    error: new ApiError(res.status, 'Malformed response from the refresh endpoint'),
  });

  let tokens: AuthTokens | undefined;
  try {
    tokens = (await res.json()) as AuthTokens;
  } catch {
    return malformed();
  }
  if (!tokens?.accessToken || !tokens?.refreshToken) return malformed();

  // Rotation belongs to the session. If the user only switched organizations,
  // commit the pair so that the session can still use its rotated credential.
  // The initiating request must separately pass its tenant check to retry.
  if (getSessionCacheKey() !== sessionKey || getRefreshToken() !== refreshToken) {
    return { outcome: 'rejected' };
  }

  setTokens(tokens);
  return { outcome: 'refreshed', accessToken: tokens.accessToken };
}

function refreshFor(session: RequestSession): Promise<RefreshResult> {
  if (
    refreshPromise?.sessionKey === session.sessionKey &&
    refreshPromise.refreshToken === session.refreshToken
  ) {
    return refreshPromise.promise;
  }

  let promise: Promise<RefreshResult>;
  promise = refreshAccessToken(session.refreshToken, session.sessionKey).finally(() => {
    if (refreshPromise?.promise === promise) {
      refreshPromise = null;
    }
  });
  refreshPromise = { sessionKey: session.sessionKey, refreshToken: session.refreshToken, promise };
  return promise;
}

function currentSession(): RequestSession {
  const tenantKey = getTenantCacheKey();
  const session = {
    accessToken: getAccessToken(),
    refreshToken: getRefreshToken(),
    organizationId: getOrganizationId(),
    sessionKey: getSessionCacheKey(),
    tenantKey,
  };
  assertTenantContext(tenantKey);
  return session;
}

/**
 * Core request helper. Returns the parsed JSON body (or `undefined` for 204).
 *
 * A request, its refresh and its retry are bound to the session and tenant
 * that were current when it began. If either changes while it is in flight,
 * the request is abandoned with `SessionChangedError` rather than replayed
 * under different credentials or a different organization.
 */
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const session = options.skipAuth ? null : currentSession();
  const assertCurrent = () => {
    if (session) assertTenantContext(session.tenantKey);
  };
  const send = async () => {
    assertCurrent();
    try {
      const response = await performRequest(path, options, session);
      assertCurrent();
      return response;
    } catch (error) {
      assertCurrent();
      throw error;
    }
  };
  let res = await send();

  if (res.status === 401 && !options.skipRefresh && session) {
    assertCurrent();

    // A same-session refresh may have completed since the request was sent.
    const latestAccess = getAccessToken();
    if (latestAccess && latestAccess !== session.accessToken) {
      session.accessToken = latestAccess;
      res = await send();
    } else {
      const refresh = await refreshFor(session);
      assertCurrent();

      const rotatedAccess = getAccessToken();
      if (refresh.outcome === 'refreshed' || (rotatedAccess && rotatedAccess !== session.accessToken)) {
        session.accessToken = rotatedAccess;
        res = await send();
      } else if (refresh.outcome === 'unavailable') {
        throw refresh.error;
      } else {
        const error = await parseError(res);
        assertCurrent();
        // Another tab may have rotated the token while the 401 body was read.
        if (getRefreshToken() === session.refreshToken && getAccessToken() === session.accessToken) {
          clearTokens();
          setOrganizationId(null);
        }
        throw error;
      }
    }
  }

  if (!res.ok) {
    const error = await parseError(res);
    assertCurrent();
    throw error;
  }

  if (res.status === 204) {
    assertCurrent();
    return undefined as T;
  }

  let text: string;
  try {
    text = await res.text();
  } catch (error) {
    assertCurrent();
    throw error;
  }
  assertCurrent();
  return (text ? JSON.parse(text) : undefined) as T;
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) =>
    apiRequest<T>(path, { ...options, method: 'GET' }),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    apiRequest<T>(path, { ...options, method: 'POST', body }),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    apiRequest<T>(path, { ...options, method: 'PATCH', body }),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    apiRequest<T>(path, { ...options, method: 'PUT', body }),
  delete: <T>(path: string, options?: RequestOptions) =>
    apiRequest<T>(path, { ...options, method: 'DELETE' }),
};
