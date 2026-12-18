import { ConfigService } from '@nestjs/config';
import { Payment } from '../entities/payment.entity';
import { recordingHttpClient } from './__fixtures__/recording-http-client';
import { StripePaymentGatewayAdapter } from './stripe-payment-gateway.adapter';

describe('locked Stripe transport using an in-process HTTP client (K-9, K-10, K-13)', () => {
  const config = new ConfigService({
    STRIPE_SECRET_KEY: 'sk_test_synthetic', STRIPE_ACCOUNT_ID: 'acct_synthetic', STRIPE_ENVIRONMENT: 'test',
  });
  const request = {
    payment: {
      id: 'payment-1', organization_id: 'org-1', amount: '15.43', idempotency_key: 'immutable-key',
    } as Payment,
    currency: 'EUR',
  };

  it.each([409, 500, 503])('records one HTTP invocation for an ordinary %d response', async (status) => {
    const transport = recordingHttpClient([{ status, headers: { 'request-id': 'req_1' }, body: {
      error: { type: 'api_error', message: 'untrusted test body' },
    } }]);
    const adapter = new StripePaymentGatewayAdapter(config, transport.client);
    const outcome = await adapter.charge(request);
    expect(outcome.classification).toBe('ambiguous');
    expect(outcome.evidence).toMatchObject({ httpStatus: status, requestId: 'req_1' });
    expect(JSON.stringify(outcome)).not.toContain('untrusted test body');
    expect(transport.invocations).toEqual([expect.objectContaining({
      key: 'immutable-key', apiVersion: '2025-08-27.basil', timeout: 80_000,
    })]);
    const body = new URLSearchParams(transport.invocations[0].body ?? '');
    expect(body.get('amount')).toBe('1543');
    expect(body.get('currency')).toBe('eur');
  });

  it('reuses the key across the bounded initial closed-connection recovery', async () => {
    const transport = recordingHttpClient([
      Object.assign(new Error('closed'), { code: 'ECONNRESET' }),
      { status: 200, body: { id: 'pi_local', status: 'succeeded' } },
    ]);
    const outcome = await new StripePaymentGatewayAdapter(config, transport.client).charge(request);
    expect(outcome.classification).toBe('terminal_success');
    expect(transport.invocations.map(({ key }) => key)).toEqual(['immutable-key', 'immutable-key']);
    expect(outcome.transmissions).toMatchObject([{ number: 1 }, { number: 2, response: { httpStatus: 200 } }]);
  });

  it.each(['processing', 'requires_action', 'requires_capture', 'canceled'])(
    'classifies %s without treating it as a decline', async (status) => {
      const transport = recordingHttpClient([{ status: 200, body: { id: 'pi_local', status } }]);
      const outcome = await new StripePaymentGatewayAdapter(config, transport.client).charge(request);
      expect(outcome).toMatchObject({ classification: 'nonterminal', succeeded: false });
      expect(transport.invocations).toHaveLength(1);
    },
  );
});
