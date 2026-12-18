import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { Payment } from './entities/payment.entity';
import type { PaymentProviderOperation } from './entities/payment-provider-operation.entity';
import type { PaymentChargeRequest } from './services/payment-gateway.port';
import { providerCurrencyCode, toProviderMinorUnits } from './provider-money';

export const PROVIDER_API_VERSION = '2025-08-27.basil';
export const INTERACTION_EVIDENCE_VERSION = 1;
export type ProviderPopulation = 'P0' | 'P1' | 'P2' | 'P3' | 'P4' | 'P5';

export interface ProviderNamespace {
  readonly accountId: string;
  readonly environment: 'test' | 'live';
}

export interface ProviderRequestIdentity extends ProviderNamespace {
  readonly apiVersion: typeof PROVIDER_API_VERSION;
  readonly operation: 'payment_intents.create';
  readonly amount: number;
  readonly currency: string;
  readonly customer: string;
  readonly paymentMethod: string;
  readonly confirm: true;
  readonly offSession: true;
  readonly paymentId: string;
  readonly organizationId: string;
}

export type ProviderOutcomeClass =
  'terminal_success' | 'terminal_decline' | 'nonterminal' | 'ambiguous' | 'not_attempted';

export type ProviderOperationState = 'prepared' | 'intent_recorded' |
  'issued_unobserved' | 'observed_terminal_success' | 'observed_terminal_decline' |
  'observed_nonterminal' | 'observed_ambiguous';

export interface ProviderEvidence {
  readonly objectId?: string;
  readonly status?: string;
  readonly requestId?: string;
  readonly httpStatus?: number;
  readonly errorCode?: string;
  readonly replayed?: boolean;
  readonly source?: 'response' | 'webhook';
  readonly organizationId?: string;
  readonly paymentId?: string;
  readonly accountId?: string;
  readonly environment?: 'live' | 'test';
  readonly amount?: number;
  readonly currency?: string;
  readonly capturedAmount?: number;
}

export function providerNamespace(accountId: unknown, environment: unknown): ProviderNamespace | null {
  if (typeof accountId !== 'string' || !/^acct_.+$/.test(accountId) || accountId.length > 255) return null;
  if (environment !== 'live' && environment !== 'test') return null;
  return { accountId, environment };
}

/** Constructs the closed equivalence document from scoped source facts. */
export function buildProviderRequestIdentity(
  namespace: ProviderNamespace,
  { payment, currency, paymentMethod }: PaymentChargeRequest,
): ProviderRequestIdentity | null {
  if (!paymentMethod || !paymentMethod.is_default ||
      paymentMethod.organization_id !== payment.organization_id ||
      paymentMethod.member_id !== payment.member_id ||
      !paymentMethod.stripe_customer_id || !paymentMethod.stripe_payment_method_id) return null;
  return {
    accountId: namespace.accountId,
    environment: namespace.environment,
    apiVersion: PROVIDER_API_VERSION,
    operation: 'payment_intents.create',
    amount: toProviderMinorUnits(payment.amount, currency),
    currency: providerCurrencyCode(currency),
    customer: paymentMethod.stripe_customer_id,
    paymentMethod: paymentMethod.stripe_payment_method_id,
    confirm: true,
    offSession: true,
    paymentId: payment.id,
    organizationId: payment.organization_id,
  };
}

const PROVIDER_STATUSES = new Set([
  'succeeded', 'requires_payment_method', 'processing', 'requires_action',
  'requires_capture', 'requires_confirmation', 'canceled',
]);

/** Persist only recognized provider evidence fields and never the response body. */
export function projectProviderEvidence(value: ProviderEvidence): ProviderEvidence {
  return {
    ...(value.objectId && /^pi_[A-Za-z0-9_]+$/.test(value.objectId) ? { objectId: value.objectId } : {}),
    ...(value.status && PROVIDER_STATUSES.has(value.status) ? { status: value.status } : {}),
    ...(value.requestId && /^req_[A-Za-z0-9_]+$/.test(value.requestId) ? { requestId: value.requestId } : {}),
    ...(typeof value.httpStatus === 'number' && Number.isInteger(value.httpStatus) &&
      value.httpStatus >= 100 && value.httpStatus <= 599 ? { httpStatus: value.httpStatus } : {}),
    ...(value.errorCode === 'card_declined' ? { errorCode: value.errorCode } : {}),
    ...(typeof value.replayed === 'boolean' ? { replayed: value.replayed } : {}),
    ...(value.source === 'response' || value.source === 'webhook' ? { source: value.source } : {}),
    ...(value.organizationId && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value.organizationId)
      ? { organizationId: value.organizationId } : {}),
    ...(value.paymentId && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value.paymentId)
      ? { paymentId: value.paymentId } : {}),
    ...(value.accountId && /^acct_[A-Za-z0-9_]+$/.test(value.accountId) && value.accountId.length <= 255
      ? { accountId: value.accountId } : {}),
    ...(value.environment === 'live' || value.environment === 'test' ? { environment: value.environment } : {}),
    ...(typeof value.amount === 'number' && Number.isSafeInteger(value.amount) && value.amount >= 0
      ? { amount: value.amount } : {}),
    ...(value.currency && /^[a-z]{3}$/.test(value.currency) ? { currency: value.currency } : {}),
    ...(typeof value.capturedAmount === 'number' && Number.isSafeInteger(value.capturedAmount) && value.capturedAmount >= 0
      ? { capturedAmount: value.capturedAmount } : {}),
  };
}

/** The input objects here have already been projected onto an explicit field allowlist. */
export function providerContentHash(value: ProviderRequestIdentity | ProviderEvidence): string {
  const keys = Object.keys(value).sort();
  return createHash('sha256').update(JSON.stringify(value, keys)).digest('hex');
}

export function requestEquivalent(frozen: PaymentProviderOperation, requested: ProviderRequestIdentity): boolean {
  // Closed projection equality rejects extra stored fields, even if the hash were forged.
  return frozen.equivalence_sha256 === providerContentHash(requested) &&
    isDeepStrictEqual(frozen.request_identity, requested);
}

type PaymentIdentity = Pick<Payment, 'id' | 'organization_id' | 'operation_kind' | 'idempotency_key'>;
type Binding = Pick<PaymentProviderOperation, 'organization_id' | 'provider_account_id' |
  'provider_environment' | 'provider_key' | 'payment_id' | 'request_identity'>;

export function classifyProviderPayment(
  payment: PaymentIdentity,
  version: number | null,
  bindings: readonly Binding[],
): ProviderPopulation {
  if (payment.operation_kind === 'manual') return 'P1';
  if (version === null) return 'P2';
  if (version !== INTERACTION_EVIDENCE_VERSION) return 'P0';
  if (bindings.length === 0) return 'P4';
  if (bindings.length > 1) return 'P5';
  const [binding] = bindings;
  // Mirror PostgreSQL's c1b_binding_matches. Its non-newline-sensitive regex
  // accepts line breaks, while the stricter runtime namespace validator does not.
  const account = binding.provider_account_id;
  const environment = binding.provider_environment;
  return typeof account === 'string' && /^acct_[\s\S]+$/.test(account) &&
    (environment === 'test' || environment === 'live') &&
    typeof payment.id === 'string' && payment.id === binding.payment_id &&
    typeof payment.organization_id === 'string' && payment.organization_id === binding.organization_id &&
    typeof payment.idempotency_key === 'string' && payment.idempotency_key === binding.provider_key &&
    typeof binding.request_identity?.accountId === 'string' &&
    typeof binding.request_identity?.environment === 'string' &&
    account === binding.request_identity.accountId &&
    environment === binding.request_identity.environment ? 'P3' : 'P5';
}
