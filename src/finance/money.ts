import Decimal from 'decimal.js';

/**
 * Exact Finance money arithmetic (WP-04C2-P1, CUR-05/CUR-12).
 *
 * WHY THIS EXISTS
 * ---------------
 * Finance previously did every monetary calculation in binary floating point
 * behind `toMoney()` (`Math.round(x * 100) / 100`). That is representation
 * dependent: `1.15 x 3.50` and `2.50 x 1.61` are the same exact decimal product
 * (4.025) yet persisted as 4.02 and 4.03 respectively. This module is the one
 * place money is parsed, calculated and rendered, using an exact decimal
 * representation with a single declared rounding boundary.
 *
 * The decimal context is a CLONE. Nothing here may mutate `Decimal.set(...)`,
 * so no other module can change Finance rounding by configuring the library
 * globals.
 */

/** Persisted and reported monetary scale. */
export const MONEY_SCALE = 2;

/** Maximum magnitude that fits `numeric(15,2)`. */
export const MAX_PERSISTED_MONEY = '9999999999999.99';

const MAX_PERSISTED = new Decimal(MAX_PERSISTED_MONEY);
const HUNDRED = new Decimal(100);

/**
 * Working precision is derived, not guessed: the widest supported intermediate
 * is a 13-digit quantity times a 13-digit unit price (26 integer digits) plus
 * their 2+2 fraction digits = 30 significant digits, and every division
 * (tax, inclusive tax, credit-note pro-rata) is non-terminating. 40 leaves at
 * least 10 guard digits, so the single boundary quantisation below is decided
 * by the true value rather than by intermediate truncation.
 */
const D = Decimal.clone({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
  toExpNeg: -40,
  toExpPos: 40,
});

export type Money = Decimal;

/** Client-attributable monetary input problem (maps to HTTP 400). */
export class MoneyInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MoneyInputError';
  }
}

/** Internal monetary integrity failure (never a 400; must be loud). */
export class MoneyIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MoneyIntegrityError';
  }
}

const DECIMAL_LITERAL = /^-?\d+(?:\.\d+)?$/;

/**
 * Parse an exact money value.
 *
 * Strings are parsed directly, so a value read from PostgreSQL or supplied as a
 * decimal string is exact. A JavaScript `number` cannot be recovered exactly,
 * so it is parsed through its SHORTEST ROUND-TRIP decimal form
 * (`String(0.1 + 0.2)` is `"0.30000000000000004"`, not `"0.3"`). For the 2 dp
 * business inputs the API accepts this reproduces the submitted figure; for an
 * artefact of binary arithmetic it does not, which is why such a value is
 * rejected rather than silently rounded.
 */
export function parseMoney(value: number | string, field = 'amount'): Money {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '' || !DECIMAL_LITERAL.test(trimmed)) {
      throw new MoneyIntegrityError(`${field} is not a decimal monetary value`);
    }
    return new D(trimmed);
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new MoneyIntegrityError(`${field} is not a finite number`);
  }
  return new D(String(value));
}

/** Parse a caller-supplied amount, reporting failures as client input errors. */
export function parseMoneyInput(value: number | string, field = 'amount'): Money {
  try {
    const parsed = parseMoney(value, field);
    if (parsed.abs().greaterThan(MAX_PERSISTED)) {
      throw new MoneyInputError(`${field} exceeds the maximum supported amount`);
    }
    return parsed;
  } catch (error) {
    if (error instanceof MoneyInputError) throw error;
    throw new MoneyInputError(`${field} must be a finite decimal amount`);
  }
}

/** Round once, half away from zero, to the persisted scale. */
export function round2(value: Money): Money {
  return value.toDecimalPlaces(MONEY_SCALE, Decimal.ROUND_HALF_UP);
}

/** Exact canonical money string (`-?\d+\.\d{2}`), never exponential notation. */
export function canonical(value: Money): string {
  if (!value.isFinite()) throw new MoneyIntegrityError('monetary value is not finite');
  return round2(value).toFixed(MONEY_SCALE);
}

/** Exact sum, rounded once at the boundary. */
export function sumMoneyValues(values: Array<number | string | Money>, field = 'amount'): string {
  let total = new D(0);
  for (const value of values) {
    if (value === null || value === undefined || value === '') continue;
    total = total.plus(parseMoney(value as number | string, field));
  }
  return canonical(total);
}

export const multiply = (a: Money, b: Money): Money => a.times(b);
export const subtract = (a: Money, b: Money): Money => a.minus(b);
export const lessThanOrEqual = (a: Money, b: Money): boolean => a.lessThanOrEqualTo(b);
export const lessThan = (a: Money, b: Money): boolean => a.lessThan(b);
export const greaterThan = (a: Money, b: Money): boolean => a.greaterThan(b);
export const minimum = (a: Money, b: Money): Money => D.min(a, b);
export const maximum = (a: Money, b: Money): Money => D.max(a, b);
export const hundred = (): Money => new D(HUNDRED);
export const zero = (): Money => new D(0);

/**
 * THE authoritative Model A balance: `max(0, total − paid − credited)`.
 *
 * WP-04C2-P1-C1 (GAP-A/GAP-B): this used to exist twice — once in
 * `InvoicesService.outstanding()` and once, duplicated, in `DunningService` — and
 * both computed it as `Number(total) - Number(paid) - Number(credited)`, i.e. in
 * binary floating point, before rounding. Rounding a float subtraction is not an
 * exact calculation, so the subtraction itself now uses exact decimals and there
 * is exactly one implementation of the formula in the module.
 *
 * An absent aggregate row is passed by callers as the SQL `COALESCE(...,0)`
 * string; a malformed stored value is NOT coerced here — `parseMoney` rejects it,
 * because silently treating corrupt money as zero would hide a data defect.
 */
export function outstandingBalance(total: string, paid: string, credited: string): string {
  const floor = new D(0);
  const remaining = parseMoney(total, 'invoice total')
    .minus(parseMoney(paid, 'paid total'))
    .minus(parseMoney(credited, 'credited total'));
  return canonical(lessThanOrEqual(remaining, floor) ? floor : remaining);
}

/** Refuse a computed amount that cannot be persisted. */
export function assertPersistable(value: Money, field: string): void {
  if (!value.isFinite()) throw new MoneyIntegrityError(`${field} is not finite`);
  if (value.abs().greaterThan(MAX_PERSISTED)) {
    throw new MoneyIntegrityError(`${field} exceeds the numeric(15,2) storage bound`);
  }
}

/**
 * Refuse a CLIENT-attributable computed amount that cannot be persisted.
 *
 * Same storage bound as {@link assertPersistable}, but the failure is reported as
 * client input (`MoneyInputError`, which the Finance invoice path maps to HTTP
 * 400) because the amount exceeds `numeric(15,2)` solely because of the operands
 * the caller supplied in this request.
 *
 * This is NOT a general reclassification: `assertPersistable` stays the backstop
 * for every other computed amount — invalid stored financial data, internal
 * invariant violations and unexpected calculation failures remain
 * `MoneyIntegrityError` (HTTP 500). See R-04 (WP-04C2-P1-C2).
 */
export function assertClientPersistable(value: Money, field: string): void {
  if (!value.isFinite()) {
    throw new MoneyInputError(`${field} must be a finite decimal amount`);
  }
  if (value.abs().greaterThan(MAX_PERSISTED)) {
    throw new MoneyInputError(`${field} exceeds the maximum supported amount`);
  }
}
