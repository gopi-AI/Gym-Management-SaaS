import { FindOperator, Raw } from 'typeorm';
import { isUniqueViolation } from '../shared/utils/unique-violation';

/**
 * Canonical identity-email normalization (WP-05 / F-12b).
 *
 * Identity emails are globally unique across every IDENTITY_USERS row,
 * including inactive identities, under the expression index
 * `UQ_identity_users_email_normalized` (migration 1798000000010):
 *
 *   lower(btrim(email, E' \t\n\r\f\013'))
 *
 * The application normalizes every email it reads or writes with
 * `normalizeIdentityEmail`: trim surrounding ASCII whitespace and lowercase.
 * The SQL expression uses the same ASCII whitespace set (space, tab, newline,
 * carriage return, form feed, vertical tab) and PostgreSQL `lower`, so stored
 * legacy values with mixed case or surrounding whitespace resolve the same
 * way without rewriting the rows. No provider-specific alias transformation
 * (dot removal, plus-tag stripping, etc.) is applied.
 */
export const IDENTITY_EMAIL_UNIQUE_INDEX = 'UQ_identity_users_email_normalized';

/**
 * Public registration conflict message. It deliberately does not echo the
 * submitted address or confirm whether an active or inactive identity exists:
 * every normalized-email collision follows the same narrow path.
 */
export const IDENTITY_EMAIL_CONFLICT_MESSAGE = 'Registration could not be completed';
export const IDENTITY_EMAIL_UPDATE_CONFLICT_MESSAGE = 'Identity email could not be updated';

export function normalizeIdentityEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** DTO/transform-safe form: non-string input is left for `@IsEmail()` to reject. */
export function normalizeIdentityEmailInput(value: unknown): unknown {
  return typeof value === 'string' ? normalizeIdentityEmail(value) : value;
}

/**
 * SQL expression equivalent to the unique index expression, qualified with
 * the caller's column alias for repository predicates.
 */
export function normalizedIdentityEmailSql(alias: string): string {
  return `lower(btrim(${alias}, E' \\t\\n\\r\\f\\013'))`;
}

/** Repository predicate matching a pre-normalized email against legacy or normalized rows. */
export function identityEmailLookup(normalizedEmail: string): FindOperator<string> {
  return Raw((alias) => `${normalizedIdentityEmailSql(alias)} = :email`, {
    email: normalizedEmail,
  });
}

/**
 * True only for a PostgreSQL unique violation raised by this package's
 * expression index. Other constraints and every non-23505 failure are left
 * untouched for their own caller's handling.
 */
export function isIdentityEmailUniquenessViolation(error: unknown): boolean {
  if (!isUniqueViolation(error)) return false;
  const failure = error as { constraint?: string; driverError?: { constraint?: string } };
  return (
    (failure?.driverError?.constraint ?? failure?.constraint) === IDENTITY_EMAIL_UNIQUE_INDEX
  );
}
