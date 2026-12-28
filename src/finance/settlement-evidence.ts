import { projectProviderEvidence, providerNamespace } from './provider-identity';
import { isProviderRequestRefusal, providerCurrencyCode, toProviderMinorUnits } from './provider-money';

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function uuid(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value);
}

function validObjectId(value: unknown): boolean {
  return typeof value === 'string' && projectProviderEvidence({ objectId: value }).objectId === value;
}

function minorUnits(value: unknown): boolean {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

/** Compare normalized facts supplied to the offline check. Their provenance is a separate prerequisite. */
export function compareSettlementEvidence(input: unknown) {
  const facts = record(input);
  const local = record(facts.local);
  const request = record(facts.request);
  const observed = record(facts.observation);

  if (!uuid(local.organizationId) || !uuid(local.paymentId) || !validObjectId(local.objectId) ||
      !providerNamespace(request.accountId, request.environment) ||
      typeof local.amount !== 'string' || typeof local.currency !== 'string') {
    return { status: 'unverifiable', reason: 'local_reference_incomplete' };
  }

  let amount: number;
  let currency: string;
  try {
    amount = toProviderMinorUnits(local.amount, local.currency);
    currency = providerCurrencyCode(local.currency);
  } catch (error) {
    if (!isProviderRequestRefusal(error)) throw error;
    return { status: 'unverifiable', reason: 'local_money_unverifiable' };
  }

  if (request.organizationId !== local.organizationId || request.paymentId !== local.paymentId ||
      request.amount !== amount || request.currency !== currency) {
    return { status: 'unverifiable', reason: 'frozen_request_inconsistent' };
  }

  if (!uuid(observed.organizationId) || !uuid(observed.paymentId) || !validObjectId(observed.objectId) ||
      !providerNamespace(observed.accountId, observed.environment) ||
      typeof observed.currency !== 'string' || !/^[a-z]{3}$/.test(observed.currency) ||
      !minorUnits(observed.amount) || !minorUnits(observed.capturedAmount)) {
    return { status: 'unverifiable', reason: 'observation_incomplete' };
  }

  if (observed.status !== 'succeeded') {
    return { status: 'unverifiable', reason: 'success_evidence_absent' };
  }

  const expected = { organizationId: local.organizationId, paymentId: local.paymentId,
    objectId: local.objectId, accountId: request.accountId, environment: request.environment,
    amount, currency, capturedAmount: amount };
  const mismatches = Object.entries(expected).filter(([field, value]) => observed[field] !== value)
    .map(([field]) => field);
  return mismatches.length ? { status: 'mismatch', fields: mismatches } : { status: 'facts_match' };
}

/** Only call with an authenticated transport response or a signed, stored event. */
export function observedPaymentIntent(
  value: unknown, accountId: unknown, liveMode: unknown, source: 'response' | 'webhook',
) {
  const intent = record(value);
  const metadata = record(intent.metadata);
  return projectProviderEvidence({
    source,
    ...(typeof intent.id === 'string' ? { objectId: intent.id } : {}),
    ...(typeof intent.status === 'string' ? { status: intent.status } : {}),
    ...(uuid(metadata.organizationId) ? { organizationId: metadata.organizationId } : {}),
    ...(uuid(metadata.paymentId) ? { paymentId: metadata.paymentId } : {}),
    ...(typeof accountId === 'string' ? { accountId } : {}),
    ...(typeof liveMode === 'boolean' && (intent.livemode === undefined || intent.livemode === liveMode)
      ? { environment: liveMode ? 'live' : 'test' } : {}),
    ...(typeof intent.amount === 'number' ? { amount: intent.amount } : {}),
    ...(typeof intent.currency === 'string' ? { currency: intent.currency } : {}),
    ...(typeof intent.amount_received === 'number' ? { capturedAmount: intent.amount_received } : {}),
  });
}
