import {
  MONEY_SCALE, MoneyInputError, MoneyIntegrityError, assertClientPersistable, assertPersistable,
  canonical,
  multiply, outstandingBalance, parseMoney, parseMoneyInput, round2, subtract, sumMoneyValues,
} from './money';
import { CreditNotesService } from './services/credit-notes.service';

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

/**
 * Exact credit-note tax share in cents:
 * `creditGrossCents x invoiceTaxCents / invoiceGrossCents`, half away from zero,
 * using integer quotient and remainder. Mirrors the clamp at the extreme.
 */
function oracleCreditTax(gross: string, invoiceTax: string, invoiceTotal: string): string {
  const cents = (value: string): bigint => BigInt(value.replace('.', ''));
  const numerator = cents(gross) * cents(invoiceTax);
  const denominator = cents(invoiceTotal);
  if (denominator <= 0n || numerator <= 0n) return '0.00';
  const whole = numerator / denominator;
  const remainder = numerator % denominator;
  const rounded = remainder * 2n >= denominator ? whole + 1n : whole;
  const capped = rounded > cents(gross) ? cents(gross) : rounded;
  const digits = capped.toString().padStart(3, '0');
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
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

  it('R-04 (C2): client-attributable and server-side overflow keep separate classes', () => {
    // A submitted operand and a CLIENT-derived computed amount -> MoneyInputError (400).
    expect(() => parseMoneyInput('10000000000000.00')).toThrow(MoneyInputError);
    expect(() => assertClientPersistable(parseMoney('10000000000000.00'), 'line'))
      .toThrow(MoneyInputError);
    expect(() => assertClientPersistable(
      multiply(parseMoney('9999999999999.99'), parseMoney('9999999999999.99')), 'line'))
      .toThrow(MoneyInputError);
    // The exact bound remains acceptable in BOTH classes: no new restriction.
    expect(() => assertClientPersistable(parseMoney('9999999999999.99'), 'line')).not.toThrow();
    expect(() => assertPersistable(parseMoney('9999999999999.99'), 'line')).not.toThrow();
    // A SERVER-side computed amount keeps the integrity class (500).
    expect(() => assertPersistable(parseMoney('10000000000000.00'), 'header'))
      .toThrow(MoneyIntegrityError);
    // The classes stay distinct: a client refusal is never an integrity failure.
    expect(() => assertClientPersistable(parseMoney('10000000000000.00'), 'line'))
      .not.toThrow(MoneyIntegrityError);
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

  it('C1: authoritative Model A balance is exact (GAP-A/GAP-B)', () => {
    const exact = outstandingBalance('1234567890123.45', '1234567890123.44', '0.00');
    expect(exact).toBe('0.01');
    // Independent integer oracle for the same subtraction.
    const cents = (v: string) => BigInt(v.replace('.', ''));
    expect(exact).toBe(roundIntegerToCents(
      cents('1234567890123.45') - cents('1234567890123.44') - cents('0.00'),
      100n,
    ));
    // Floors at zero, and a legitimately absent aggregate is zero.
    expect(outstandingBalance('118.00', '40.00', '18.00')).toBe('60.00');
    expect(outstandingBalance('10.00', '20.00', '0.00')).toBe('0.00');
    expect(outstandingBalance('10.00', '0.00', '20.00')).toBe('0.00');
    expect(outstandingBalance('100.00', '0', '0')).toBe('100.00');
  });

  it('C1: malformed stored money is refused, never coerced to zero', () => {
    expect(() => outstandingBalance('not-money', '0.00', '0.00')).toThrow(MoneyIntegrityError);
  });

  it('C1: credit-note proportional allocation matches a quotient/remainder oracle', () => {
    const cases: Array<[string, string, string]> = [
      ['33.33', '18.00', '118.00'],
      ['18.00', '18.00', '118.00'],
      ['59.00', '18.00', '118.00'],
      ['10.00', '18.00', '118.00'],
      ['0.01', '0.50', '1.00'],
      ['1.00', '0.50', '1.00'],
      ['0.05', '0.03', '0.10'],
    ];
    for (const [gross, tax, total] of cases) {
      const split = CreditNotesService.splitCredit(gross, tax, total);
      const expected = oracleCreditTax(gross, tax, total);
      expect({ gross, tax, total, actual: split.tax }).toEqual({ gross, tax, total, actual: expected });
      // gross = net + tax must hold exactly.
      expect(sumMoneyValues([split.net, split.tax])).toBe(canonical(parseMoney(gross)));
    }
  });

  it('C1: refundable and creditable differences are exact', () => {
    expect(canonical(subtract(parseMoney('1234567890123.45'), parseMoney('1234567890123.44')))).toBe('0.01');
    expect(canonical(subtract(parseMoney('100.00'), parseMoney('100.00')))).toBe('0.00');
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
