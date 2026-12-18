import {
  MANUAL_KEY_PREFIX,
  PAYMENT_OPERATION_KIND,
  PaymentRequestFacts,
  REQUEST_BINDING_VERSION,
  StoredOperationIdentity,
  buildRequestBinding,
  classifyReplay,
  isChargeableOperationKind,
  normalizeIdempotencyKey,
  parseRequestBinding,
} from './payment-identity';

/**
 * WP-04C1A — hermetic corpus for the payment-identity decision rule.
 *
 * These tests never touch a database or a provider. They exist because the replay rule is
 * the thing that decides whether a second financial request is a retry or a different
 * request, and every branch of that decision is a claim the DB-gated corpus would only
 * reach slowly and incompletely.
 *
 * The four properties under test:
 *
 *   1. **Only an equivalent request replays.** Every difference the writer recorded —
 *      kind, invoice, amount, method, reference, date intent — produces a conflict.
 *   2. **Unverifiable is a conflict, not a replay.** A historical (`unknown`) row, a
 *      missing binding, an unknown version or a malformed document is refused.
 *   3. **Equivalence is semantic where it should be.** Two spellings of one instant
 *      replay; an omitted and a null reference replay; a trim difference does not.
 *   4. **The renewal namespace is reserved.** A manual and a renewal operation never
 *      adopt each other.
 */
const ORG = '11111111-1111-4111-8111-111111111111';
const OTHER_ORG = '22222222-2222-4222-8222-222222222222';
const INVOICE = '33333333-3333-4333-8333-333333333333';
const OTHER_INVOICE = '44444444-4444-4444-8444-444444444444';
const MEMBER = '55555555-5555-4555-8555-555555555555';

const facts = (over: Partial<PaymentRequestFacts> = {}): PaymentRequestFacts => ({
  organizationId: ORG,
  kind: PAYMENT_OPERATION_KIND.MANUAL,
  invoiceId: INVOICE,
  memberId: MEMBER,
  amountCanonical: '100.00',
  paymentMethod: 'cash',
  paymentDate: new Date('2026-12-09T10:00:00.000Z'),
  ...over,
});

const stored = (
  over: Partial<StoredOperationIdentity> = {},
  builtFrom: PaymentRequestFacts = facts(),
): StoredOperationIdentity => ({
  operation_kind: PAYMENT_OPERATION_KIND.MANUAL,
  request_binding: buildRequestBinding(builtFrom),
  request_binding_version: REQUEST_BINDING_VERSION,
  ...over,
});

describe('WP-04C1A payment identity', () => {
  describe('normalizeIdempotencyKey (PI-11)', () => {
    it('trims and preserves case — no folding, no re-generation', () => {
      expect(normalizeIdempotencyKey('  Desk-Key-1  ')).toBe('Desk-Key-1');
      expect(normalizeIdempotencyKey('Desk-Key-1')).toBe('Desk-Key-1');
      expect(normalizeIdempotencyKey('desk-key-1')).toBe('desk-key-1');
    });

    it('treats absent, null and blank as "create a fresh identity"', () => {
      expect(normalizeIdempotencyKey(undefined)).toBeUndefined();
      expect(normalizeIdempotencyKey(null)).toBeUndefined();
      expect(normalizeIdempotencyKey('')).toBeUndefined();
      expect(normalizeIdempotencyKey('   ')).toBeUndefined();
    });
  });

  describe('buildRequestBinding (PI-03/PI-05/PI-06)', () => {
    it('records server date intent when the caller supplied no timestamp', () => {
      const binding = buildRequestBinding(facts());
      expect(binding).toMatchObject({
        version: 1,
        organization_id: ORG,
        kind: 'manual',
        invoice_id: INVOICE,
        member_id: MEMBER,
        amount_canonical: '100.00',
        payment_method: 'cash',
        reference_present: false,
        reference_value: null,
        date_mode: 'server',
        date_instant: null,
        date_supplied: null,
      });
    });

    it('records explicit date intent with both the resolved instant and the lexical form', () => {
      const binding = buildRequestBinding(
        facts({ paymentDateInput: '2026-12-09T10:00:00Z' }),
      );
      expect(binding.date_mode).toBe('explicit');
      expect(binding.date_instant).toBe('2026-12-09T10:00:00.000Z');
      expect(binding.date_supplied).toBe('2026-12-09T10:00:00Z');
    });

    it('treats an omitted and a null reference identically, and preserves supplied text exactly', () => {
      expect(buildRequestBinding(facts()).reference_present).toBe(false);
      expect(buildRequestBinding(facts({ reference: null })).reference_present).toBe(false);
      const supplied = buildRequestBinding(facts({ reference: ' TXN 001 ' }));
      expect(supplied.reference_present).toBe(true);
      expect(supplied.reference_value).toBe(' TXN 001 ');
    });
  });
});

describe('parseRequestBinding (PI-03)', () => {
  const valid = () => buildRequestBinding(facts());

  it('accepts a binding this module wrote', () => {
    expect(parseRequestBinding(valid())).toEqual(valid());
  });

  it.each([
    ['not an object', 'binding'],
    ['an array', [valid()]],
    ['null', null],
    ['an unknown version', { ...valid(), version: 2 }],
    ['a missing organization', { ...valid(), organization_id: undefined }],
    ['an empty invoice id', { ...valid(), invoice_id: '' }],
    ['an untrusted kind', { ...valid(), kind: 'unknown' }],
    ['a non-boolean reference flag', { ...valid(), reference_present: 'yes' }],
    ['a present reference with no text', { ...valid(), reference_present: true, reference_value: null }],
    ['an absent reference with text', { ...valid(), reference_value: 'TXN' }],
    ['an unknown date mode', { ...valid(), date_mode: 'maybe' }],
    ['explicit intent with no instant', { ...valid(), date_mode: 'explicit', date_instant: null }],
    ['server intent carrying an instant', { ...valid(), date_instant: '2026-12-09T10:00:00.000Z' }],
  ])('rejects %s', (_label, raw) => {
    expect(parseRequestBinding(raw)).toBeNull();
  });
});

describe('classifyReplay (PI-04…PI-08, PI-12, PI-13)', () => {
  it('replays an equivalent request', () => {
    expect(classifyReplay(stored(), facts())).toEqual({ outcome: 'replay' });
  });

  it.each([
    ['unknown', 'unverifiable_kind'],
    ['', 'unverifiable_kind'],
    ['gateway', 'unverifiable_kind'],
  ])('refuses a historical row classified %p', (kind, reason) => {
    expect(classifyReplay(stored({ operation_kind: kind }), facts())).toEqual({
      outcome: 'conflict',
      reason,
    });
  });

  it('refuses a trusted row of the other kind (renewal namespace is reserved)', () => {
    expect(
      classifyReplay(stored({ operation_kind: PAYMENT_OPERATION_KIND.RENEWAL }), facts()),
    ).toEqual({ outcome: 'conflict', reason: 'kind_mismatch' });
  });

  it.each([
    ['a null version', { request_binding_version: null }],
    ['a version the code does not know', { request_binding_version: 2 }],
    ['a missing binding', { request_binding: null }],
    ['a malformed binding', { request_binding: { version: 1 } }],
  ])('refuses %s as unverifiable', (_label, over) => {
    expect(classifyReplay(stored(over as Partial<StoredOperationIdentity>), facts())).toEqual({
      outcome: 'conflict',
      reason: 'unverifiable_binding',
    });
  });
});


describe('classifyReplay — recorded differences', () => {
  it('refuses a binding written for another organization', () => {
    const foreign = facts({ organizationId: OTHER_ORG });
    expect(classifyReplay(stored({}, foreign), facts())).toEqual({
      outcome: 'conflict',
      reason: 'organization_mismatch',
    });
  });

  it('refuses a binding written for another invoice — which is also another currency', () => {
    const otherInvoice = facts({ invoiceId: OTHER_INVOICE });
    expect(classifyReplay(stored({}, otherInvoice), facts())).toEqual({
      outcome: 'conflict',
      reason: 'invoice_mismatch',
    });
  });

  it('refuses a changed amount, down to a single cent', () => {
    expect(classifyReplay(stored(), facts({ amountCanonical: '100.01' }))).toEqual({
      outcome: 'conflict',
      reason: 'amount_mismatch',
    });
    expect(classifyReplay(stored(), facts({ amountCanonical: '99.99' }))).toEqual({
      outcome: 'conflict',
      reason: 'amount_mismatch',
    });
  });

  it('refuses a changed payment method', () => {
    expect(classifyReplay(stored(), facts({ paymentMethod: 'card' }))).toEqual({
      outcome: 'conflict',
      reason: 'method_mismatch',
    });
  });

  it('refuses reference presence and reference text changes', () => {
    const withReference = facts({ reference: 'TXN-1' });
    expect(classifyReplay(stored({}, withReference), facts())).toEqual({
      outcome: 'conflict',
      reason: 'reference_mismatch',
    });
    expect(classifyReplay(stored(), withReference)).toEqual({
      outcome: 'conflict',
      reason: 'reference_mismatch',
    });
    expect(classifyReplay(stored({}, withReference), facts({ reference: 'TXN-2' }))).toEqual({
      outcome: 'conflict',
      reason: 'reference_mismatch',
    });
  });

  it('replays an omitted reference against an explicit null reference (PI-05)', () => {
    expect(classifyReplay(stored(), facts({ reference: null }))).toEqual({ outcome: 'replay' });
    expect(classifyReplay(stored({}, facts({ reference: null })), facts())).toEqual({
      outcome: 'replay',
    });
  });

  it('refuses a change of date intent', () => {
    const explicit = facts({ paymentDateInput: '2026-12-09T10:00:00Z' });
    expect(classifyReplay(stored(), explicit)).toEqual({
      outcome: 'conflict',
      reason: 'date_intent_mismatch',
    });
    expect(classifyReplay(stored({}, explicit), facts())).toEqual({
      outcome: 'conflict',
      reason: 'date_intent_mismatch',
    });
  });

  it('refuses a different explicit instant', () => {
    const first = facts({ paymentDateInput: '2026-12-09T10:00:00Z' });
    const second = facts({
      paymentDateInput: '2026-12-09T11:00:00Z',
      paymentDate: new Date('2026-12-09T11:00:00.000Z'),
    });
    expect(classifyReplay(stored({}, first), second)).toEqual({
      outcome: 'conflict',
      reason: 'date_intent_mismatch',
    });
  });

  it('replays two spellings of the same instant (PI-06 compares instants, not text)', () => {
    const first = facts({
      paymentDateInput: '2026-12-09T10:00:00Z',
      paymentDate: new Date('2026-12-09T10:00:00.000Z'),
    });
    const second = facts({
      paymentDateInput: '2026-12-09T10:00:00.000+00:00',
      paymentDate: new Date('2026-12-09T10:00:00.000Z'),
    });
    expect(classifyReplay(stored({}, first), second)).toEqual({ outcome: 'replay' });
  });
});

describe('isChargeableOperationKind (PI-14)', () => {
  it('excludes manual recordings from charging and admits gateway work', () => {
    expect(isChargeableOperationKind(PAYMENT_OPERATION_KIND.MANUAL)).toBe(false);
    expect(isChargeableOperationKind(PAYMENT_OPERATION_KIND.RENEWAL)).toBe(true);
    expect(isChargeableOperationKind(PAYMENT_OPERATION_KIND.UNKNOWN)).toBe(true);
  });
});

describe('generated manual key prefix (PI-11)', () => {
  it('keeps the `manual:` namespace the service generates for keyless requests', () => {
    expect(MANUAL_KEY_PREFIX).toBe('manual:');
  });
});

