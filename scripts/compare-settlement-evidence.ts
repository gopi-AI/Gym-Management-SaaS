import { readFileSync } from 'node:fs';
import { projectProviderEvidence, providerNamespace } from '../src/finance/provider-identity';
import { isProviderRequestRefusal, providerCurrencyCode, toProviderMinorUnits } from '../src/finance/provider-money';

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function uuid(value: unknown): boolean {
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

function main(): number {
  let input: unknown;
  try {
    input = JSON.parse(readFileSync(0, 'utf8')) as unknown;
  } catch {
    process.stdout.write('{"status":"unverifiable","reason":"input_unreadable"}\n');
    return 2;
  }
  const result = compareSettlementEvidence(input);
  process.stdout.write(`${JSON.stringify(result)}\n`);
  return result.status === 'facts_match' ? 0 : 1;
}

if (require.main === module) process.exitCode = main();
