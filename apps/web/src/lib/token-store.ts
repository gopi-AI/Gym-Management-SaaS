/**
 * Client-side auth token store.
 *
 * Tokens are kept in `localStorage` so they survive page reloads. This module
 * is safe to import from any component; all access is guarded for SSR where
 * `window` is undefined.
 */

import { decodeJwt } from './jwt';

const ACCESS_TOKEN_KEY = 'gym.accessToken';
const REFRESH_TOKEN_KEY = 'gym.refreshToken';

const sessionListeners = new Set<() => void>();
let sessionGeneration = 0;

function notifySessionChanged(): void {
  sessionListeners.forEach((listener) => listener());
}

/**
 * Cache partition for the current authenticated principal.
 *
 * The generation increments when a session begins or ends, or when the
 * principal changes, but not when a refresh rotates the token pair for the
 * same user. It never authorizes anything — the API remains the authority —
 * it only makes a previous session's React Query cache unreachable.
 */
export function getSessionCacheKey(): string {
  const token = getAccessToken();
  const principal = token ? decodeJwt(token)?.sub ?? null : null;
  return `${sessionGeneration}:${principal ?? 'anonymous'}`;
}

/** Subscribe to same-tab and cross-tab token/session changes. */
export function subscribeSession(listener: () => void): () => void {
  sessionListeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (
      event.key === null ||
      event.key === ACCESS_TOKEN_KEY ||
      event.key === REFRESH_TOKEN_KEY
    ) {
      // A cross-tab logout (or localStorage.clear) is a session boundary even
      // when the next login happens to be the same user. Advancing the
      // generation makes the same-user logout → login sequence a different
      // cache partition. A cross-tab token refresh is not a boundary.
      if (
        event.key === null ||
        (event.key === ACCESS_TOKEN_KEY && event.newValue === null)
      ) {
        sessionGeneration += 1;
      }
      listener();
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
  }
  return () => {
    sessionListeners.delete(listener);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage);
    }
  };
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

function hasStorage(): boolean {
  return typeof window !== 'undefined' && !!window.localStorage;
}

export function getAccessToken(): string | null {
  if (!hasStorage()) return null;
  return window.localStorage.getItem(ACCESS_TOKEN_KEY);
}

export function getRefreshToken(): string | null {
  if (!hasStorage()) return null;
  return window.localStorage.getItem(REFRESH_TOKEN_KEY);
}

export function setTokens(tokens: Partial<TokenPair>): void {
  if (!hasStorage()) return;

  const previousAccess = getAccessToken();
  const previousPrincipal = previousAccess ? decodeJwt(previousAccess)?.sub ?? null : null;

  if (tokens.accessToken) {
    window.localStorage.setItem(ACCESS_TOKEN_KEY, tokens.accessToken);
  }
  if (tokens.refreshToken) {
    window.localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken);
  }

  const nextAccess = getAccessToken();
  const nextPrincipal = nextAccess ? decodeJwt(nextAccess)?.sub ?? null : null;
  if (!previousAccess || previousPrincipal !== nextPrincipal) {
    sessionGeneration += 1;
  }
  notifySessionChanged();
}

export function clearTokens(): void {
  if (!hasStorage()) return;

  const hadSession = !!getAccessToken() || !!getRefreshToken();
  window.localStorage.removeItem(ACCESS_TOKEN_KEY);
  window.localStorage.removeItem(REFRESH_TOKEN_KEY);
  if (hadSession) {
    sessionGeneration += 1;
  }
  notifySessionChanged();
}

export function isAuthenticated(): boolean {
  return !!getAccessToken();
}