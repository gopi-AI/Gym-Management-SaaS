import { Injectable } from '@nestjs/common';
import { Payment } from '../entities/payment.entity';
import { Refund } from '../entities/refund.entity';
import { PaymentMethod } from '../entities/payment-method.entity';
import type { ProviderEvidence, ProviderOutcomeClass } from '../provider-identity';

export interface ProviderTransmission {
  readonly number: number;
  readonly response?: ProviderEvidence;
}

/**
 * Outcome of a single gateway charge attempt.
 *
 * Deliberately tiny: it is the only thing the retry worker needs from a payment
 * provider, so Phase 3 can plug Stripe/Paymob/… in without touching the worker,
 * the retry bookkeeping or the `PaymentSucceeded`/`PaymentFailed` contracts.
 */
export interface PaymentAttemptOutcome {
  succeeded: boolean;
  readonly classification?: ProviderOutcomeClass;
  readonly evidence?: ProviderEvidence;
  readonly transmissions?: readonly ProviderTransmission[];
  /** Provider reference, stored on the payment when the attempt succeeds. */
  transactionId?: string;
  /** Human-readable failure reason (PaymentFailed.failureReason). */
  failureReason?: string;
  /** Machine-readable failure code (PaymentFailed.failureCode). */
  failureCode?: string;
  gatewayReference?: string;
  gatewayStatus?: string;
  gatewayResponse?: string;
}

/**
 * WP-04C2-P4 — everything a provider charge needs, with the authoritative
 * currency made explicit.
 *
 * `currency` is NOT read by the adapter from a setting, a literal or the payment
 * row (a payment has no currency column): it is the caller's resolution of the
 * immutable financial transaction, i.e. `FINANCE_INVOICES.currency` for the
 * invoice this payment settles (CUR-02/CUR-04). It is required — not optional —
 * so a call site cannot silently omit it and fall back to a default, and it is
 * `null`-able so an unestablished historical currency travels to the adapter as
 * "unknown" and is refused there instead of being guessed.
 */
export interface PaymentChargeRequest {
  readonly payment: Payment;
  /** Authoritative ISO-4217 code of the transaction being collected, or `null` when unknown. */
  readonly currency: string | null;
  readonly paymentMethod?: PaymentMethod;
}

/**
 * Payment provider seam.
 *
 * Phase 1 has no payment provider: money changes hands at the desk and is
 * recorded through `POST /v1/invoices/{id}/payments`, which writes an
 * already-`succeeded` payment. The retry worker therefore has nothing to retry
 * until a provider is bound to `PAYMENT_GATEWAY`.
 */
export interface PaymentGatewayPort {
  /**
   * False when no provider is configured. The retry worker then reports a
   * skipped run instead of burning pending payments to `failed` against a
   * gateway that does not exist.
   */
  readonly isConfigured: boolean;
  attempt(request: PaymentChargeRequest): Promise<PaymentAttemptOutcome>;
  charge(request: PaymentChargeRequest): Promise<PaymentAttemptOutcome>;
  /**
   * WP-04C2-P4: provider refunds are NOT constructed. A refund must address the
   * provider object that was actually charged, and no durable column stores that
   * identity (`FINANCE_PAYMENTS.transaction_id` is last-observed, nullable and
   * overwritten on each attempt), while the refund's currency is only knowable
   * from that original external transaction. Implementations therefore refuse
   * rather than send a request built from an internal payment id.
   */
  refund(refund: Refund): Promise<PaymentAttemptOutcome>;
}

/** DI token for the active `PaymentGatewayPort` implementation. */
export const PAYMENT_GATEWAY = 'PAYMENT_GATEWAY';

/**
 * Default (Phase 1) provider: none configured.
 *
 * `attempt` still returns a well-formed failure outcome so the surrounding code
 * path is exercised and typed, while `isConfigured = false` keeps the worker
 * from mutating any payment until a real provider replaces this binding.
 */
@Injectable()
export class UnavailablePaymentGateway implements PaymentGatewayPort {
  readonly isConfigured = false;

  async attempt(request: PaymentChargeRequest): Promise<PaymentAttemptOutcome> {
    return this.charge(request);
  }

  async charge(_request?: PaymentChargeRequest): Promise<PaymentAttemptOutcome> {
    return {
      succeeded: false,
      failureReason: 'No payment gateway is configured for this deployment',
      failureCode: 'GATEWAY_NOT_CONFIGURED',
    };
  }

  async refund(): Promise<PaymentAttemptOutcome> {
    return {
      succeeded: false,
      failureReason: 'No payment gateway is configured for this deployment',
      failureCode: 'GATEWAY_NOT_CONFIGURED',
    };
  }
}
