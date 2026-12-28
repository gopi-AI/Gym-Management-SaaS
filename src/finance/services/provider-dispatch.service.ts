import { confirmDiscrepancyEvidence, linkedResponseAttempts, recordDiscrepancyEvidence, webhookEvidenceId } from '../settlement-discrepancy';
import { lockSettlement } from '../settlement-serialization';
import { ConflictException, Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, In } from 'typeorm';
import { Membership } from '../../memberships/entities/membership.entity';
import { Invoice } from '../entities/invoice.entity';
import { PaymentMethod } from '../entities/payment-method.entity';
import { InvoicesService } from './invoices.service';
import {
  AdmissionReceipt, PROVIDER_INCIDENT_INTAKE, ProviderHealthSignal, ProviderIncidentIntake,
  ProviderRestoreAdmissionService, RecoveryObservation, RegisteredAttempt, SignedClaim,
} from './provider-restore-admission.service';
import { Payment } from '../entities/payment.entity';
import { PaymentDispatchAttempt } from '../entities/payment-dispatch-attempt.entity';
import { PaymentProviderObservation } from '../entities/payment-provider-observation.entity';
import { PaymentProviderOperation } from '../entities/payment-provider-operation.entity';
import { WebhookEvent } from '../entities/webhook-event.entity';
import { PAYMENT_STATUS } from '../finance.constants';
import {
  buildProviderRequestIdentity, projectProviderEvidence, providerContentHash, providerNamespace,
  ProviderEvidence, ProviderOperationState, ProviderOutcomeClass, ProviderPopulation, ProviderRequestIdentity, requestEquivalent,
} from '../provider-identity';
import { compareSettlementEvidence, observedPaymentIntent } from '../settlement-evidence';
import { WEBHOOK_CONTENT_CONFLICT } from './gateway-webhook.service';
import { PAYMENT_GATEWAY, PaymentAttemptOutcome, PaymentChargeRequest, PaymentGatewayPort } from './payment-gateway.port';

export const PROVIDER_DISPATCH_DEFAULTS = { leaseMs: 200_000, transportTimeoutMs: 80_000 };

/** Shared by the due queue and observation scan. The intent transaction still locks and rechecks. */
export const BLOCKED_PREPARED_PAYMENT = `
  i.id IS NULL OR i.status <> 'sent' OR i.total_amount IS DISTINCT FROM p.amount
  OR i.member_id IS DISTINCT FROM p.member_id
  OR to_jsonb(lower(i.currency)) IS DISTINCT FROM b.request_identity -> 'currency'
  OR (i.membership_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "MEMBERSHIPS_MEMBERSHIPS" m
    WHERE m.id = i.membership_id AND m.organization_id = p.organization_id
      AND m.status = 'active' AND m.end_date IS NOT NULL
      AND m.renewal_date <= (now() AT TIME ZONE 'UTC')::date
      AND p.idempotency_key = 'membership-renewal:' || m.id || ':' || to_char(m.renewal_date, 'YYYY-MM-DD')
  ))
  OR 1 <> (
    SELECT count(*) FROM "FINANCE_PAYMENT_METHODS" method
    WHERE method.organization_id = p.organization_id AND method.member_id = p.member_id AND method.is_default
  )
  OR NOT EXISTS (
    SELECT 1 FROM "FINANCE_PAYMENT_METHODS" method
    WHERE method.organization_id = p.organization_id AND method.member_id = p.member_id AND method.is_default
      AND NULLIF(method.stripe_customer_id, '') IS NOT NULL AND NULLIF(method.stripe_payment_method_id, '') IS NOT NULL
      AND to_jsonb(method.stripe_customer_id) = b.request_identity -> 'customer'
      AND to_jsonb(method.stripe_payment_method_id) = b.request_identity -> 'paymentMethod'
  )
  OR EXISTS (
    SELECT 1 FROM "FINANCE_PAYMENTS" other
    WHERE other.organization_id = p.organization_id AND other.invoice_id = p.invoice_id AND other.id <> p.id
      AND (other.status = 'succeeded' OR (other.status = 'pending' AND other.operation_kind <> 'manual') OR EXISTS (
        SELECT 1 FROM "FINANCE_PAYMENT_PROVIDER_OPERATIONS" spent
        WHERE spent.payment_id = other.id
          AND spent.state IN ('intent_recorded', 'issued_unobserved', 'observed_nonterminal', 'observed_ambiguous')
      ))
  )
  OR EXISTS (
    SELECT 1 FROM "FINANCE_CREDIT_NOTES" c
    WHERE c.organization_id = p.organization_id AND c.invoice_id = p.invoice_id AND c.status = 'issued'
  )
`;

interface Capability {
  readonly operation: PaymentProviderOperation;
  readonly attempt: PaymentDispatchAttempt;
  readonly request: PaymentChargeRequest;
  readonly admission: SignedClaim<AdmissionReceipt>;
}

type Settlement<T> = (
  manager: EntityManager, payment: Payment, generation: number, outcome: PaymentAttemptOutcome, dispatched: boolean,
) => Promise<T>;

export type WebhookDisposition = 'matched' | 'unmatched' | 'ambiguous' | 'p2_success_financial_conflict' |
  'settlement_evidence_conflict' | 'settlement_evidence_unverifiable';

type SuccessCheck = 'matched' | 'settlement_evidence_conflict' | 'settlement_evidence_unverifiable';

interface SuccessPermit {
  readonly paymentId: string;
  readonly organizationId: string;
  readonly generation: number;
  readonly outcome: PaymentAttemptOutcome;
}

class AdmissionRevoked extends Error {
  constructor(readonly code: ProviderHealthSignal['code']) { super(code); }
}

@Injectable()
export class ProviderDispatchService {
  private readonly logger = new Logger(ProviderDispatchService.name);
  private readonly capabilities = new WeakSet<Capability>();
  private readonly successPermits = new WeakMap<EntityManager, SuccessPermit>();

  consumeSuccessPermit(manager: EntityManager, payment: Payment, generation: number, outcome: PaymentAttemptOutcome) {
    const permit = this.successPermits.get(manager);
    if (!permit || permit.paymentId !== payment.id || permit.organizationId !== payment.organization_id ||
        permit.generation !== generation || permit.outcome !== outcome) return false;
    return this.successPermits.delete(manager);
  }

  private async settleVerified<T>(
    manager: EntityManager, payment: Payment, generation: number, evidence: ProviderEvidence,
    dispatched: boolean, settle: Settlement<T>,
  ) {
    const outcome: PaymentAttemptOutcome = {
      succeeded: true, classification: 'terminal_success', transactionId: evidence.objectId,
      gatewayReference: evidence.objectId, gatewayStatus: 'succeeded',
    };
    this.successPermits.set(manager, { paymentId: payment.id, organizationId: payment.organization_id, generation, outcome });
    try {
      return await settle(manager, payment, generation, outcome, dispatched);
    } finally {
      this.successPermits.delete(manager);
    }
  }

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly config: ConfigService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGatewayPort,
    @Optional() private readonly admission = new ProviderRestoreAdmissionService(),
    @Optional() @Inject(PROVIDER_INCIDENT_INTAKE) private readonly incidentIntake?: ProviderIncidentIntake,
  ) {}

  namespace() {
    return providerNamespace(this.config.get('STRIPE_ACCOUNT_ID'), this.config.get('STRIPE_ENVIRONMENT'));
  }

  async prepare(manager: EntityManager, payment: Payment, request: ProviderRequestIdentity): Promise<void> {
    if (payment.status !== PAYMENT_STATUS.PENDING || payment.operation_kind === 'manual' ||
        payment.id !== request.paymentId || payment.organization_id !== request.organizationId) {
      throw new Error('Provider preparation requires a pending non-manual payment and its own scoped request');
    }
    await manager.getRepository(PaymentProviderOperation).insert({
      organization_id: payment.organization_id,
      payment_id: payment.id,
      provider_account_id: request.accountId,
      provider_environment: request.environment,
      provider_key: payment.idempotency_key,
      request_identity: request,
      equivalence_sha256: providerContentHash(request),
    });
  }

  // These transaction runners provide distinct fault-injection seams.
  protected runIntent<T>(work: (manager: EntityManager) => Promise<T>): Promise<T> {
    return this.dataSource.transaction(work);
  }

  protected runSettlement<T>(work: (manager: EntityManager) => Promise<T>): Promise<T> {
    return this.dataSource.transaction('READ COMMITTED', work);
  }

  protected leaseMs(): number {
    return PROVIDER_DISPATCH_DEFAULTS.leaseMs;
  }

  async dispatch<T>(
    request: PaymentChargeRequest, settle: Settlement<T>, options: { refuseBlocked?: boolean } = {},
  ): Promise<T | undefined> {
    const capability = await this.acquire(request, options.refuseBlocked === true);
    if (!capability) return undefined;
    const namespace = this.namespace();
    const health = {
      code: 'admission_refused' as const, database: capability.admission.claim.database,
      organizationId: capability.request.payment.organization_id, paymentId: capability.request.payment.id,
      operationId: capability.operation.id, generation: capability.attempt.ownership_generation,
    };
    if (!namespace || !await this.admission.admitted(capability.admission, namespace)) {
      this.capabilities.delete(capability);
      await this.reportHealth(health);
      return undefined;
    }
    if (!this.capabilities.delete(capability)) return undefined;
    if (!await this.admission.admitted(capability.admission, namespace)) {
      await this.reportHealth(health);
      return undefined;
    }
    let outcome: PaymentAttemptOutcome;
    try {
      outcome = await this.gateway.charge(capability.request);
    } catch {
      outcome = { succeeded: false, classification: 'ambiguous' };
    }
    return this.runSettlement(async (manager) => {
      if (!await this.admission.bound(capability.admission.claim, manager)) return undefined;
      await lockSettlement(manager, capability.request.payment.organization_id, capability.request.payment.id);
      const invoice = await this.lockInvoice(manager, capability.request.payment);
      if (!invoice) return undefined;
      const payment = await this.lockPayment(manager, capability.request.payment);
      if (!payment || payment.invoice_id !== invoice.id) return undefined;
      const operation = await this.lockOperation(manager, capability.operation);
      const participating = await this.participatingOperation(manager, payment);
      if (!operation || participating?.id !== operation.id ||
          !requestEquivalent(operation, capability.operation.request_identity)) return undefined;
      const current = operation.ownership_generation === capability.attempt.ownership_generation;
      const classification = outcome.classification ?? 'ambiguous';
      const evidence = outcome.evidence ?? {};
      const check = classification === 'terminal_success' && current
        ? await this.checkSuccess(manager, invoice, payment, operation, capability.attempt, evidence, 'response')
        : undefined;
      const lateDecline = current && classification === 'terminal_decline' && payment.status === PAYMENT_STATUS.SUCCEEDED &&
        evidence.source === 'response' && evidence.status === 'requires_payment_method' &&
        evidence.organizationId === payment.organization_id && evidence.paymentId === payment.id &&
        evidence.accountId === operation.provider_account_id && evidence.environment === operation.provider_environment &&
        evidence.objectId && evidence.objectId === payment.gateway_reference;
      const priorWebhookSuccess = current && classification === 'terminal_decline' && evidence.source === 'response' &&
        evidence.organizationId === payment.organization_id && evidence.paymentId === payment.id &&
        evidence.accountId === operation.provider_account_id && evidence.environment === operation.provider_environment &&
        evidence.objectId && await this.recordConflictingWebhooks(manager, operation, evidence, true);
      const materialConflict = check === 'settlement_evidence_conflict' || Boolean(lateDecline || priorWebhookSuccess);
      const recordedClass = classification === 'terminal_success' && check !== 'matched' ? 'ambiguous' : classification;
      const conflict = await this.recordTransmissions(manager, operation, capability.attempt, outcome, recordedClass, materialConflict);
      if (materialConflict || conflict) this.reportSettlementConflict(operation);
      if (current && evidence.objectId && evidence.source === 'response' &&
          evidence.organizationId === payment.organization_id && evidence.paymentId === payment.id &&
          evidence.accountId === operation.provider_account_id && evidence.environment === operation.provider_environment) {
        if (materialConflict || conflict) {
          await recordDiscrepancyEvidence(manager, operation, evidence, evidence.requestId ?? capability.attempt.id, 'response_conflict');
          await confirmDiscrepancyEvidence(manager, operation, evidence.objectId);
        } else if (classification !== 'terminal_success' &&
            (await linkedResponseAttempts(manager, operation, evidence.objectId)).length === 1) {
          await confirmDiscrepancyEvidence(manager, operation, evidence.objectId);
        }
      }
      if (!current || operation.state !== 'intent_recorded' || payment.status !== PAYMENT_STATUS.PENDING ||
          !await this.admission.admitted(capability.admission, namespace)) return undefined;
      const resultClass = conflict || recordedClass === 'not_attempted' ? 'ambiguous' : recordedClass;
      await this.setOperationState(manager, operation, `observed_${resultClass}`);
      if (resultClass === 'terminal_success') {
        return this.settleVerified(manager, payment, capability.attempt.ownership_generation, evidence, true, settle);
      }
      return settle(manager, payment, capability.attempt.ownership_generation,
        { ...outcome, classification: resultClass }, classification !== 'not_attempted');
    });
  }

  private async acquire(request: PaymentChargeRequest, refuseBlocked: boolean): Promise<Capability | undefined> {
    const namespace = this.namespace();
    if (!namespace || !this.gateway.isConfigured) return undefined;
    const admission = await this.admission.acquire(namespace);
    const paymentIdentity = { organizationId: request.payment.organization_id, paymentId: request.payment.id };
    if (!admission) {
      await this.reportHealth({ code: 'authority_unavailable', ...paymentIdentity });
      return undefined;
    }
    let capability: Capability | undefined;
    try {
      capability = await this.runIntent(async (manager) => {
        if (!await this.admission.admitted(admission, namespace, manager)) {
          throw new AdmissionRevoked('admission_refused');
        }
        const invoice = await this.lockInvoice(manager, request.payment, true);
        if (!invoice) return undefined;
        const payment = await this.lockPayment(manager, request.payment);
        if (!payment || payment.status !== PAYMENT_STATUS.PENDING || payment.invoice_id !== invoice.id ||
            payment.member_id !== invoice.member_id || payment.amount !== invoice.total_amount) return undefined;
        const operation = await this.participatingOperation(manager, payment);
        if (!operation || operation.state !== 'prepared') return undefined;
        if (!await InvoicesService.isEligibleForAutomaticCollection(manager, invoice, payment.id)) {
          if (refuseBlocked) throw new ConflictException('Invoice is ineligible for automatic collection');
          return undefined;
        }
        const methods = await manager.getRepository(PaymentMethod).createQueryBuilder('method')
          .where('method.organization_id = :organizationId AND method.member_id = :memberId AND method.is_default', {
            organizationId: payment.organization_id, memberId: payment.member_id,
          }).setLock('pessimistic_read').limit(2).getMany();
        const authoritative = { payment, currency: invoice.currency ?? null, paymentMethod: methods.length === 1 ? methods[0] : undefined };
        const requested = buildProviderRequestIdentity(namespace, { ...request, payment });
        const current = buildProviderRequestIdentity(namespace, authoritative);
        if (!requested || !current || !requestEquivalent(operation, requested) || !requestEquivalent(operation, current)) {
          this.logger.warn({ code: 'request_conflict', paymentId: payment.id, organizationId: payment.organization_id });
          return undefined;
        }
        const result = await manager.getRepository(PaymentProviderOperation).createQueryBuilder()
          .update()
          .set({
            state: 'intent_recorded',
            ownership_generation: () => 'ownership_generation + 1',
            lease_expires_at: () => "now() + (:lease * interval '1 millisecond')",
          })
          .where('id = :id AND organization_id = :org AND state = :prepared', {
            id: operation.id, org: operation.organization_id, prepared: 'prepared',
          })
          .andWhere('(lease_expires_at IS NULL OR lease_expires_at < now())')
          .setParameter('lease', this.leaseMs())
          .returning('ownership_generation')
          .execute();
        const generation: number | undefined = result.raw[0]?.ownership_generation;
        if (generation === undefined) return undefined;
        const attempts = manager.getRepository(PaymentDispatchAttempt);
        const attempt = await attempts.save(attempts.create({
          organization_id: operation.organization_id, provider_operation_id: operation.id,
          ownership_generation: generation,
        }));
        if (!await this.admission.register(admission.claim, this.attemptIdentity(payment, operation, attempt))) {
          throw new AdmissionRevoked('fencing_unverified');
        }
        if (!await this.admission.admitted(admission, namespace, manager)) {
          throw new AdmissionRevoked('admission_refused');
        }
        return { operation, attempt, request: authoritative, admission };
      });
    } catch (error) {
      if (error instanceof AdmissionRevoked) {
        await this.reportHealth({ code: error.code, database: admission.claim.database, ...paymentIdentity });
        return undefined;
      }
      throw error;
    }
    // A fulfilled transaction promise is the positive commit acknowledgement.
    if (capability) this.capabilities.add(capability);
    return capability;
  }

  async participation(manager: EntityManager, payment: Payment): Promise<{
    population: ProviderPopulation; operation?: PaymentProviderOperation;
  }> {
    const rows: { population: ProviderPopulation; operation_id: string | null }[] = await manager.query(`
      SELECT CASE
        WHEN p.operation_kind = 'manual' THEN 'P1'
        WHEN p.interaction_evidence_version IS NULL THEN 'P2'
        WHEN p.interaction_evidence_version <> 1 THEN 'P0'
        WHEN b.total = 0 THEN 'P4'
        WHEN b.total = 1 AND b.matching = 1 THEN 'P3'
        ELSE 'P5'
      END AS population, b.operation_id
      FROM "FINANCE_PAYMENTS" p
      CROSS JOIN LATERAL (
        SELECT count(*) AS total, count(*) FILTER (WHERE c1b_binding_matches(op, p)) AS matching,
          min(op.id::text) FILTER (WHERE c1b_binding_matches(op, p)) AS operation_id
        FROM "FINANCE_PAYMENT_PROVIDER_OPERATIONS" op WHERE op.payment_id = p.id
      ) b
      WHERE p.id = $1 AND p.organization_id = $2
    `, [payment.id, payment.organization_id]);
    const row = rows[0];
    if (!row) throw new Error('Missing payment provenance');
    if (row.population !== 'P3' || !row.operation_id) return { population: row.population };
    const operation = await manager.getRepository(PaymentProviderOperation).findOneBy({
      id: row.operation_id, organization_id: payment.organization_id, payment_id: payment.id,
    });
    return operation ? { population: 'P3', operation } : { population: 'P5' };
  }

  private attemptIdentity(
    payment: Payment, operation: PaymentProviderOperation, attempt: PaymentDispatchAttempt,
  ): Omit<RegisteredAttempt, 'writer' | 'deployment' | 'database'> {
    return {
      organizationId: payment.organization_id, paymentId: payment.id, operationId: operation.id,
      attemptId: attempt.id, generation: attempt.ownership_generation,
    };
  }

  async observeRecovery(
    intake: ProviderIncidentIntake, limit: number, cursor?: string,
  ): Promise<string | undefined> {
    type Row = Pick<Payment, 'id' | 'organization_id' | 'invoice_id'> & {
      operation_id: string; ownership_generation: number; state: string;
    };
    const namespace = this.namespace();
    const batch = await this.dataSource.transaction(async manager => {
      const database = await intake.identify(manager);
      if (!database) return undefined;
      const rows: Row[] = await manager.query(`
        SELECT p.id, p.organization_id, p.invoice_id, b.id AS operation_id, b.ownership_generation, b.state
        FROM "FINANCE_PAYMENT_PROVIDER_OPERATIONS" b
        JOIN "FINANCE_PAYMENTS" p ON p.id = b.payment_id AND p.organization_id = b.organization_id
        LEFT JOIN "FINANCE_INVOICES" i ON i.id = p.invoice_id AND i.organization_id = p.organization_id
        WHERE p.status = 'pending' AND p.operation_kind <> 'manual' AND p.interaction_evidence_version = 1
          AND c1b_binding_matches(b, p)
          AND (SELECT count(*) FROM "FINANCE_PAYMENT_PROVIDER_OPERATIONS" all_b WHERE all_b.payment_id = p.id) = 1
          AND ($1::uuid IS NULL OR b.id > $1::uuid)
          AND (b.state IN ('intent_recorded','observed_ambiguous') OR (b.state = 'prepared' AND (
            ${BLOCKED_PREPARED_PAYMENT}
            OR ($3::text IS NOT NULL AND (b.provider_account_id <> $3 OR b.provider_environment <> $4))
          )))
        ORDER BY b.id LIMIT $2
      `, [cursor ?? null, limit, namespace?.accountId ?? null, namespace?.environment ?? null]);
      return { database, rows };
    });
    if (!batch) {
      await this.reportHealth({ code: 'authority_unavailable' }, intake);
      return undefined;
    }
    try {
      for (const { kind: _kind, ...identity } of await intake.retryPending(batch.database, limit)) {
        await this.reportHealth({ code: 'delivery_failed', ...identity }, intake);
      }
    } catch {
      await this.reportHealth({ code: 'delivery_failed', database: batch.database }, intake);
    }
    for (const row of batch.rows) {
      const identity = {
        database: batch.database, organizationId: row.organization_id, paymentId: row.id,
        operationId: row.operation_id, generation: row.ownership_generation,
      };
      const kind = row.state === 'prepared' ? 'blocked_prepared' :
        row.state === 'intent_recorded' ? 'stranded_intent' : 'committed_ambiguity';
      const staged = await this.deliverObservation(intake, identity, kind);
      if (row.state !== 'intent_recorded' || !staged) continue;
      if (!await this.recoverIntent(row, identity)) {
        await this.reportHealth({ code: 'fencing_unverified', ...identity }, intake);
        continue;
      }
      await this.deliverObservation(intake, identity, 'committed_ambiguity');
    }
    return batch.rows.length === limit ? batch.rows.at(-1)?.operation_id : undefined;
  }

  private async deliverObservation(
    intake: ProviderIncidentIntake, identity: Omit<RecoveryObservation, 'kind'>, kind: RecoveryObservation['kind'],
  ): Promise<boolean> {
    let delivery: Awaited<ReturnType<ProviderIncidentIntake['observe']>>;
    try {
      delivery = await intake.observe({ ...identity, kind });
    } catch {
      // The scan must keep seeing the stranded intent until it can stage the observation durably.
      await this.reportHealth({ code: 'delivery_failed', ...identity }, intake);
      return false;
    }
    if (delivery === 'failed') await this.reportHealth({ code: 'delivery_failed', ...identity }, intake);
    return true;
  }

  private async reportHealth(
    signal: ProviderHealthSignal, intake: ProviderIncidentIntake | undefined = this.incidentIntake,
  ): Promise<void> {
    if (!intake) return;
    try {
      await intake.health(signal);
    } catch {
      this.logger.error(signal);
    }
  }

  async recoverIntent(
    scope: Pick<Payment, 'id' | 'organization_id' | 'invoice_id'>,
    staged?: Pick<RecoveryObservation, 'database' | 'operationId' | 'generation'>,
  ): Promise<boolean> {
    return this.dataSource.transaction(async manager => {
      const invoice = await this.lockInvoice(manager, scope);
      if (!invoice) return false;
      const payment = await this.lockPayment(manager, scope);
      if (!payment || payment.invoice_id !== invoice.id || payment.status !== PAYMENT_STATUS.PENDING) return false;
      const candidate = await this.participatingOperation(manager, payment);
      if (!candidate) return false;
      const operation = await this.lockOperation(manager, candidate);
      if (!operation || operation.state !== 'intent_recorded' || (staged &&
          (operation.id !== staged.operationId || operation.ownership_generation !== staged.generation))) return false;
      const attempt = await manager.getRepository(PaymentDispatchAttempt).findOneBy({
        organization_id: payment.organization_id, provider_operation_id: operation.id,
        ownership_generation: operation.ownership_generation,
      });
      if (!attempt || !await this.admission.verifyRecovery(
        manager, this.attemptIdentity(payment, operation, attempt), staged?.database,
      )) {
        return false;
      }
      const terminal = await manager.getRepository(PaymentProviderObservation).existsBy({
        organization_id: payment.organization_id, provider_operation_id: operation.id, attempt_id: attempt.id,
        outcome_class: In(['terminal_success', 'terminal_decline']), evidence_conflict: false,
      });
      if (terminal) return false;
      await this.setOperationState(manager, operation, 'observed_ambiguous');
      return true;
    });
  }

  private async lockInvoice(
    manager: EntityManager, scope: Pick<Payment, 'invoice_id' | 'organization_id' | 'id'>, recheckCycle = false,
  ): Promise<Invoice | null> {
    const invoices = manager.getRepository(Invoice);
    const where = { id: scope.invoice_id, organization_id: scope.organization_id };
    const before = recheckCycle ? await invoices.findOneBy(where) : undefined;
    let membership: Membership | null = null;
    if (before?.membership_id) {
      membership = await manager.getRepository(Membership).findOne({
        where: { id: before.membership_id, organization_id: scope.organization_id },
        lock: { mode: 'for_no_key_update' },
      });
      if (!membership || membership.status !== 'active' || !membership.end_date || !membership.renewal_date ||
          membership.renewal_date > new Date().toISOString().slice(0, 10)) return null;
    }
    const invoice = await invoices.createQueryBuilder('invoice').addSelect('invoice.currency')
      .where('invoice.id = :id AND invoice.organization_id = :organization_id', where)
      .setLock('pessimistic_write').getOne();
    if (recheckCycle && (!before || (before.membership_id ?? null) !== (invoice?.membership_id ?? null))) return null;
    if (membership && invoice) {
      const payment = await manager.getRepository(Payment).findOneBy({ id: scope.id, organization_id: scope.organization_id });
      if (payment?.idempotency_key !== `membership-renewal:${membership.id}:${membership.renewal_date}`) return null;
    }
    return invoice;
  }

  async observeWebhook(
    manager: EntityManager, scope: Payment, receiptId: string, settle: Settlement<unknown>,
  ): Promise<WebhookDisposition> {
    await lockSettlement(manager, scope.organization_id, scope.id);
    const receipt = await manager.getRepository(WebhookEvent).findOne({
      where: { id: receiptId, provider: 'stripe', status: 'processing' }, lock: { mode: 'pessimistic_write' },
    });
    if (!receipt || (receipt.organization_id && receipt.organization_id !== scope.organization_id)) return 'unmatched';
    const event = receipt.payload;
    if (event.id !== receipt.provider_event_id || event.type !== receipt.event_type ||
        (event.type !== 'payment_intent.succeeded' && event.type !== 'payment_intent.payment_failed')) return 'unmatched';
    const body = (event.data as { object?: unknown } | undefined)?.object;
    const evidence = observedPaymentIntent(body, event.account, event.livemode, 'webhook');
    if (evidence.paymentId !== scope.id || evidence.organizationId !== scope.organization_id) return 'unmatched';
    const invoice = await this.lockInvoice(manager, scope);
    if (!invoice) return 'unmatched';
    const payment = await this.lockPayment(manager, scope);
    if (!payment || payment.invoice_id !== invoice.id || payment.member_id !== invoice.member_id) return 'unmatched';
    const classification = event.type === 'payment_intent.succeeded' && evidence.status === 'succeeded'
      ? 'terminal_success' : 'nonterminal';
    const webhookContentConflict = receipt.error_message === WEBHOOK_CONTENT_CONFLICT;
    const candidate = await this.participatingOperation(manager, payment);
    if (!candidate || candidate.state === 'prepared') return 'unmatched';
    const operation = await this.lockOperation(manager, candidate);
    if (!operation) return 'unmatched';
    const links: { attempt_id: string }[] = evidence.objectId ? await manager.query(
      `SELECT DISTINCT d.attempt_id FROM "FINANCE_PAYMENT_PROVIDER_OBSERVATIONS" d
        WHERE d.organization_id = $1 AND d.provider_operation_id = $2
          AND d.attempt_id IS NOT NULL AND d.observation_kind = 'response'
          AND d.evidence ->> 'objectId' = $3 AND d.evidence_conflict = false
          AND (d.evidence ->> 'organizationId' IS NULL OR d.evidence ->> 'organizationId' = $1::text)
          AND (d.evidence ->> 'paymentId' IS NULL OR d.evidence ->> 'paymentId' = $4)
          AND (d.evidence ->> 'accountId' IS NULL OR d.evidence ->> 'accountId' = $5)
          AND (d.evidence ->> 'environment' IS NULL OR d.evidence ->> 'environment' = $6)`,
      [operation.organization_id, operation.id, evidence.objectId, payment.id,
        operation.provider_account_id, operation.provider_environment],
    ) : [];
    const attempts = manager.getRepository(PaymentDispatchAttempt);
    const attempt = links.length === 1 ? await attempts.findOneBy({
      id: links[0].attempt_id, organization_id: operation.organization_id, provider_operation_id: operation.id,
    }) : null;
    if (!attempt) return links.length ? 'ambiguous' : 'unmatched';
    if (attempt.ownership_generation !== operation.ownership_generation) return 'ambiguous';

    if (classification === 'terminal_success') {
      const check = await this.checkSuccess(manager, invoice, payment, operation, attempt, evidence, 'webhook',
        webhookContentConflict);
      const conflict = check === 'settlement_evidence_conflict';
      const existingTransition = operation.state !== 'observed_terminal_decline' && operation.state !== 'observed_ambiguous';
      // Preserve the C1B inbox-only disposition when no existing transition is
      // available. A proven conflict still needs to be surfaced.
      if (!existingTransition && !conflict) return 'ambiguous';
      const accepted = check === 'matched';
      await this.appendObservation(manager, operation, attempt.id, 'webhook', accepted ? classification : 'ambiguous',
        evidence, null, conflict);
      if (conflict && evidence.objectId) {
        await recordDiscrepancyEvidence(manager, operation, evidence, webhookEvidenceId(receipt.provider_event_id),
          'terminal_outcome_conflict');
        await confirmDiscrepancyEvidence(manager, operation, evidence.objectId);
        this.reportSettlementConflict(operation);
      }
      if (!accepted) return check;
      if (payment.status === PAYMENT_STATUS.PENDING) {
        await this.setOperationState(manager, operation, 'observed_terminal_success');
        await this.settleVerified(manager, payment, attempt.ownership_generation, evidence, false, settle);
      }
      return 'matched';
    }

    if (operation.state === 'observed_terminal_decline' || operation.state === 'observed_ambiguous') return 'ambiguous';
    await this.appendObservation(manager, operation, attempt.id, 'webhook', classification, evidence, null);
    return 'matched';
  }

  private async checkSuccess(
    manager: EntityManager, invoice: Invoice, payment: Payment, operation: PaymentProviderOperation,
    attempt: PaymentDispatchAttempt, supplied: ProviderEvidence, source: 'response' | 'webhook',
    webhookContentConflict = false,
  ): Promise<SuccessCheck> {
    const evidence = projectProviderEvidence(supplied);
    const frozen = operation.request_identity;
    if (invoice.id !== payment.invoice_id || invoice.organization_id !== payment.organization_id ||
        invoice.member_id !== payment.member_id || !requestEquivalent(operation, frozen) ||
        evidence.source !== source || !evidence.objectId || evidence.status !== 'succeeded' ||
        evidence.organizationId !== payment.organization_id || evidence.paymentId !== payment.id ||
        evidence.accountId !== operation.provider_account_id || evidence.environment !== operation.provider_environment) {
      return 'settlement_evidence_unverifiable';
    }

    const prior = await manager.getRepository(PaymentProviderObservation).findBy({
      organization_id: operation.organization_id, provider_operation_id: operation.id, attempt_id: attempt.id,
    });
    const objects = new Set(prior.filter(row => row.observation_kind === 'response' && !row.evidence_conflict)
      .flatMap(row => row.evidence.objectId ? [row.evidence.objectId] : []));
    // A first authenticated direct response is linked by its committed attempt.
    // A webhook has already proved its object linkage before reaching this check.
    const objectId = objects.values().next().value ?? evidence.objectId;
    const verdict = compareSettlementEvidence({
      local: { organizationId: payment.organization_id, paymentId: payment.id,
        amount: payment.amount, currency: invoice.currency, objectId },
      request: frozen, observation: evidence,
    });
    if (verdict.status === 'mismatch') return 'settlement_evidence_conflict';
    const conflictInInbox = verdict.status === 'facts_match' && await this.recordConflictingWebhooks(manager, operation, evidence);
    if (objects.size > 1 || objectId !== evidence.objectId || webhookContentConflict || conflictInInbox ||
        prior.some(row => row.evidence_conflict || row.outcome_class === 'terminal_decline') ||
        operation.state === 'observed_terminal_decline') {
      return 'settlement_evidence_conflict';
    }

    if (verdict.status !== 'facts_match') return 'settlement_evidence_unverifiable';

    if (payment.status === PAYMENT_STATUS.PENDING &&
        (invoice.total_amount !== payment.amount ||
          !await InvoicesService.isEligibleForAutomaticCollection(manager, invoice, payment.id))) {
      return 'settlement_evidence_unverifiable';
    }
    return 'matched';
  }

  private async recordConflictingWebhooks(
    manager: EntityManager, operation: PaymentProviderOperation, evidence: ProviderEvidence, responseDeclined = false,
  ): Promise<boolean> {
    if (!evidence.objectId) return false;
    // The payment gate is held. Intake cannot add a receipt or conflict marker
    // between this committed read and the outcome transaction's commit.
    const rows = await manager.query<{
      payload: { data?: { object?: unknown }; account?: unknown; livemode?: unknown };
      error_message: string | null; provider_event_id: string;
    }[]>(`SELECT e.payload, e.error_message, e.provider_event_id
      FROM "FINANCE_WEBHOOK_EVENTS" e
      WHERE e.provider = 'stripe' AND e.event_type = 'payment_intent.succeeded'
        AND e.payload ->> 'account' = $1 AND e.payload -> 'livemode' = to_jsonb($2::boolean)
        AND e.payload #>> '{data,object,id}' = $3
        AND e.payload #>> '{data,object,metadata,organizationId}' = $4
        AND e.payload #>> '{data,object,metadata,paymentId}' = $5
    `, [operation.provider_account_id, operation.provider_environment === 'live',
      evidence.objectId, operation.organization_id, operation.payment_id]);
    let conflict = false;
    for (const row of rows) {
      const observed = observedPaymentIntent(row.payload.data?.object, row.payload.account, row.payload.livemode, 'webhook');
      const marked = row.error_message === WEBHOOK_CONTENT_CONFLICT;
      const terminal = observed.environment === evidence.environment && observed.status === 'succeeded' &&
        observed.amount !== undefined && observed.currency !== undefined && observed.capturedAmount !== undefined;
      const mismatch = evidence.amount !== undefined && evidence.currency !== undefined && evidence.capturedAmount !== undefined &&
        (observed.amount !== evidence.amount || observed.currency !== evidence.currency ||
          observed.capturedAmount !== evidence.capturedAmount);
      if (!marked && !(terminal && (responseDeclined || mismatch))) continue;
      conflict = true;
      await recordDiscrepancyEvidence(manager, operation, observed, webhookEvidenceId(row.provider_event_id),
        marked ? 'webhook_content_conflict' : responseDeclined ? 'terminal_outcome_conflict' : 'webhook_amount_conflict');
    }
    await confirmDiscrepancyEvidence(manager, operation, evidence.objectId);
    return conflict;
  }

  private reportSettlementConflict(operation: PaymentProviderOperation) {
    this.logger.error({ code: 'provider_settlement_evidence_conflict', organizationId: operation.organization_id,
      paymentId: operation.payment_id, operationId: operation.id });
  }

  private async participatingOperation(manager: EntityManager, payment: Payment) {
    return (await this.participation(manager, payment)).operation;
  }

  private lockPayment(manager: EntityManager, payment: Pick<Payment, 'id' | 'organization_id'>) {
    return manager.getRepository(Payment).findOne({
      where: { id: payment.id, organization_id: payment.organization_id }, lock: { mode: 'pessimistic_write' },
    });
  }

  private lockOperation(manager: EntityManager, operation: PaymentProviderOperation) {
    return manager.getRepository(PaymentProviderOperation).findOne({
      where: { id: operation.id, organization_id: operation.organization_id }, lock: { mode: 'pessimistic_write' },
    });
  }

  private async setOperationState(manager: EntityManager, operation: PaymentProviderOperation, state: ProviderOperationState) {
    await manager.getRepository(PaymentProviderOperation).update({
      id: operation.id, organization_id: operation.organization_id, ownership_generation: operation.ownership_generation,
    }, { state, lease_expires_at: null });
  }

  private async recordTransmissions(
    manager: EntityManager, operation: PaymentProviderOperation, attempt: PaymentDispatchAttempt,
    outcome: PaymentAttemptOutcome, classification: ProviderOutcomeClass, materialConflict = false,
  ): Promise<boolean> {
    let conflict = false;
    const transmissions = outcome.transmissions ?? [];
    for (const transmission of transmissions) {
      const last = transmission === transmissions.at(-1);
      const response = last ? outcome.evidence ?? transmission.response : transmission.response;
      const foundConflict = await this.appendObservation(
        manager, operation, attempt.id, response ? 'response' : 'transport',
        response && last ? classification : 'ambiguous', response ?? {}, transmission.number, last && materialConflict,
      );
      conflict ||= foundConflict;
    }
    if (!transmissions.length && outcome.evidence && classification !== 'not_attempted') {
      conflict = await this.appendObservation(manager, operation, attempt.id, 'response', classification, outcome.evidence, null, materialConflict);
    }
    return conflict;
  }

  private async appendObservation(
    manager: EntityManager, operation: PaymentProviderOperation, attemptId: string | null,
    kind: PaymentProviderObservation['observation_kind'], classification: ProviderOutcomeClass,
    evidence: ProviderEvidence, transmissionNo: number | null, materialConflict = false,
  ): Promise<boolean> {
    const observations = manager.getRepository(PaymentProviderObservation);
    const sanitized = projectProviderEvidence(evidence);
    const contentHash = providerContentHash(sanitized);
    const requestId = sanitized.requestId ?? null;
    const conflict = materialConflict || Boolean(requestId && kind === 'response' && await observations.createQueryBuilder('d')
      .where('d.organization_id = :org AND d.provider_operation_id = :op AND d.attempt_id = :attemptId', {
        org: operation.organization_id, op: operation.id, attemptId,
      })
      .andWhere("d.observation_kind = 'response' AND d.provider_request_id = :requestId AND d.content_sha256 <> :contentHash",
        { requestId, contentHash }).getExists());
    await observations.createQueryBuilder().insert().values({
      organization_id: operation.organization_id, provider_operation_id: operation.id, attempt_id: attemptId,
      observation_kind: kind, outcome_class: classification, transmission_no: transmissionNo, provider_request_id: requestId,
      content_sha256: contentHash, evidence_conflict: conflict, evidence: sanitized,
    }).orIgnore().execute();
    return conflict;
  }
}
