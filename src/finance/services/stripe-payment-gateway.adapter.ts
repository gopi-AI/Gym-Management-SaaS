import { Inject, Injectable, Optional } from '@nestjs/common';
import { AsyncLocalStorage } from 'node:async_hooks';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import { Refund } from '../entities/refund.entity';
import {
  PaymentAttemptOutcome,
  PaymentChargeRequest,
  PaymentGatewayPort,
  ProviderTransmission,
} from './payment-gateway.port';
import {
  ProviderRequestRefusal,
  isProviderRequestRefusal,
  providerCurrencyCode,
  toProviderMinorUnits,
} from '../provider-money';
import { PROVIDER_API_VERSION, ProviderEvidence, providerNamespace } from '../provider-identity';

import { observedPaymentIntent } from '../settlement-evidence';

export const STRIPE_HTTP_CLIENT = Symbol('STRIPE_HTTP_CLIENT');

/**
 * Stripe adapter.
 *
 * ## WP-04C2-P4 — where the money in the request comes from
 *
 * Before P4 this body was built from two constants: `currency: 'usd'` and
 * `Math.round(Number(payment.amount) * 100)`. Every invoice — whatever currency
 * the transaction was actually denominated in — was therefore sent to Stripe as
 * US dollars, using a binary-float amount with a fixed factor and no bound
 * (CUR-04/CUR-05).
 *
 * The request is now a pure function of two authoritative inputs:
 *
 *   - **currency**: `request.currency`, the caller's resolution of the immutable
 *     invoice snapshot (`FINANCE_INVOICES.currency`) — never a setting, never a
 *     literal, never the organization's current currency;
 *   - **amount**: `request.payment.amount`, the canonical `numeric(15,2)` string,
 *     converted to the provider's integer minor units by the exact decimal
 *     conversion in `../provider-money.ts`.
 *
 * When either cannot be established the adapter **refuses locally**: no Stripe
 * call is made, and the refusal is returned as a failure outcome with
 * `gatewayStatus: 'not_attempted'` — the vocabulary already used for
 * `NO_SAVED_PAYMENT_METHOD`. A local refusal is not a provider decline and is not
 * recorded as one.
 */
@Injectable()
export class StripePaymentGatewayAdapter implements PaymentGatewayPort {
  readonly isConfigured: boolean;
  private readonly stripe?: Stripe;
  private readonly telemetry = new AsyncLocalStorage<ProviderTransmission[]>();

  constructor(config: ConfigService, @Optional() @Inject(STRIPE_HTTP_CLIENT) httpClient?: Stripe.HttpClient) {
    const key = config.get<string>('STRIPE_SECRET_KEY');
    const namespace = providerNamespace(config.get('STRIPE_ACCOUNT_ID'), config.get('STRIPE_ENVIRONMENT'));
    this.isConfigured = Boolean(key && namespace);
    if (key && namespace) {
      const underlying = httpClient ?? Stripe.createNodeHttpClient();
      this.stripe = new Stripe(key, {
        apiVersion: PROVIDER_API_VERSION,
        maxNetworkRetries: 0,
        timeout: 80_000,
        httpClient: this.recordingClient(underlying),
      });
    }
  }

  private recordingClient(client: Stripe.HttpClient): Stripe.HttpClient {
    return {
      getClientName: () => client.getClientName(),
      makeRequest: async (...args) => {
        const transmissions = this.telemetry.getStore();
        const number = transmissions ? transmissions.push({ number: transmissions.length + 1 }) : 0;
        const response = await client.makeRequest(...args);
        if (transmissions) {
          const headers = response.getHeaders();
          const requestId = headers['request-id'];
          transmissions[number - 1] = {
            number,
            response: {
              httpStatus: response.getStatusCode(),
              // This receipt header belongs to the authenticated response.
              // Configuration supplies the expected account, never this observation.
              ...(/^acct_[A-Za-z0-9_]+$/.test(headers['stripe-account'] ?? '')
                ? { accountId: headers['stripe-account'] } : {}),
              ...(/^req_[A-Za-z0-9]+$/.test(requestId ?? '') ? { requestId } : {}),
              ...(typeof headers['idempotent-replayed'] === 'string'
                ? { replayed: headers['idempotent-replayed'].toLowerCase() === 'true' } : {}),
            },
          };
        }
        return response;
      },
    };
  }

  async attempt(request: PaymentChargeRequest): Promise<PaymentAttemptOutcome> {
    return this.charge(request);
  }

  async charge(request: PaymentChargeRequest): Promise<PaymentAttemptOutcome> {
    if (!this.stripe) return this.unavailable();
    const { payment, currency, paymentMethod } = request;

    // Built BEFORE the call, so a refusal cannot reach the provider and cannot
    // leave a half-formed request behind.
    let amountInMinorUnits: number;
    let currencyCode: string;
    try {
      amountInMinorUnits = toProviderMinorUnits(payment.amount, currency);
      currencyCode = providerCurrencyCode(currency);
    } catch (error) {
      if (isProviderRequestRefusal(error)) return this.refusal(error);
      throw error;
    }

    const stripe = this.stripe;
    const transmissions: ProviderTransmission[] = [];
    try {
      const intent = await this.telemetry.run(transmissions, () => stripe.paymentIntents.create(
        {
          amount: amountInMinorUnits,
          currency: currencyCode,
          confirm: true,
          ...(paymentMethod
            ? {
                customer: paymentMethod.stripe_customer_id,
                payment_method: paymentMethod.stripe_payment_method_id,
                off_session: true,
              }
            : {}),
          // DEF-13: `organizationId` rides along so the webhook processor has an
          // independent source to cross-check the payment row's organization
          // against. `payment.organization_id` is NOT NULL, so it is always
          // written. Changing this body changes what Stripe has already accepted
          // under `payment.idempotency_key`: a retry of a payment created before
          // this landed reuses the key with a different body, which Stripe
          // rejects — such payments have to be drained before deploy (owner
          // statement, 2026-10-04: none is in flight).
          // WP-04C2-P4 extends that constraint to `currency`/`amount`: for a USD
          // invoice the body above is byte-identical to the pre-P4 body, while a
          // non-USD invoice now carries its real denomination, so pending
          // payments of a non-USD organization must be drained before deploy.
          metadata: { paymentId: payment.id, organizationId: payment.organization_id },
        },
        { idempotencyKey: payment.idempotency_key },
      ));
      const succeeded = intent.status === 'succeeded';
      const response = transmissions.at(-1)?.response;
      const observation = observedPaymentIntent(intent, response?.accountId, intent.livemode, 'response');
      return {
        succeeded, transactionId: intent.id, gatewayReference: intent.id, gatewayStatus: intent.status,
        classification: succeeded ? 'terminal_success' : 'nonterminal',
        evidence: { ...response, ...observation },
        transmissions,
        ...(succeeded ? {} : { failureReason: `Stripe payment status: ${intent.status}`, failureCode: 'PAYMENT_NOT_SUCCEEDED' }),
      };
    } catch (error) {
      return this.failure(error, transmissions);
    }
  }

  /**
   * WP-04C2-P4 — provider refunds are refused, deliberately.
   *
   * The pre-P4 body passed `refund.payment_id` as `payment_intent`. That value is
   * our internal `FINANCE_PAYMENTS.id` (a UUID), not a Stripe PaymentIntent or
   * Charge id, so the request could never address the money that was actually
   * taken; and a refund's denomination is only knowable from that original
   * external transaction, which an internal invoice snapshot cannot prove.
   *
   * Constructing the request anyway would be exactly the "issue a provider request
   * whose authoritative denomination cannot be established" case this package
   * forbids. The capability is therefore fail-closed and recorded as a dependency:
   * a durable provider payment-intent identity (payment identity work) plus CUR-14
   * evidence matching (WP-04C3). Manual refunds through `RefundsService`
   * (`finance:refund`) are unaffected and remain the supported workflow; no
   * production path calls this method.
   */
  async refund(_refund: Refund): Promise<PaymentAttemptOutcome> {
    return {
      succeeded: false,
      failureReason:
        'A provider refund cannot be constructed: the original provider payment identity and its ' +
        'currency are not durably recorded for this payment.',
      failureCode: 'REFUND_PROVIDER_IDENTITY_UNRESOLVED',
      gatewayStatus: 'not_attempted',
    };
  }

  private unavailable(): PaymentAttemptOutcome {
    return { succeeded: false, failureReason: 'No payment gateway is configured for this deployment', failureCode: 'GATEWAY_NOT_CONFIGURED', gatewayStatus: 'not_attempted', classification: 'not_attempted' };
  }
  private refusal(error: ProviderRequestRefusal): PaymentAttemptOutcome {
    return {
      succeeded: false,
      failureReason: error.message,
      failureCode: error.code,
      gatewayStatus: 'not_attempted',
      classification: 'not_attempted',
    };
  }
  private failure(error: unknown, transmissions: ProviderTransmission[]): PaymentAttemptOutcome {
    const response = transmissions.at(-1)?.response;
    const candidate = error as Partial<Stripe.errors.StripeError> | null;
    const intent = candidate?.payment_intent;
    const decline = candidate?.type === 'StripeCardError' && intent?.status === 'requires_payment_method' &&
      typeof response?.httpStatus === 'number' && response.httpStatus >= 400 && response.httpStatus < 500 &&
      response.httpStatus !== 409;
    const evidence: ProviderEvidence = {
      ...response,
      ...(intent && decline ? observedPaymentIntent(intent, response?.accountId, intent.livemode, 'response') : {}),
      ...(intent?.id && /^pi_[A-Za-z0-9]+$/.test(intent.id) ? { objectId: intent.id } : {}),
      ...(decline ? { status: 'requires_payment_method', errorCode: 'card_declined' } : {}),
    };
    return {
      succeeded: false,
      classification: decline ? 'terminal_decline' : 'ambiguous',
      failureReason: decline ? 'Stripe declined the payment' : 'Stripe outcome is uncertain',
      failureCode: decline ? 'card_declined' : 'GATEWAY_ERROR',
      gatewayStatus: decline ? 'requires_payment_method' : 'ambiguous',
      evidence, transmissions,
    };
  }
}