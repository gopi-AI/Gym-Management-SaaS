import {
  MONEY_SCALE, MoneyInputError, MoneyIntegrityError, assertPersistable, canonical,
  multiply, parseMoney, parseMoneyInput, round2, sumMoneyValues,
} from './money';

/**
 * WP-04C2-P1 exact-arithmetic acceptance (CUR-05/CUR-12).
 *
 * The expected values are checked against an INDEPENDENT BigInt oracle below, not
 * against the implementation's own rounding, so a shared bug cannot pass.
 */

/** Round a scaled integer to 2 dp, half away from zero — no decimal library. */
function roundIntegerToCents(value: bigint, fromScale: bigint): string {
  const divisor = fromScale / 100n;
  const negative = value < 0n;
  const absolute = negative ? -value : value;
  const whole = absolute / divisor;
  const remainder = absolute % divisor;
  const rounded = remainder * 2n >= divisor ? whole + 1n : whole;
  const digits = rounded.toString().padStart(3, '0');
  const body = `${digits.slice(0, -2)}.${digits.slice(-2)}`;
  return `${negative && rounded !== 0n ? '-' : ''}${body}`;
}

/** Exact `quantity x unitPrice` for two 2 dp operands. */
function oracleLineProduct(quantity: string, unitPrice: string): string {
  const asInteger = (value: string): bigint => BigInt(value.replace('.', ''));
  return roundIntegerToCents(asInteger(quantity) * asInteger(unitPrice), 10_000n);
}

/** Exact percentage discount: round(price x percent / 100), half away from zero. */
function oraclePercentageDiscount(price: string, percent: string): string {
  const cents = BigInt(price.replace('.', ''));
  const percentBasisPoints = BigInt(percent.replace('.', ''));
  return roundIntegerToCents(cents * percentBasisPoints, 10_000n);
}

describe('WP-04C2-P1 exact money arithmetic', () => {
  it('has the declared scale', () => {
    expect(MONEY_SCALE).toBe(2);
  });

  it('C-06: the two identical exact products agree, and match the oracle', () => {
    const first = canonical(multiply(parseMoney(1.15), parseMoney(3.5)));
    const second = canonical(multiply(parseMoney(2.5), parseMoney(1.61)));
    expect(first).toBe('4.03');
    expect(second).toBe('4.03');
    expect(first).toBe(oracleLineProduct('1.15', '3.50'));
    expect(second).toBe(oracleLineProduct('2.50', '1.61'));
  });

  it('C-06: agrees with the oracle across an adversarial grid', () => {
    const quantities = ['0.01', '0.05', '1.15', '2.50', '3.33'];
    const prices = ['0.05', '1.61', '3.50', '9.99', '0.33'];
    for (const quantity of quantities) {
      for (const price of prices) {
        const actual = canonical(multiply(parseMoney(quantity), parseMoney(price)));
        expect({ quantity, price, actual }).toEqual({ quantity, price, actual: oracleLineProduct(quantity, price) });
      }
    }
  });

  it('C-07: half-cent ties round half away from zero, symmetrically', () => {
    const positives: Array<[number, string]> = [
      [0.005, '0.01'], [1.005, '1.01'], [0.145, '0.15'], [2.675, '2.68'], [4.025, '4.03'],
    ];
    for (const [input, expected] of positives) {
      expect({ input, value: canonical(parseMoney(input)) }).toEqual({ input, value: expected });
      const negative = canonical(parseMoney(-input));
      // numeric symmetry with canonical zero handling
      expect({ input, symmetric: Number(negative) === -Number(expected) || (Number(negative) === 0 && Number(expected) === 0) })
        .toEqual({ input, symmetric: true });
    }
  });

  it('R-01: ten maximum numeric(15,2) amounts aggregate exactly', () => {
    const maximum = '9999999999999.99';
    expect(sumMoneyValues(Array(10).fill(maximum) as string[])).toBe('99999999999999.90');
  });

  it('R-01: accumulation is exact against an integer oracle', () => {
    const values = ['0.10', '0.20', '0.30', '9999999999999.99'];
    const total = sumMoneyValues(values);
    const centTotal = values.reduce((sum, v) => sum + BigInt(v.replace('.', '')), 0n);
    expect(total).toBe(roundIntegerToCents(centTotal, 100n));
  });

  it('R-05: malformed or non-finite values are refused, never coerced to zero', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(() => parseMoney(bad)).toThrow(MoneyIntegrityError);
    }
    for (const bad of ['', ' ', 'abc', '1e5', '1,00', '$1']) {
      expect(() => parseMoney(bad)).toThrow(MoneyIntegrityError);
    }
  });

  it('R-04: out-of-range amounts are refused with the correct error class', () => {
    expect(() => parseMoneyInput('10000000000000.00')).toThrow(MoneyInputError);
    expect(() => parseMoneyInput('9999999999999.99')).not.toThrow();
    expect(() => assertPersistable(parseMoney('10000000000000.00'), 'header')).toThrow(MoneyIntegrityError);
    expect(() => assertPersistable(parseMoney('9999999999999.99'), 'header')).not.toThrow();
  });

  it('emits canonical 2 dp strings and never exponential notation', () => {
    for (const value of ['0', '1', '1.5', '9999999999999.99', '-2.5']) {
      expect(canonical(parseMoney(value))).toMatch(/^-?\d+\.\d{2}$/);
    }
  });

  it('C-15: the discount is rounded once and the net is derived', () => {
    const price = parseMoney('0.03');
    const applied = round2(parseMoney('0.015'));
    const net = canonical(price.minus(applied));
    expect({ applied: canonical(applied), net, sum: sumMoneyValues([canonical(applied), net]) })
      .toEqual({ applied: '0.02', net: '0.01', sum: '0.03' });
    expect(canonical(applied)).toBe(oraclePercentageDiscount('0.03', '50'));
  });

  it('isolation: mutating the decimal.js globals does not change Finance arithmetic', () => {
    // Behavioural proof that the Finance context is a clone: a hostile global
    // precision/rounding change must not move a single cent here.
    const GlobalDecimal = require('decimal.js');
    const restore = { precision: GlobalDecimal.precision, rounding: GlobalDecimal.rounding };
    GlobalDecimal.set({ precision: 5, rounding: GlobalDecimal.ROUND_DOWN });
    try {
      expect(canonical(parseMoney('1.005'))).toBe('1.01');
      expect(canonical(multiply(parseMoney('1.15'), parseMoney('3.5')))).toBe('4.03');
      expect(sumMoneyValues(['9999999999999.99', '9999999999999.99'])).toBe('19999999999999.98');
    } finally {
      GlobalDecimal.set(restore);
    }
  });
});
