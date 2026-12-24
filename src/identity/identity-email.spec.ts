import { FindOperator } from 'typeorm';
import {
  IDENTITY_EMAIL_UNIQUE_INDEX,
  identityEmailLookup,
  isIdentityEmailUniquenessViolation,
  normalizeIdentityEmail,
  normalizeIdentityEmailInput,
  normalizedIdentityEmailSql,
} from './identity-email';

describe('identity-email normalization (WP-05 / F-12b)', () => {
  it('trims surrounding ASCII whitespace and lowercases without alias transformations', () => {
    expect(normalizeIdentityEmail('  Alice.B+Tag@Example.COM  ')).toBe(
      'alice.b+tag@example.com',
    );
    expect(normalizeIdentityEmail('\t\n\r\f\v Mixed@Example.com \v\f\r\n\t')).toBe(
      'mixed@example.com',
    );
    expect(normalizeIdentityEmail('dots.and+plus@example.com')).toBe(
      'dots.and+plus@example.com',
    );
  });

  it('leaves internal characters untouched (no provider-specific alias rules)', () => {
    // Gmail dot/plus aliases and any other provider rule must NOT be applied.
    expect(normalizeIdentityEmail('  A.B.C+tag@GoogleMail.com ')).toBe(
      'a.b.c+tag@googlemail.com',
    );
  });

  it('passes non-string transform input through for @IsEmail() to reject', () => {
    const object = { not: 'an email' };
    expect(normalizeIdentityEmailInput(undefined)).toBeUndefined();
    expect(normalizeIdentityEmailInput(null)).toBeNull();
    expect(normalizeIdentityEmailInput(42)).toBe(42);
    expect(normalizeIdentityEmailInput(object)).toBe(object);
    expect(normalizeIdentityEmailInput('  USER@Example.COM ')).toBe('user@example.com');
  });

  it('builds the same PostgreSQL expression used by the unique index', () => {
    expect(normalizedIdentityEmailSql('"IdentityUser"."email"')).toBe(
      "lower(btrim(\"IdentityUser\".\"email\", E' \\t\\n\\r\\f\\013'))",
    );
    // \v is not a PostgreSQL escape string escape: it would become the letter "v".
    expect(normalizedIdentityEmailSql('email')).not.toMatch(/\\v/);
  });

  it('builds a parameterized Raw predicate over the normalized expression', () => {
    const lookup = identityEmailLookup('normalized@example.com');

    expect(lookup).toBeInstanceOf(FindOperator);
    expect(lookup.getSql!('"IdentityUser"."email"')).toBe(
      "lower(btrim(\"IdentityUser\".\"email\", E' \\t\\n\\r\\f\\013')) = :email",
    );
    expect((lookup as unknown as { objectLiteralParameters?: Record<string, unknown> })
      .objectLiteralParameters).toEqual({ email: 'normalized@example.com' });
  });

  it('identifies only this index\'s unique violation', () => {
    expect(
      isIdentityEmailUniquenessViolation({
        driverError: { code: '23505', constraint: IDENTITY_EMAIL_UNIQUE_INDEX },
      }),
    ).toBe(true);
    expect(
      isIdentityEmailUniquenessViolation({
        code: '23505',
        constraint: IDENTITY_EMAIL_UNIQUE_INDEX,
      }),
    ).toBe(true);
    expect(
      isIdentityEmailUniquenessViolation({
        driverError: { code: '23505', constraint: 'UQ_other_constraint' },
      }),
    ).toBe(false);
    expect(
      isIdentityEmailUniquenessViolation({
        driverError: { code: '23503', constraint: IDENTITY_EMAIL_UNIQUE_INDEX },
      }),
    ).toBe(false);
    expect(isIdentityEmailUniquenessViolation(new Error('connection lost'))).toBe(false);
    expect(isIdentityEmailUniquenessViolation(null)).toBe(false);
  });
});
