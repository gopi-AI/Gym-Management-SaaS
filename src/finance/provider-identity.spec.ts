import { Payment } from './entities/payment.entity';
import { PaymentMethod } from './entities/payment-method.entity';
import { PaymentProviderOperation } from './entities/payment-provider-operation.entity';
import {
  buildProviderRequestIdentity, classifyProviderPayment, ProviderRequestIdentity,
  providerContentHash, providerNamespace, requestEquivalent,
} from './provider-identity';

describe('provider identity and provenance (K-4, K-15, K-27)', () => {
  const payment = { id: 'p', organization_id: 'o', member_id: 'm', operation_kind: 'renewal',
    idempotency_key: 'cycle', amount: '14.30' } as Payment;
  const method = { organization_id: 'o', member_id: 'm', is_default: true,
    stripe_customer_id: 'cus_1', stripe_payment_method_id: 'pm_1' } as PaymentMethod;
  const namespace = providerNamespace('acct_local', 'test')!;
  const identity = buildProviderRequestIdentity(namespace, { payment, paymentMethod: method, currency: 'USD' })!;
  const binding = {
    payment_id: payment.id, organization_id: payment.organization_id, provider_key: payment.idempotency_key,
    provider_account_id: namespace.accountId, provider_environment: namespace.environment,
    request_identity: identity, equivalence_sha256: providerContentHash(identity),
  } as PaymentProviderOperation;

  it('requires exactly one total matching binding', () => {
    expect(classifyProviderPayment(payment, null, [])).toBe('P2');
    expect(classifyProviderPayment(payment, 1, [])).toBe('P4');
    expect(classifyProviderPayment(payment, 1, [binding])).toBe('P3');
    expect(classifyProviderPayment(payment, 7, [binding])).toBe('P0');
    expect(classifyProviderPayment({ ...payment, operation_kind: 'manual' }, 7, [binding])).toBe('P1');
    expect(classifyProviderPayment(payment, 1, [binding, { ...binding, organization_id: 'wrong' }])).toBe('P5');
  });

  it.each([
    { payment_id: 'other' }, { organization_id: 'other' }, { provider_key: 'other' },
    { provider_account_id: 'acct_other' }, { provider_environment: 'live' },
    { provider_environment: null }, { provider_account_id: null },
    { request_identity: { ...identity, accountId: null } },
    { request_identity: { ...identity, environment: undefined } },
  ])('refuses a contradictory binding %o', (override) => {
    expect(classifyProviderPayment(payment, 1, [{ ...binding, ...override } as PaymentProviderOperation])).toBe('P5');
  });

  it('hashes every allowlisted field and rejects extra frozen content', () => {
    expect(requestEquivalent(binding, identity)).toBe(true);
    for (const key of Object.keys(identity) as (keyof ProviderRequestIdentity)[]) {
      const changed = { ...identity, [key]: 'modified' };
      expect(providerContentHash(changed)).not.toBe(binding.equivalence_sha256);
      expect(requestEquivalent(binding, changed)).toBe(false);
    }
    const extra = { ...identity, extra: 'unauthorized' };
    expect(requestEquivalent({ ...binding, request_identity: extra }, identity)).toBe(false);
  });
});
