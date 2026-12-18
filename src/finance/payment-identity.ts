import { Payment } from './entities/payment.entity';

/**
 * WP-04C1A — payment operation identity.
 *
 * ## Why this module exists
 *
 * `FINANCE_PAYMENTS.idempotency_key` is the duplicate-payment guard, but until C1A the
 * key was the *only* thing a replay compared. Any second request presenting the same
 * key received the first payment back — whatever amount, method, reference or date it
 * asked for. That is a silent "your different payment succeeded" response, which is
 * worse than a failure.
 *
 * C1A records **what the key was created for** (`request_binding`, versioned) and
 * **which trusted writer created it** (`operation_kind`), so a replay can be decided
 * instead of assumed.
 *
 * ## The three outcomes
 *
 * - **replay** (PI-07): the request is equivalent to the stored one. Return the stored
 *   payment with the ordinary 201, zero writes, zero events — including after the
 *   payment has settled.
 * - **conflict** (PI-04…PI-06, PI-08, PI-12): the request is provably *different*, or
 *   provably *unverifiable*. Both are refused with the generic 409, which never writes
 *   and never reveals the stored values.
 * - unverifiable covers PI-13 exactly: a historical row is `operation_kind='unknown'` or
 *   carries no binding, so its request meaning was never recorded and must not be
 *   guessed. Unknown identity stays unresolved rather than being reconstructed.
 *
 * ## What this module deliberately does NOT do
 *
 * No I/O, no database access, no permission logic, no provider calls. It also records
 * **no currency**: a payment has no currency column (CUR-02) and inherits its
 * denomination through `invoice_id`, so pinning the invoice pins the currency (CUR-04).
 * A stored currency field would be a second, disagreeable source of truth.
 */

/** Trusted writer classification of a payment operation (PI-02). */
export const PAYMENT_OPERATION_KIND = {
  /** Historical row: the writer that produced it never recorded a classification. */
  UNKNOWN: 'unknown',
  /** A front-desk recording (`POST /v1/invoices/{id}/payments`). */
  MANUAL: 'manual',
  /** A membership renewal collection written by the renewal worker. */
  RENEWAL: 'renewal',
} as const;

export type PaymentOperationKind =
  (typeof PAYMENT_OPERATION_KIND)[keyof typeof PAYMENT_OPERATION_KIND];

/** Classification values an existing row may carry. */
export const PAYMENT_OPERATION_KINDS: readonly PaymentOperationKind[] = Object.values(
  PAYMENT_OPERATION_KIND,
);

/** Kinds a trusted writer may stamp on a NEW row (PI-02: never `unknown`). */
export type TrustedOperationKind = Exclude<PaymentOperationKind, 'unknown'>;

/** Version of the request binding written by this module (PI-03). */
export const REQUEST_BINDING_VERSION = 1;

/** Prefix reserved for renewal collections (PI-12). */
export const RENEWAL_KEY_PREFIX = 'membership-renewal:';

/** Prefix generated for a manual recording whose request had no key (PI-11). */
export const MANUAL_KEY_PREFIX = 'manual:';

/**
 * The persisted request meaning of one operation (binding version 1).
 *
 * Every field is compared on replay. Adding a field is a version bump, not an in-place
 * change: a stored version the code does not know is a conflict, never a best-effort
 * match (PI-03 "reject malformed or unknown binding versions").
 */
export interface PaymentRequestBindingV1 {
  version: typeof REQUEST_BINDING_VERSION;
  organization_id: string;
  kind: TrustedOperationKind;
  invoice_id: string;
  member_id: string;
  /** `money.canonical` form: `-?\d+\.\d{2}` (PI-04, unchanged precision). */
  amount_canonical: string;
  payment_method: string;
  /** `false` when the request omitted the reference (or sent an explicit null). */
  reference_present: boolean;
  reference_value: string | null;
  /** `server` = the writer defaulted the timestamp; `explicit` = the client sent one. */
  date_mode: 'server' | 'explicit';
  /** Resolved instant, ISO-8601, for `explicit` intent only. */
  date_instant: string | null;
  /** The client's original lexical form, kept for evidence (PI-06 reporting). */
  date_supplied: string | null;
}

/**
 * The authoritative facts of one request, as resolved by the trusted writer before any
 * binding is written. `undefined` means "the caller did not supply this", which is
 * materially different from an explicit `null` for the reference (PI-05) and from an
 * explicit timestamp for the date intent (PI-06).
 */
export interface PaymentRequestFacts {
  organizationId: string;
  kind: TrustedOperationKind;
  invoiceId: string;
  memberId: string;
  amountCanonical: string;
  paymentMethod: string;
  reference?: string | null;
  paymentDateInput?: string | null;
  paymentDate: Date;
}

/** The part of a stored payment row the decision needs. */
export interface StoredOperationIdentity {
  operation_kind: string;
  request_binding: unknown;
  request_binding_version: number | null;
}

export type ReplayVerdict =
  | { outcome: 'replay' }
  | { outcome: 'conflict'; reason: ReplayConflictReason };

export type ReplayConflictReason =
  | 'unverifiable_kind'
  | 'unverifiable_binding'
  | 'kind_mismatch'
  | 'organization_mismatch'
  | 'invoice_mismatch'
  | 'amount_mismatch'
  | 'method_mismatch'
  | 'reference_mismatch'
  | 'date_intent_mismatch';

/**
 * Normalize a client-supplied key (PI-11).
 *
 * Exactly the behaviour that already existed — trim, case preserved, no folding, no
 * re-generation — expressed once so the writer and the tests share one rule. `undefined`,
 * `null` and an all-whitespace string all normalize to `undefined`, which means "create a
 * fresh identity", never "reuse the empty key".
 */
export function normalizeIdempotencyKey(raw?: string | null): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/** Build the versioned binding for a new operation (PI-03). */
export function buildRequestBinding(facts: PaymentRequestFacts): PaymentRequestBindingV1 {
  // PI-05: an omitted reference and an explicit null reference are the same fact — "no
  // reference supplied" — and replay-match each other. Supplied text is preserved byte
  // for byte (never trimmed, never case-folded).
  const referencePresent = facts.reference !== undefined && facts.reference !== null;
  const explicitDate = facts.paymentDateInput !== undefined && facts.paymentDateInput !== null;
  return {
    version: REQUEST_BINDING_VERSION,
    organization_id: facts.organizationId,
    kind: facts.kind,
    invoice_id: facts.invoiceId,
    member_id: facts.memberId,
    amount_canonical: facts.amountCanonical,
    payment_method: facts.paymentMethod,
    reference_present: referencePresent,
    reference_value: referencePresent ? (facts.reference as string) : null,
    date_mode: explicitDate ? 'explicit' : 'server',
    date_instant: explicitDate ? facts.paymentDate.toISOString() : null,
    date_supplied: explicitDate ? (facts.paymentDateInput as string) : null,
  };
}

/**
 * Parse a stored binding, or return `null` when it cannot be trusted.
 *
 * Strict on purpose: an unknown version, a missing field, a wrong type or an untrusted
 * kind all yield `null`, and the caller turns that into a conflict. A permissive parser
 * here would silently downgrade the guarantee back to "same key wins".
 */
export function parseRequestBinding(raw: unknown): PaymentRequestBindingV1 | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  if (value.version !== REQUEST_BINDING_VERSION) return null;
  const stringFields = [
    'organization_id',
    'invoice_id',
    'member_id',
    'amount_canonical',
    'payment_method',
  ] as const;
  for (const field of stringFields) {
    if (typeof value[field] !== 'string' || (value[field] as string).length === 0) return null;
  }
  if (value.kind !== PAYMENT_OPERATION_KIND.MANUAL && value.kind !== PAYMENT_OPERATION_KIND.RENEWAL) {
    return null;
  }
  if (typeof value.reference_present !== 'boolean') return null;
  if (value.reference_present) {
    if (typeof value.reference_value !== 'string') return null;
  } else if (value.reference_value !== null) {
    return null;
  }
  if (value.date_mode !== 'server' && value.date_mode !== 'explicit') return null;
  if (value.date_mode === 'explicit') {
    if (typeof value.date_instant !== 'string') return null;
  } else if (value.date_instant !== null || value.date_supplied !== null) {
    return null;
  }
  if (value.date_supplied !== null && typeof value.date_supplied !== 'string') return null;
  return value as unknown as PaymentRequestBindingV1;
}

/**
 * Decide what a same-key request means against the stored row (PI-04…PI-08, PI-12, PI-13).
 *
 * Called under the invoice row lock, after authorization. Pure: it reads two values and
 * returns a verdict, so every row of the decision table is unit-testable without a
 * database.
 */
export function classifyReplay(
  existing: StoredOperationIdentity,
  facts: PaymentRequestFacts,
): ReplayVerdict {
  // PI-13 / PI-02: a row whose writer never recorded a classification cannot be proven
  // to be this request. Refuse; do not guess provenance.
  if (existing.operation_kind !== PAYMENT_OPERATION_KIND.MANUAL &&
      existing.operation_kind !== PAYMENT_OPERATION_KIND.RENEWAL) {
    return { outcome: 'conflict', reason: 'unverifiable_kind' };
  }
  // PI-02 / PI-12: the renewal namespace is reserved. A manual request may not adopt a
  // renewal operation and a renewal may not adopt a manual one.
  if (existing.operation_kind !== facts.kind) {
    return { outcome: 'conflict', reason: 'kind_mismatch' };
  }
  // PI-03: unparseable, unknown-version or internally inconsistent bindings are
  // unverifiable, never "close enough".
  if (existing.request_binding_version !== REQUEST_BINDING_VERSION) {
    return { outcome: 'conflict', reason: 'unverifiable_binding' };
  }
  const binding = parseRequestBinding(existing.request_binding);
  if (!binding) {
    return { outcome: 'conflict', reason: 'unverifiable_binding' };
  }
  if (binding.organization_id !== facts.organizationId) {
    return { outcome: 'conflict', reason: 'organization_mismatch' };
  }
  if (binding.invoice_id !== facts.invoiceId) {
    return { outcome: 'conflict', reason: 'invoice_mismatch' };
  }
  // PI-04: the persisted canonical amount, compared as the canonical string. The
  // precision and rounding rules stay the money module's and are not re-implemented.
  if (binding.amount_canonical !== facts.amountCanonical) {
    return { outcome: 'conflict', reason: 'amount_mismatch' };
  }
  if (binding.payment_method !== facts.paymentMethod) {
    return { outcome: 'conflict', reason: 'method_mismatch' };
  }
  // PI-05: presence and exact text both participate.
  const referencePresent = facts.reference !== undefined && facts.reference !== null;
  if (binding.reference_present !== referencePresent) {
    return { outcome: 'conflict', reason: 'reference_mismatch' };
  }
  if (referencePresent && binding.reference_value !== facts.reference) {
    return { outcome: 'conflict', reason: 'reference_mismatch' };
  }
  // PI-06: intent first — a server-default time is not the same request as an explicit
  // one — then the resolved instant for explicit intent. The lexical form is not
  // compared, so two spellings of the same instant replay correctly.
  const explicitDate = facts.paymentDateInput !== undefined && facts.paymentDateInput !== null;
  if (binding.date_mode !== (explicitDate ? 'explicit' : 'server')) {
    return { outcome: 'conflict', reason: 'date_intent_mismatch' };
  }
  if (explicitDate && binding.date_instant !== facts.paymentDate.toISOString()) {
    return { outcome: 'conflict', reason: 'date_intent_mismatch' };
  }
  return { outcome: 'replay' };
}

/**
 * PI-14 — manual recordings are excluded from charging.
 *
 * A manual recording is money that has already changed hands; it is written `succeeded`
 * and must never be handed to a provider. This predicate exists so the gateway boundary
 * states that rule explicitly rather than relying on the status check that happens to
 * make it true today.
 */
export function isChargeableOperationKind(kind: string): boolean {
  return kind !== PAYMENT_OPERATION_KIND.MANUAL;
}

/** Narrow a payment row to the decision input. */
export function storedIdentityOf(payment: Payment): StoredOperationIdentity {
  return {
    operation_kind: payment.operation_kind,
    request_binding: payment.request_binding,
    request_binding_version: payment.request_binding_version ?? null,
  };
}

