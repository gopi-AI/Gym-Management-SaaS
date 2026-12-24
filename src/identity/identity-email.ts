import { FindOperator, Raw } from 'typeorm';
import { isUniqueViolation } from '../shared/utils/unique-violation';

/**
 * Canonical identity-email normalization (WP-05 / F-12b correction).
 *
 * The database owns canonical identity-email normalization. Migration
 * 1798000000010 creates `public.identity_email_normalize(value)`:
 *
 *   lower(
 *     btrim(value, <the 25 ECMAScript whitespace code points>)
 *     COLLATE pg_catalog."und-x-icu"
 *   )
 *
 * and applies it in three places that must agree:
 *   - the unique expression index `UQ_identity_users_email_normalized`;
 *   - the BEFORE INSERT OR UPDATE OF email trigger that canonicalizes every
 *     written email, whichever writer performs the write;
 *   - every lookup predicate, applied to both the stored column and the
 *     caller's parameter (`identityEmailLookup`).
 *
 * The application never lowercases or otherwise canonicalizes an email
 * itself. The only application-side transformation is a pre-validation trim
 * of the same 25 code points (`trimIdentityEmail`), so `@IsEmail()` sees a
 * padded address without surrounding whitespace; `@IsEmail()` validates case
 * as-is and the database performs the canonical case mapping. The explicit
 * trim set and the ICU root collation are pinned by tests and by the
 * migration, so no JavaScript case mapping or collation choice can drift from
 * the stored key. No provider-specific alias transformation (dot removal,
 * plus-tag stripping, etc.) is applied.
 */
export const IDENTITY_EMAIL_UNIQUE_INDEX = 'UQ_identity_users_email_normalized';
export const IDENTITY_EMAIL_NORMALIZE_FUNCTION = 'public.identity_email_normalize';

/**
 * Public registration conflict message. It deliberately does not echo the
 * submitted address or confirm whether an active or inactive identity exists:
 * every normalized-email collision follows the same narrow path.
 */
export const IDENTITY_EMAIL_CONFLICT_MESSAGE = 'Registration could not be completed';
export const IDENTITY_EMAIL_UPDATE_CONFLICT_MESSAGE = 'Identity email could not be updated';

/**
 * The exact 25 code points ECMAScript `String.prototype.trim()` removes:
 * WhiteSpace (+ Zs) and LineTerminator. Measured by an exhaustive scan of
 * `0..0x10FFFF` on Node 24 (`raw/design-inspection.txt`).
 */
export const IDENTITY_EMAIL_TRIM_CHARACTERS: readonly number[] = [
  0x0009, 0x000a, 0x000b, 0x000c, 0x000d, 0x0020, 0x00a0, 0x1680,
  0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007,
  0x2008, 0x2009, 0x200a, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff,
];

/**
 * The same set as a PostgreSQL escape-string literal, used by the migration
 * so the database function and the pre-validation trim cannot drift apart.
 * `\013` is used for vertical tab because PostgreSQL escape strings do not
 * recognize `\v` (it would become the letter `v`).
 */
export const IDENTITY_EMAIL_TRIM_SQL_LITERAL =
  "E' \\t\\n\\r\\f\\013" +
  IDENTITY_EMAIL_TRIM_CHARACTERS.filter(
    (cp) => ![0x0009, 0x000a, 0x000b, 0x000c, 0x000d, 0x0020].includes(cp),
  )
    .map((cp) => `\\u${cp.toString(16).toUpperCase().padStart(4, '0')}`)
    .join('') +
  "'";

const TRIM_CLASS = IDENTITY_EMAIL_TRIM_CHARACTERS.map(
  (cp) => `\\u{${cp.toString(16).padStart(4, '0')}}`,
).join('');
const TRIM_LEADING = new RegExp(`^[${TRIM_CLASS}]+`, 'u');
const TRIM_TRAILING = new RegExp(`[${TRIM_CLASS}]+$`, 'u');

/**
 * Pre-validation trim only. Case mapping, collation and the canonical key are
 * the database function's job; this helper must never lowercase an email.
 */
export function trimIdentityEmail(email: string): string {
  return email.replace(TRIM_LEADING, '').replace(TRIM_TRAILING, '');
}

/** DTO/transform-safe form: non-string input is left for `@IsEmail()` to reject. */
export function trimIdentityEmailInput(value: unknown): unknown {
  return typeof value === 'string' ? trimIdentityEmail(value) : value;
}

/**
 * SQL expression for the canonical key. The caller's column alias or `:email`
 * parameter is passed to the database function; the database computes the key.
 */
export function normalizedIdentityEmailSql(alias: string): string {
  return `${IDENTITY_EMAIL_NORMALIZE_FUNCTION}(${alias})`;
}

/**
 * Repository predicate matching raw input against legacy or canonical rows
 * through the database normalization function. The input is passed unchanged
 * as a bound parameter; no JavaScript transformation occurs here.
 */
export function identityEmailLookup(email: string): FindOperator<string> {
  return Raw(
    (alias) =>
      `${normalizedIdentityEmailSql(alias)} = ${normalizedIdentityEmailSql(':email')}`,
    { email },
  );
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
