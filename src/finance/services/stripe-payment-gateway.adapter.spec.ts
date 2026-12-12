import { StripePaymentGatewayAdapter } from './stripe-payment-gateway.adapter';
import { PaymentChargeRequest } from './payment-gateway.port';
import { PROVIDER_REFUSAL_CODES } from '../provider-money';

/**
 * WP-04C2-P4 — the provider request is the unit under test.
 *
 * Every assertion here is about the **captured request body** (or the captured
 * refusal), never about an HTTP status or a call count alone: the defect this
 * package corrects was a body that was well-formed and wrongly denominated, so a
 * call-count assertion could not have detected it.
 */
describe('StripePaymentGatewayAdapter', () => {
  const payment = {
    id: 'payment-1',
    amount: '12.34',
    idempotency_key: 'payment-key',
    organization_id: 'org-1',
    invoice_id: 'invoice-1',
  } as any;

  function request(currency: string | null, amount: string = payment.amount): PaymentChargeRequest {
    return { payment: { ...payment, amount }, currency };
  }

  function adapter() {
    const instance = new StripePaymentGatewayAdapter({ get: jest.fn((name) => ({
      STRIPE_SECRET_KEY: 'sk_test_key', STRIPE_ACCOUNT_ID: 'acct_fixture', STRIPE_ENVIRONMENT: 'test',
    } as Record<string, string>)[name]) } as any);
    const stripe = {
      paymentIntents: { create: jest.fn().mockResolvedValue({ id: 'pi_1', status: 'succeeded' }) },
      refunds: { create: jest.fn().mockResolvedValue({ id: 're_1', status: 'succeeded' }) },
    };
    (instance as any).stripe = stripe;
    return { instance, stripe };
  }

  it('charges a USD invoice with its idempotency key and the exact request body', async () => {
    const { instance, stripe } = adapter();
    await expect(instance.charge(request('USD'))).resolves.toMatchObject({ succeeded: true, transactionId: 'pi_1' });
    // The whole body, not a subset: this metadata is the independent source the
    // webhook processor cross-checks its payment row against (DEF-13), and any
    // change to the body changes what a retry under the same idempotency key may
    // legally send. For a USD invoice the body is BYTE-IDENTICAL to the pre-P4
    // body (recorded baseline in the evidence package), so an in-flight USD
    // payment keeps a valid key/body pair across this change.
    expect(stripe.paymentIntents.create).toHaveBeenCalledWith(
      {
        amount: 1234,
        currency: 'usd',
        confirm: true,
        metadata: { paymentId: 'payment-1', organizationId: 'org-1' },
      },
      { idempotencyKey: 'payment-key' },
    );
  });

  it.each([
    ['EUR', '12.34', 1234, 'eur'],
    ['INR', '12.34', 1234, 'inr'],
    ['GBP', '0.07', 7, 'gbp'],
    ['CAD', '1.00', 100, 'cad'],
    ['AUD', '10.10', 1010, 'aud'],
    ['AED', '2.00', 200, 'aed'],
  ])('charges a %s invoice in %s, not in USD', async (currency, amount, minorUnits, expectedCode) => {
    const { instance, stripe } = adapter();
    await instance.charge(request(currency, amount));
    expect(stripe.paymentIntents.create).toHaveBeenCalledWith(
      expect.objectContaining({ amount: minorUnits, currency: expectedCode }),
      { idempotencyKey: 'payment-key' },
    );
  });

  it('normalises a lowercase or padded stored currency to the provider form', async () => {
    const { instance, stripe } = adapter();
    await instance.charge(request(' eur '));
    expect(stripe.paymentIntents.create).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 1234, currency: 'eur' }),
      { idempotencyKey: 'payment-key' },
    );
  });

  it('charges a saved method with the Stripe customer and off-session confirmation', async () => {
    const { instance, stripe } = adapter();
    await instance.charge({
      ...request('EUR'),
      paymentMethod: {
        stripe_customer_id: 'cus_1',
        stripe_payment_method_id: 'pm_1',
      } as any,
    });
    expect(stripe.paymentIntents.create).toHaveBeenCalledWith(
      expect.objectContaining({ customer: 'cus_1', payment_method: 'pm_1', off_session: true, confirm: true, currency: 'eur' }),
      { idempotencyKey: 'payment-key' },
    );
  });

  it('delegates attempt to charge', async () => {
    const { instance } = adapter();
    const charge = jest.spyOn(instance, 'charge').mockResolvedValue({ succeeded: true, transactionId: 'pi_1' });
    await expect(instance.attempt(request('USD'))).resolves.toEqual({ succeeded: true, transactionId: 'pi_1' });
    expect(charge).toHaveBeenCalledWith(request('USD'));
  });
});

describe('StripePaymentGatewayAdapter — local refusals make no provider request', () => {
  const payment = {
    id: 'payment-1',
    amount: '12.34',
    idempotency_key: 'payment-key',
    organization_id: 'org-1',
    invoice_id: 'invoice-1',
  } as any;

  function adapter() {
    const instance = new StripePaymentGatewayAdapter({ get: jest.fn((name) => ({
      STRIPE_SECRET_KEY: 'sk_test_key', STRIPE_ACCOUNT_ID: 'acct_fixture', STRIPE_ENVIRONMENT: 'test',
    } as Record<string, string>)[name]) } as any);
    const stripe = {
      paymentIntents: { create: jest.fn().mockResolvedValue({ id: 'pi_1', status: 'succeeded' }) },
      refunds: { create: jest.fn().mockResolvedValue({ id: 're_1', status: 'succeeded' }) },
    };
    (instance as any).stripe = stripe;
    return { instance, stripe };
  }

  it.each([
    ['an unknown historical currency', null, '12.34', PROVIDER_REFUSAL_CODES.CURRENCY_UNSUPPORTED],
    ['an empty currency', '', '12.34', PROVIDER_REFUSAL_CODES.CURRENCY_UNSUPPORTED],
    ['a zero-decimal currency (JPY, deferred by CUR-11)', 'JPY', '1200.00', PROVIDER_REFUSAL_CODES.CURRENCY_UNSUPPORTED],
    ['a currency outside the approved scope', 'CHF', '12.34', PROVIDER_REFUSAL_CODES.CURRENCY_UNSUPPORTED],
    ['a zero amount', 'USD', '0.00', PROVIDER_REFUSAL_CODES.AMOUNT_NOT_POSITIVE],
    ['a negative amount', 'USD', '-12.34', PROVIDER_REFUSAL_CODES.AMOUNT_NOT_POSITIVE],
    ['an amount with more precision than the currency unit', 'USD', '1.005', PROVIDER_REFUSAL_CODES.AMOUNT_INEXACT_SCALE],
    ['an amount above the documented provider ceiling', 'USD', '1000000.00', PROVIDER_REFUSAL_CODES.AMOUNT_EXCEEDS_MAXIMUM],
    ['a malformed amount', 'USD', '12.3.4', PROVIDER_REFUSAL_CODES.AMOUNT_MALFORMED],
  ])('refuses %s', async (_label, currency, amount, code) => {
    const { instance, stripe } = adapter();
    const outcome = await instance.charge({
      payment: { ...payment, amount: amount as string },
      currency: currency as string | null,
    });
    expect(outcome).toMatchObject({
      succeeded: false,
      failureCode: code,
      // A local refusal is not a provider decline and must not be recorded as one.
      gatewayStatus: 'not_attempted',
    });
    expect(outcome.gatewayResponse).toBeUndefined();
    // The load-bearing assertion: nothing was sent.
    expect(stripe.paymentIntents.create).not.toHaveBeenCalled();
    expect(stripe.refunds.create).not.toHaveBeenCalled();
  });

  it('accepts the documented ceiling exactly and refuses one minor unit beyond it', async () => {
    const { instance, stripe } = adapter();
    await expect(
      instance.charge({ payment: { ...payment, amount: '999999.99' }, currency: 'USD' }),
    ).resolves.toMatchObject({ succeeded: true });
    expect(stripe.paymentIntents.create).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 99999999, currency: 'usd' }),
      { idempotencyKey: 'payment-key' },
    );
    const refused = await instance.charge({ payment: { ...payment, amount: '1000000.00' }, currency: 'USD' });
    expect(refused).toMatchObject({
      succeeded: false,
      failureCode: PROVIDER_REFUSAL_CODES.AMOUNT_EXCEEDS_MAXIMUM,
    });
  });

  it('refuses to construct a provider refund at all', async () => {
    const { instance, stripe } = adapter();
    const outcome = await instance.refund({
      id: 'refund-1',
      payment_id: 'payment-1',
      amount: '3.00',
      idempotency_key: 'refund-key',
    } as any);
    expect(outcome).toMatchObject({
      succeeded: false,
      failureCode: 'REFUND_PROVIDER_IDENTITY_UNRESOLVED',
      gatewayStatus: 'not_attempted',
    });
    // The pre-P4 body addressed `payment_intent` with our own payment UUID, which
    // can never reach the money that was actually taken.
    expect(stripe.refunds.create).not.toHaveBeenCalled();
  });

  it('reports an unconfigured provider without touching the payment', async () => {
    const instance = new StripePaymentGatewayAdapter({ get: jest.fn().mockReturnValue(undefined) } as any);
    await expect(
      instance.charge({ payment, currency: 'USD' }),
    ).resolves.toMatchObject({ succeeded: false, failureCode: 'GATEWAY_NOT_CONFIGURED' });
  });
});

