import { MoneyIntegrityError, parseMoney } from './money';

/**
 * WP-04C2-P4 — provider-facing currency capability and exact amount conversion.
 *
 * WHY THIS EXISTS
 * ---------------
 * The Stripe adapter used to build every charge from two constants:
 * `currency: 'usd'` and `Math.round(Number(payment.amount) * 100)`. Both are
 * defects against CUR-04: the denomination was not derived from the immutable
 * transaction, and the amount was computed through binary floating point with a
 * fixed factor and no bound. This module is the ONE place a provider amount is
 * derived from an exact decimal, and the ONE place a provider currency capability
 * is decided.
 *
 * It is a *narrow extension* of the accepted P1 arithmetic module
 * (`src/finance/money.ts`): it imports `parseMoney` and its integrity error and
 * introduces no second rounding boundary, no second representation of money and
 * no second source of currency truth. `money.ts` remains the module that owns
 * canonical monetary arithmetic; this one owns only the projection of a canonical
 * amount onto a provider's integer minor units.
 *
 * WHAT IT DOES NOT DO
 * -------------------
 * No FX, no currency conversion, no redenomination (CUR-01); no zero-decimal
 * expansion (CUR-11 defers JPY and nothing here admits an exponent other than the
 * two-decimal currencies below); no rounding, truncation or `toFixed` on a
 * provider amount; no fallback, default or "assume USD"; no coercion of a
 * malformed value to zero. An amount that cannot be represented exactly, or a
 * currency whose capability is not established, is REFUSED.
 */

/**
 * Minor-unit exponent per currency this deployment may send to the provider.
 *
 * The scope is CUR-11's approved target list — INR, USD, EUR, GBP, CAD, AUD and
 * AED — and all seven are two-decimal under ISO 4217. Stripe documents the same
 * rule generally: "Currencies are two-decimal currencies unless otherwise
 * specified", with an exception list for zero- and three-decimal currencies.
 *
 * JPY is deliberately ABSENT even though the plan DTO allowlist still admits it:
 * CUR-11 defers JPY financial acceptance until zero-decimal precision is
 * separately verified, and P4 adds no zero-decimal expansion. Being absent means
 * a JPY payment is refused rather than charged with a x100 amount, which is what
 * the pre-P4 code did. Any other code is likewise absent, so an unestablished
 * capability is a refusal and never a guessed exponent.
 */
export const PROVIDER_MINOR_UNIT_EXPONENTS: Readonly<Record<string, number>> = Object.freeze({
  INR: 2,
  USD: 2,
  EUR: 2,
  GBP: 2,
  CAD: 2,
  AUD: 2,
  AED: 2,
});

/**
 * Highest amount, in minor units, this module will hand to the provider.
 *
 * Retrieved from the authoritative provider documentation on 2026-12-08
 * (`docs.stripe.com/currencies`, `docs.stripe.com/api/payment_intents/create`):
 * "The amount value supports up to eight digits (e.g., a value of 99999999 for a
 * USD charge of $999,999.99)", and for non-card payment methods "8 digits for all
 * other currencies, for a maximum charge of 999,999.99 (`99999999`)". Card
 * networks admit more digits for some currencies; the narrower documented bound is
 * used so this gate can never refuse a value the provider would have accepted.
 */
export const PROVIDER_MAX_MINOR_UNITS = 99_999_999;

/** Closed set of local refusal reasons. Never a provider decline. */
export const PROVIDER_REFUSAL_CODES = {
  /** The transaction's currency is unknown, or is not a currency this provider may be sent. */
  CURRENCY_UNSUPPORTED: 'PROVIDER_CURRENCY_UNSUPPORTED',
  /** The stored amount is not a finite decimal - never coerced to zero. */
  AMOUNT_MALFORMED: 'PROVIDER_AMOUNT_MALFORMED',
  /** Zero or negative: a provider charge of a non-positive amount is not a valid operation. */
  AMOUNT_NOT_POSITIVE: 'PROVIDER_AMOUNT_NOT_POSITIVE',
  /** More precision than the currency's smallest unit - refused, never rounded. */
  AMOUNT_INEXACT_SCALE: 'PROVIDER_AMOUNT_INEXACT_SCALE',
  /** Above the provider's documented ceiling. */
  AMOUNT_EXCEEDS_MAXIMUM: 'PROVIDER_AMOUNT_EXCEEDS_MAXIMUM',
  /** The value handed to the SDK would not survive JavaScript integer serialization. */
  AMOUNT_UNSAFE_INTEGER: 'PROVIDER_AMOUNT_UNSAFE_INTEGER',
} as const;

export type ProviderRefusalCode =
  (typeof PROVIDER_REFUSAL_CODES)[keyof typeof PROVIDER_REFUSAL_CODES];

/**
 * A provider request this deployment refuses to construct.
 *
 * Deliberately an error rather than an outcome: it is a *local* decision, it must
 * never be reported as a provider decline, and it must abort request construction
 * before any parameter object exists. Callers translate it into their own outcome
 * vocabulary (the adapter maps it to a `PaymentAttemptOutcome` with
 * `gatewayStatus: 'not_attempted'`).
 */
export class ProviderRequestRefusal extends Error {
  readonly code: ProviderRefusalCode;

  constructor(code: ProviderRefusalCode, message: string) {
    super(message);
    this.name = 'ProviderRequestRefusal';
    this.code = code;
  }
}

/** True when `error` is a local provider-request refusal. */
export function isProviderRequestRefusal(error: unknown): error is ProviderRequestRefusal {
  return error instanceof ProviderRequestRefusal;
}

/** Human-readable form of a possibly-absent currency, for refusal messages only. */
function displayCurrency(currency: string | null | undefined): string {
  if (currency === null || currency === undefined) return 'unknown';
  const trimmed = String(currency).trim();
  return trimmed === '' ? 'unknown' : `'${trimmed}'`;
}

/**
 * Resolve a currency to its capability entry, or refuse.
 *
 * One place decides eligibility, so the amount path and the code path can never
 * disagree about which currencies are provider-eligible.
 */
function eligibleCurrency(currency: string | null | undefined): { code: string; exponent: number } {
  const code = typeof currency === 'string' ? currency.trim().toUpperCase() : '';
  if (!Object.prototype.hasOwnProperty.call(PROVIDER_MINOR_UNIT_EXPONENTS, code)) {
    throw new ProviderRequestRefusal(
      PROVIDER_REFUSAL_CODES.CURRENCY_UNSUPPORTED,
      `The payment currency ${displayCurrency(currency)} cannot be sent to the payment provider; ` +
        `only ${Object.keys(PROVIDER_MINOR_UNIT_EXPONENTS).join(', ')} are supported.`,
    );
  }
  return { code, exponent: PROVIDER_MINOR_UNIT_EXPONENTS[code] };
}

/**
 * The provider's currency parameter: a validated, lowercase ISO-4217 code.
 *
 * The provider documents that the three-letter code must be lowercase. Validating
 * here as well as in {@link toProviderMinorUnits} keeps the request body
 * internally consistent if a caller ever asks for the code alone.
 */
export function providerCurrencyCode(currency: string | null | undefined): string {
  return eligibleCurrency(currency).code.toLowerCase();
}

/**
 * Exact conversion from the canonical monetary amount to the provider's integer
 * minor units.
 *
 * Steps, in order — the order is the specification:
 *
 *  1. currency capability (refuse anything not eligible);
 *  2. exact decimal parse through the P1 module (malformed or non-finite is
 *     refused, never turned into 0);
 *  3. exact scaling by `10^exponent` — a decimal-point shift, not a float
 *     multiply, and never a rounding boundary;
 *  4. refuse a non-integer result (no silent rounding or truncation);
 *  5. refuse a non-positive result (no zero-value provider request);
 *  6. refuse anything above the provider's documented ceiling;
 *  7. assert safe-integer serialization on the value actually returned.
 */
export function toProviderMinorUnits(
  amount: number | string,
  currency: string | null | undefined,
): number {
  const { code, exponent } = eligibleCurrency(currency);

  let parsed;
  try {
    parsed = parseMoney(amount, 'payment amount');
  } catch (error) {
    if (error instanceof MoneyIntegrityError) {
      throw new ProviderRequestRefusal(
        PROVIDER_REFUSAL_CODES.AMOUNT_MALFORMED,
        `The payment amount cannot be sent to the payment provider: ${error.message}.`,
      );
    }
    throw error;
  }

  // Exact decimal-point shift. A string factor keeps the operation inside the P1
  // clone's own context: no float is involved at any point.
  const scaled = parsed.times(`1${'0'.repeat(exponent)}`);

  if (!scaled.isInteger()) {
    throw new ProviderRequestRefusal(
      PROVIDER_REFUSAL_CODES.AMOUNT_INEXACT_SCALE,
      `The payment amount cannot be represented in the provider's smallest unit for ${code} ` +
        'without rounding it.',
    );
  }

  if (scaled.lessThanOrEqualTo(0)) {
    throw new ProviderRequestRefusal(
      PROVIDER_REFUSAL_CODES.AMOUNT_NOT_POSITIVE,
      `The payment amount ${scaled.toFixed(0)} (minor units of ${code}) is not positive; ` +
        'a provider charge requires a positive amount.',
    );
  }

  if (scaled.greaterThan(String(PROVIDER_MAX_MINOR_UNITS))) {
    throw new ProviderRequestRefusal(
      PROVIDER_REFUSAL_CODES.AMOUNT_EXCEEDS_MAXIMUM,
      `The payment amount ${scaled.toFixed(0)} (minor units of ${code}) exceeds the provider's ` +
        `documented maximum of ${PROVIDER_MAX_MINOR_UNITS}.`,
    );
  }

  const minorUnits = scaled.toNumber();
  if (!Number.isSafeInteger(minorUnits)) {
    throw new ProviderRequestRefusal(
      PROVIDER_REFUSAL_CODES.AMOUNT_UNSAFE_INTEGER,
      `The payment amount (minor units of ${code}) cannot be serialized as a JavaScript integer ` +
        'without loss.',
    );
  }

  return minorUnits;
}

