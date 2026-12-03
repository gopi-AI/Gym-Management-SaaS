/**
 * Auth API endpoints (all public / pre-token).
 */

import { api, setOrganizationId } from './api';
import { clearTokens, getRefreshToken, getSessionCacheKey, setTokens } from './token-store';
import type {
  AuthTokens,
  LoginRequest,
  LoginResponse,
  RegisterRequest,
  RegisterResponse,
  VerifyMfaRequest,
} from './types';

export const authApi = {
  login: (payload: LoginRequest) =>
    api.post<LoginResponse>('/v1/auth/login', payload, { skipAuth: true }),

  register: (payload: RegisterRequest) =>
    api.post<RegisterResponse>('/v1/auth/register', payload, { skipAuth: true }),

  refresh: (refreshToken: string) =>
    api.post<AuthTokens>(
      '/v1/auth/refresh',
      { refreshToken },
      { skipAuth: true, skipRefresh: true },
    ),

  verifyMfa: (payload: VerifyMfaRequest) =>
    api.post<AuthTokens>('/v1/auth/verify-mfa', payload, { skipAuth: true }),

  logout: (refreshToken?: string) =>
    api.post<{ success: boolean }>('/v1/auth/logout', { refreshToken }, { skipRefresh: true }),
};

/**
 * Persist the token pair returned by login / verify-mfa so subsequent API
 * calls are authenticated.
 */
export function persistSession(tokens: AuthTokens): void {
  setOrganizationId(null);
  setTokens(tokens, { newSession: true });
}

/** Sign out only if this attempt still owns the session that initiated it. */
export async function signOutCurrentSession(onSignedOut: () => void): Promise<void> {
  const owner = getSessionCacheKey();
  try {
    await authApi.logout(getRefreshToken() ?? undefined);
  } catch {
    // Revocation is best effort. The owner check also covers transport failures.
  }
  if (getSessionCacheKey() !== owner) return;
  clearTokens();
  setOrganizationId(null);
  onSignedOut();
}
