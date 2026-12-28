export interface AuthenticationClaims {
  sub: string;
  tokenType?: string;
  authGeneration?: unknown;
  jti?: string;
  exp?: number;
}

export function isAuthenticationGeneration(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 2_147_483_647;
}

export function hasCredentialClaims(
  claims: AuthenticationClaims,
): claims is AuthenticationClaims & { authGeneration: number; exp: number } {
  return isAuthenticationGeneration(claims.authGeneration) &&
    typeof claims.exp === 'number' && Number.isSafeInteger(claims.exp) && claims.exp > 0;
}
