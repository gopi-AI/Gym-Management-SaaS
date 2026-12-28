import {
  PROVIDER_MAX_MINOR_UNITS,
  PROVIDER_MINOR_UNIT_EXPONENTS,
  PROVIDER_REFUSAL_CODES,
  ProviderRequestRefusal,
  providerCurrencyCode,
  toProviderMinorUnits,
} from './provider-money';

/**
 * WP-04C2-P4 — exact provider amount conversion.
 *
 * The properties asserted here are the ones the defect violated: the amount is an
 * EXACT projection of the canonical decimal (never a float multiply), the
 * currency must be one whose provider capability is established, and anything
 * that cannot be represented exactly is refused instead of rounded, truncated,
 * coerced to zero or guessed.
 */
describe('provider-money (WP-04C2-P4)', () => {
  /** Run `fn` and return the refusal code it raised, failing loudly otherwise. */
  function refusalCode(fn: () => unknown): string {
    try {
      fn();
    } catch (error) {
      if (error instanceof ProviderRequestRefusal) return error.code;
      throw error;
    }
    throw new Error('expected a ProviderRequestRefusal, but the call returned normally');
  }

  describe('capability scope (CUR-11 and the documented two-decimal rule)', () => {
    it('admits exactly the seven approved target currencies, all two-decimal', () => {
      expect(Object.keys(PROVIDER_MINOR_UNIT_EXPONENTS).sort()).toEqual([
        'AED', 'AUD', 'CAD', 'EUR', 'GBP', 'INR', 'USD',
      ]);
      for (const code of Object.keys(PROVIDER_MINOR_UNIT_EXPONENTS)) {
        expect(PROVIDER_MINOR_UNIT_EXPONENTS[code]).toBe(2);
      }
    });

    it('admits neither JPY nor any other zero-decimal or unapproved currency', () => {
      expect(PROVIDER_MINOR_UNIT_EXPONENTS.JPY).toBeUndefined();
      expect(PROVIDER_MINOR_UNIT_EXPONENTS.CHF).toBeUndefined();
      expect(PROVIDER_MINOR_UNIT_EXPONENTS.KWD).toBeUndefined();
      expect(PROVIDER_MINOR_UNIT_EXPONENTS.XXX).toBeUndefined();
    });

    it('is frozen, so a caller cannot widen the provider capability at runtime', () => {
      expect(Object.isFrozen(PROVIDER_MINOR_UNIT_EXPONENTS)).toBe(true);
      const mutable = PROVIDER_MINOR_UNIT_EXPONENTS as Record<string, number>;
      expect(() => { mutable.JPY = 0; }).toThrow();
      expect(PROVIDER_MINOR_UNIT_EXPONENTS.JPY).toBeUndefined();
    });

    it('carries the documented eight-digit ceiling', () => {
      expect(PROVIDER_MAX_MINOR_UNITS).toBe(99_999_999);
    });
  });

  describe('exact conversion', () => {
    it.each([
      ['USD', '12.34', 1234],
      ['EUR', '12.34', 1234],
      ['INR', '12.34', 1234],
      ['GBP', '12.34', 1234],
      ['CAD', '12.34', 1234],
      ['AUD', '12.34', 1234],
      ['AED', '12.34', 1234],
      ['USD', '0.01', 1],
      ['USD', '0.10', 10],
      ['USD', '1.00', 100],
      ['USD', '10.00', 1000],
      ['USD', '12345.67', 1234567],
      ['AED', '2.00', 200],
      ['GBP', '0.30', 30],
    ])('converts %s %s exactly', (currency, amount, expected) => {
      expect(toProviderMinorUnits(amount, currency)).toBe(expected);
    });

    it('is exact for the decimals that break a binary-float multiply', () => {
      // `Number('0.07') * 100` is 7.000000000000001, `0.29 * 100` is
      // 28.999999999999996, `1.15 * 100` is 114.99999999999999 and
      // `4.35 * 100` is 434.99999999999994. No float is involved here, so the
      // result cannot be an ulp away from the true integer.
      expect(toProviderMinorUnits('0.07', 'USD')).toBe(7);
      expect(toProviderMinorUnits('0.29', 'USD')).toBe(29);
      expect(toProviderMinorUnits('1.15', 'USD')).toBe(115);
      expect(toProviderMinorUnits('4.35', 'USD')).toBe(435);
      expect(toProviderMinorUnits('2.50', 'USD')).toBe(250);
    });

    it('parses a numeric input and a padded scale exactly', () => {
      expect(toProviderMinorUnits(12.34, 'USD')).toBe(1234);
      expect(toProviderMinorUnits('0012.3400', 'USD')).toBe(1234);
      expect(toProviderMinorUnits(' 12.34 ', 'USD')).toBe(1234);
      expect(toProviderMinorUnits('+12.34'.slice(1), 'USD')).toBe(1234);
    });

    it('normalises any accepted currency spelling to the same amount', () => {
      expect(toProviderMinorUnits('12.34', 'eur')).toBe(1234);
      expect(toProviderMinorUnits('12.34', ' eur ')).toBe(1234);
      expect(toProviderMinorUnits('12.34', 'EUR')).toBe(1234);
    });

    it('accepts the documented ceiling exactly', () => {
      expect(toProviderMinorUnits('999999.99', 'USD')).toBe(99_999_999);
    });

    it('returns a safe integer for every accepted amount', () => {
      for (const amount of ['0.01', '1.00', '12.34', '12345.67', '999999.99']) {
        expect(Number.isSafeInteger(toProviderMinorUnits(amount, 'USD'))).toBe(true);
      }
    });
  });
});

describe('provider-money — refusals', () => {
  function refusalCode(fn: () => unknown): string {
    try {
      fn();
    } catch (error) {
      if (error instanceof ProviderRequestRefusal) return error.code;
      throw error;
    }
    throw new Error('expected a ProviderRequestRefusal, but the call returned normally');
  }

  it.each([
    ['a null currency (unknown history)', '12.34', null],
    ['an undefined currency', '12.34', undefined],
    ['an empty currency', '12.34', ''],
    ['a whitespace currency', '12.34', '   '],
    ['a non-string currency', '12.34', 42 as unknown as string],
    ['JPY (zero-decimal, deferred by CUR-11)', '1200.00', 'JPY'],
    ['a legacy plan currency', '12.34', 'CHF'],
    ['a placeholder code', '12.34', 'XXX'],
  ])('refuses %s', (_label, amount, currency) => {
    expect(refusalCode(() => toProviderMinorUnits(amount, currency))).toBe(
      PROVIDER_REFUSAL_CODES.CURRENCY_UNSUPPORTED,
    );
  });

  it.each([
    ['zero', '0.00'],
    ['zero without decimals', '0'],
    ['negative', '-12.34'],
    ['a large negative', '-999999.99'],
  ])('refuses a %s amount as not positive', (_label, amount) => {
    expect(refusalCode(() => toProviderMinorUnits(amount, 'USD'))).toBe(
      PROVIDER_REFUSAL_CODES.AMOUNT_NOT_POSITIVE,
    );
  });

  it.each([
    ['a half cent', '1.005'],
    ['a third decimal', '12.345'],
    ['more precision than a cent', '0.001'],
    ['a float artefact', 0.1 + 0.2],
  ])('refuses %s instead of rounding it', (_label, amount) => {
    expect(refusalCode(() => toProviderMinorUnits(amount as number | string, 'USD'))).toBe(
      PROVIDER_REFUSAL_CODES.AMOUNT_INEXACT_SCALE,
    );
  });

  it.each([
    ['one minor unit over the ceiling', '1000000.00'],
    ['the storage maximum', '9999999999999.99'],
  ])('refuses %s', (_label, amount) => {
    expect(refusalCode(() => toProviderMinorUnits(amount, 'USD'))).toBe(
      PROVIDER_REFUSAL_CODES.AMOUNT_EXCEEDS_MAXIMUM,
    );
  });

  it.each([
    ['a non-numeric string', 'abc'],
    ['a partially numeric string', '12.3.4'],
    ['an empty string', ''],
    ['NaN as a string', 'NaN'],
    ['Infinity as a string', 'Infinity'],
    ['-Infinity as a string', '-Infinity'],
    ['a javascript NaN', Number.NaN],
    ['a javascript Infinity', Number.POSITIVE_INFINITY],
    ['null', null as unknown as string],
  ])('refuses %s instead of converting it to zero', (_label, amount) => {
    // The pre-P4 expression produced `NaN` here, which was then serialized into
    // the provider body as `null`. A malformed amount is an integrity failure, and
    // it must never become zero money.
    expect(refusalCode(() => toProviderMinorUnits(amount, 'USD'))).toBe(
      PROVIDER_REFUSAL_CODES.AMOUNT_MALFORMED,
    );
  });

  it('reports every refusal as a ProviderRequestRefusal with a message', () => {
    try {
      toProviderMinorUnits('12.34', 'JPY');
      throw new Error('expected a refusal');
    } catch (error) {
      expect(error).toBeInstanceOf(ProviderRequestRefusal);
      const refusal = error as ProviderRequestRefusal;
      expect(refusal.name).toBe('ProviderRequestRefusal');
      expect(refusal.code).toBe(PROVIDER_REFUSAL_CODES.CURRENCY_UNSUPPORTED);
      expect(refusal.message).toContain('JPY');
      expect(refusal.message).toContain('INR');
    }
  });
});

describe('providerCurrencyCode', () => {
  it.each([
    ['EUR', 'eur'],
    ['eur', 'eur'],
    [' eur ', 'eur'],
    ['AED', 'aed'],
    ['INR', 'inr'],
  ])('normalises %s to the provider form', (input, expected) => {
    expect(providerCurrencyCode(input)).toBe(expected);
  });

  it.each([null, undefined, '', 'JPY', 'CHF'])('refuses %s', (currency) => {
    expect(() => providerCurrencyCode(currency as string | null)).toThrow(ProviderRequestRefusal);
  });
});

