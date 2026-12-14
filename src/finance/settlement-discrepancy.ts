import { createHash } from 'node:crypto';
import { EntityManager } from 'typeorm';
import { PaymentProviderOperation } from './entities/payment-provider-operation.entity';
import { projectProviderEvidence, providerContentHash, ProviderEvidence,
  requestEquivalent } from './provider-identity';

export const DISCREPANCIES = '"FINANCE_SETTLEMENT_DISCREPANCIES"';
export const DISCREPANCY_JOURNAL = '"FINANCE_SETTLEMENT_DISCREPANCY_JOURNAL"';

export const settlementEntryKey = (...parts: (string | number)[]) =>
  createHash('sha256').update(JSON.stringify(parts)).digest('hex');

export function settlementFacts(evidence: ProviderEvidence): ProviderEvidence {
  const { source, organizationId, paymentId, accountId, environment, objectId, status, amount, currency,
    capturedAmount } = projectProviderEvidence(evidence);
  return { source, organizationId, paymentId, accountId, environment, objectId, status, amount, currency, capturedAmount };
}

export async function scopedOperation(manager: EntityManager, evidence: ProviderEvidence) {
  if (!evidence.organizationId || !evidence.paymentId) return undefined;
  const [candidate] = await manager.query<{ id: string }[]>(`
    SELECT b.id FROM "FINANCE_PAYMENT_PROVIDER_OPERATIONS" b
    JOIN "FINANCE_PAYMENTS" p ON p.organization_id = b.organization_id AND p.id = b.payment_id
    WHERE b.organization_id = $1 AND b.payment_id = $2 AND b.provider_account_id = $3
      AND b.provider_environment = $4 AND p.interaction_evidence_version = 1 AND p.operation_kind <> 'manual'
      AND c1b_binding_matches(b, p)
      AND NOT EXISTS (SELECT 1 FROM "FINANCE_PAYMENT_PROVIDER_OPERATIONS" other
        WHERE other.payment_id = p.id AND other.id <> b.id)
  `, [evidence.organizationId, evidence.paymentId, evidence.accountId, evidence.environment]);
  if (!candidate) return undefined;
  const binding = await manager.getRepository(PaymentProviderOperation).findOneBy({
    organization_id: evidence.organizationId, id: candidate.id,
  });
  if (!binding || !requestEquivalent(binding, binding.request_identity)) return undefined;
  return binding;
}

export function contradictsFrozenAmounts(operation: PaymentProviderOperation, facts: ProviderEvidence): boolean {
  return facts.amount !== operation.request_identity.amount || facts.currency !== operation.request_identity.currency ||
    facts.capturedAmount !== operation.request_identity.amount;
}

/** Read the current attempt's authenticated response links, using the accepted C1B scope. */
export async function linkedResponseAttempts(manager: EntityManager, operation: PaymentProviderOperation, objectId: string) {
  return manager.query<{ attempt_id: string }[]>(
    `SELECT DISTINCT d.attempt_id FROM "FINANCE_PAYMENT_PROVIDER_OBSERVATIONS" d
      JOIN "FINANCE_PAYMENT_DISPATCH_ATTEMPTS" a
        ON a.organization_id = d.organization_id AND a.provider_operation_id = d.provider_operation_id AND a.id = d.attempt_id
      WHERE d.organization_id = $1 AND d.provider_operation_id = $2
        AND d.observation_kind = 'response' AND d.evidence ->> 'objectId' = $3 AND NOT d.evidence_conflict
        AND (d.evidence ->> 'organizationId' IS NULL OR d.evidence ->> 'organizationId' = $1::text)
        AND (d.evidence ->> 'paymentId' IS NULL OR d.evidence ->> 'paymentId' = $4)
        AND (d.evidence ->> 'accountId' IS NULL OR d.evidence ->> 'accountId' = $5)
        AND (d.evidence ->> 'environment' IS NULL OR d.evidence ->> 'environment' = $6)
        AND a.ownership_generation = $7`,
    [operation.organization_id, operation.id, objectId, operation.payment_id,
      operation.provider_account_id, operation.provider_environment, operation.ownership_generation],
  );
}

export function webhookEvidenceId(eventId: string) {
  return /^evt_[A-Za-z0-9_-]{1,251}$/.test(eventId) ? eventId : 'sha256:' + settlementEntryKey(eventId);
}

type EvidenceKind = 'webhook_amount_conflict' | 'webhook_content_conflict' | 'terminal_outcome_conflict' | 'response_conflict';

export async function recordDiscrepancyEvidence(manager: EntityManager, operation: PaymentProviderOperation,
  evidence: ProviderEvidence, sourceId: string, reason: EvidenceKind): Promise<void> {
  const observed = settlementFacts(evidence);
  const hash = providerContentHash(observed);
  const entryKey = settlementEntryKey(observed.source ?? '', sourceId, hash);
  const expected = { amount: operation.request_identity.amount, currency: operation.request_identity.currency,
    capturedAmount: operation.request_identity.amount, accountId: operation.provider_account_id,
    environment: operation.provider_environment };
  await manager.query(`INSERT INTO ${DISCREPANCIES} (organization_id, provider_operation_id)
    VALUES ($1,$2) ON CONFLICT (organization_id, provider_operation_id) DO NOTHING`,
    [operation.organization_id, operation.id]);
  await manager.query(`INSERT INTO ${DISCREPANCY_JOURNAL} (organization_id, discrepancy_id, kind, entry_key, facts)
    SELECT organization_id, id, 'evidence', $3, $4::jsonb FROM ${DISCREPANCIES}
      WHERE organization_id = $1 AND provider_operation_id = $2
    ON CONFLICT (organization_id, discrepancy_id, kind, entry_key) DO NOTHING`,
    [operation.organization_id, operation.id, entryKey, { sourceId, reason, expected, observed, hash }]);
}

/** Confirm provisional variants only for an object proved by the accepted settlement path. */
export async function confirmDiscrepancyEvidence(manager: EntityManager, operation: PaymentProviderOperation,
  objectId: string): Promise<boolean> {
  const [item] = await manager.query<{ id: string }[]>(
    `SELECT id FROM ${DISCREPANCIES} WHERE organization_id = $1 AND provider_operation_id = $2 FOR UPDATE`,
    [operation.organization_id, operation.id]);
  if (!item) return false;
  const rows = await manager.query<{ id: string; reason: string; hash: string }[]>(`
    SELECT e.id, e.facts ->> 'reason' AS reason, e.facts ->> 'hash' AS hash
    FROM ${DISCREPANCY_JOURNAL} e
    WHERE e.organization_id = $1 AND e.discrepancy_id = $2 AND e.kind = 'evidence'
      AND e.facts #>> '{observed,objectId}' = $3
      AND NOT EXISTS (SELECT 1 FROM ${DISCREPANCY_JOURNAL} c
        WHERE c.organization_id = e.organization_id AND c.discrepancy_id = e.discrepancy_id
          AND c.kind = 'confirmation' AND c.evidence_id = e.id)
  `, [operation.organization_id, item.id, objectId]);
  for (const row of rows) {
    const [{ already_known: alreadyKnown }] = await manager.query<{ already_known: boolean }[]>(`
      SELECT EXISTS (SELECT 1 FROM ${DISCREPANCY_JOURNAL}
        WHERE organization_id = $1 AND discrepancy_id = $2 AND kind = 'confirmation'
          AND facts ->> 'hash' = $3) AS already_known
    `, [operation.organization_id, item.id, row.hash]);
    await manager.query(`INSERT INTO ${DISCREPANCY_JOURNAL}
      (organization_id, discrepancy_id, kind, entry_key, evidence_id, facts)
      VALUES ($1,$2,'confirmation',$3,$4,$5::jsonb)`,
      [operation.organization_id, item.id, settlementEntryKey(row.id), row.id, { reason: row.reason, hash: row.hash }]);
    await manager.query(`UPDATE ${DISCREPANCIES}
      SET revision = revision + 1, status = CASE WHEN $3 THEN status ELSE 'open' END
      WHERE organization_id = $1 AND id = $2`, [operation.organization_id, item.id, alreadyKnown]);
  }
  return rows.length > 0;
}
