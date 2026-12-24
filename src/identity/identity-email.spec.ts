import { FindOperator } from 'typeorm';
import {
  IDENTITY_EMAIL_NORMALIZE_FUNCTION,
  IDENTITY_EMAIL_TRIM_CHARACTERS,
  IDENTITY_EMAIL_TRIM_SQL_LITERAL,
  IDENTITY_EMAIL_UNIQUE_INDEX,
  identityEmailLookup,
  isIdentityEmailUniquenessViolation,
  normalizedIdentityEmailSql,
  trimIdentityEmail,
  trimIdentityEmailInput,
} from './identity-email';

describe('identity-email normalization (WP-05 / F-12b correction)', () => {
  it('trims exactly the 25 ECMAScript whitespace code points and never lowercases', () => {
    expect(IDENTITY_EMAIL_TRIM_CHARACTERS).toHaveLength(25);
    for (const cp of IDENTITY_EMAIL_TRIM_CHARACTERS) {
      const ch = String.fromCodePoint(cp);
      expect(ch.trim()).toBe('');
      expect(trimIdentityEmail(`${ch}Mixed.Case@Example.COM${ch}`)).toBe(
        'Mixed.Case@Example.COM',
      );
    }
    const all = IDENTITY_EMAIL_TRIM_CHARACTERS.map((cp) => String.fromCodePoint(cp)).join('');
    expect(trimIdentityEmail(`${all}Mixed@Example.com${all}`)).toBe('Mixed@Example.com');
    expect(trimIdentityEmail('  Alice.B+Tag@Example.COM  ')).toBe('Alice.B+Tag@Example.COM');
    expect(trimIdentityEmail('\t\n\r\f\v Mixed@Example.com \v\f\r\n\t')).toBe(
      'Mixed@Example.com',
    );
    expect(trimIdentityEmail('dots.and+plus@example.com')).toBe('dots.and+plus@example.com');
  });

  it('leaves internal characters and lookalike non-whitespace controls untouched', () => {
    // Gmail dot/plus aliases and any other provider rule must NOT be applied.
    expect(trimIdentityEmail('  A.B.C+tag@GoogleMail.com ')).toBe('A.B.C+tag@GoogleMail.com');
    expect(trimIdentityEmail('\u0085A@B.com\u0085')).toBe('\u0085A@B.com\u0085');
    expect(trimIdentityEmail('\u180EA@B.com\u180E')).toBe('\u180EA@B.com\u180E');
    expect(trimIdentityEmail('\u200BA@B.com\u200B')).toBe('\u200BA@B.com\u200B');
    expect(trimIdentityEmail(' A\u00A0B@Example.com ')).toBe('A\u00A0B@Example.com');
    expect(trimIdentityEmail('A@B.comv')).toBe('A@B.comv');
  });

  it('passes non-string transform input through for @IsEmail() to reject', () => {
    const object = { not: 'an email' };
    expect(trimIdentityEmailInput(undefined)).toBeUndefined();
    expect(trimIdentityEmailInput(null)).toBeNull();
    expect(trimIdentityEmailInput(42)).toBe(42);
    expect(trimIdentityEmailInput(object)).toBe(object);
    expect(trimIdentityEmailInput('  USER@Example.COM ')).toBe('USER@Example.COM');
  });

  it('shares the exact PostgreSQL trim literal with the migration', () => {
    expect(IDENTITY_EMAIL_TRIM_SQL_LITERAL).toBe(
      "E' \\t\\n\\r\\f\\013\\u00A0\\u1680\\u2000\\u2001\\u2002\\u2003\\u2004\\u2005\\u2006\\u2007\\u2008\\u2009\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF'",
    );
    // \v is not a PostgreSQL escape string escape: it would become the letter "v".
    expect(IDENTITY_EMAIL_TRIM_SQL_LITERAL).not.toMatch(/\\v/);
  });

  it('delegates canonicalization to the database function in predicates', () => {
    expect(IDENTITY_EMAIL_NORMALIZE_FUNCTION).toBe('public.identity_email_normalize');
    expect(normalizedIdentityEmailSql('"IdentityUser"."email"')).toBe(
      'public.identity_email_normalize("IdentityUser"."email")',
    );

    const lookup = identityEmailLookup('  Legacy.Mixed@Example.COM  ');

    expect(lookup).toBeInstanceOf(FindOperator);
    expect(lookup.getSql!('"IdentityUser"."email"')).toBe(
      'public.identity_email_normalize("IdentityUser"."email") = public.identity_email_normalize(:email)',
    );
    expect(
      (lookup as unknown as { objectLiteralParameters?: Record<string, unknown> })
        .objectLiteralParameters,
    ).toEqual({ email: '  Legacy.Mixed@Example.COM  ' });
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
