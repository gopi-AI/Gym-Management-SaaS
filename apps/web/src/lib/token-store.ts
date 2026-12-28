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

const SESSION_GENERATION_KEY = 'gym.sessionGeneration';
const STARTING = 'starting:';
const ENDED = 'ended:';
const sessionListeners = new Set<() => void>();

function notifySessionChanged(): void {
  sessionListeners.forEach((listener) => listener());
}

/** Generate a fresh lifecycle identity even when tabs transition concurrently. */
export function newLifecycleGeneration(): string {
  return crypto.getRandomValues(new Uint32Array(4)).join('-');
}

function getSessionGeneration(): string | null {
  return hasStorage() ? window.localStorage.getItem(SESSION_GENERATION_KEY) : null;
}

export function isSessionStarting(): boolean {
  return getSessionGeneration()?.startsWith(STARTING) ?? false;
}

function canReadTokens(): boolean {
  const generation = getSessionGeneration();
  return hasStorage() && !generation?.startsWith(STARTING) && !generation?.startsWith(ENDED);
}

/** The persisted marker changes on login/logout, including same-principal login. */
export function getSessionCacheKey(): string {
  const token = getAccessToken();
  const principal = token ? decodeJwt(token)?.sub ?? null : null;
  const generation = getSessionGeneration();
  return JSON.stringify([generation, Boolean(token), principal]);
}

/** Subscribe to same-tab updates and shared storage notifications. */
export function subscribeSession(listener: () => void): () => void {
  sessionListeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (
      event.key === null ||
      event.key === SESSION_GENERATION_KEY ||
      event.key === ACCESS_TOKEN_KEY ||
      event.key === REFRESH_TOKEN_KEY
    ) {
      listener();
    }
  };
  if (typeof window !== 'undefined') window.addEventListener('storage', onStorage);
  return () => {
    sessionListeners.delete(listener);
    if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage);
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
  if (!canReadTokens()) return null;
  return window.localStorage.getItem(ACCESS_TOKEN_KEY);
}

export function getRefreshToken(): string | null {
  if (!canReadTokens()) return null;
  return window.localStorage.getItem(REFRESH_TOKEN_KEY);
}

export function setTokens(tokens: Partial<TokenPair>, { newSession = false } = {}): void {
  if (!hasStorage()) return;

  const previousAccess = getAccessToken();
  const starting = !previousAccess && Boolean(tokens.accessToken || tokens.refreshToken);
  const principalChanged = tokens.accessToken &&
    decodeJwt(previousAccess ?? '')?.sub !== decodeJwt(tokens.accessToken)?.sub;
  const replacing = newSession || starting || principalChanged;
  const generation = replacing ? newLifecycleGeneration() : null;
  if (generation) {
    // A peer can observe each write. Keep credentials unavailable until both
    // values belonging to the new session are stored.
    window.localStorage.setItem(SESSION_GENERATION_KEY, STARTING + generation);
  }

  if (tokens.accessToken) {
    window.localStorage.setItem(ACCESS_TOKEN_KEY, tokens.accessToken);
  }
  if (tokens.refreshToken) {
    window.localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken);
  }

  if (generation) window.localStorage.setItem(SESSION_GENERATION_KEY, generation);
  notifySessionChanged();
}

export function clearTokens(): void {
  if (!hasStorage()) return;

  if (getAccessToken() || getRefreshToken()) {
    window.localStorage.setItem(SESSION_GENERATION_KEY, ENDED + newLifecycleGeneration());
  }
  window.localStorage.removeItem(ACCESS_TOKEN_KEY);
  window.localStorage.removeItem(REFRESH_TOKEN_KEY);
  notifySessionChanged();
}

export function isAuthenticated(): boolean {
  return !!getAccessToken();
}
