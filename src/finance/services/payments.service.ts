import { lockSettlement } from '../settlement-serialization';
import {
  Inject,
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  ConflictException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import { Invoice } from '../entities/invoice.entity';
import { Payment } from '../entities/payment.entity';
import { WebhookEvent } from '../entities/webhook-event.entity';
import { PaymentMethod } from '../entities/payment-method.entity';
import { RenewalReconciliationObservation } from '../entities/renewal-reconciliation-observation.entity';
import { Membership } from '../../memberships/entities/membership.entity';
import { MembershipHistory } from '../../memberships/entities/membership-history.entity';
import { CreatePaymentDto } from '../dto/create-payment.dto';
import { QueryPaymentDto } from '../dto/query-payment.dto';
import { TenantContextService } from '../../shared/tenant/tenant-context.service';
import { OutboxService } from '../../shared/outbox/outbox.service';
import { InvoicesService } from './invoices.service';
import { PAYMENT_GATEWAY, PaymentAttemptOutcome, PaymentGatewayPort } from './payment-gateway.port';
import { BLOCKED_PREPARED_PAYMENT, ProviderDispatchService, WebhookDisposition } from './provider-dispatch.service';
import { buildProviderRequestIdentity, ProviderEvidence } from '../provider-identity';
import { isProviderRequestRefusal } from '../provider-money';
import { PaymentMethodsService } from './payment-methods.service';
import { isUniqueViolation } from '../../shared/utils/unique-violation';
import {
  MANUAL_KEY_PREFIX,
  PAYMENT_OPERATION_KIND,
  PaymentRequestFacts,
  REQUEST_BINDING_VERSION,
  buildRequestBinding,
  classifyReplay,
  isChargeableOperationKind,
  normalizeIdempotencyKey,
  storedIdentityOf,
} from '../payment-identity';
import {
  FINANCE_EVENT_TYPES,
  FINANCE_EVENT_VERSION,
  INVOICE_STATUS,
  INVOICE_STATUS_MESSAGES,
  PAYABLE_INVOICE_STATUSES,
  PAYMENT_STATUS,
  PAYMENT_RETRY_DEFAULTS,
  VALID_INVOICE_TRANSITIONS,
  paymentRetryDelayMs,
  toMoneyInput,
} from '../finance.constants';
import * as money from '../money';

/**
 * Structural mirrors of the finance event payloads in
 * packages/contracts/src/events/finance.events.ts (which mirror
 * `docs/event-contracts.md` §Finance Events).
 */
interface PaymentSucceededPayloadShape extends Record<string, unknown> {
  paymentId: string;
  invoiceId: string;
  amount: string;
  paymentMethod: string;
  transactionId?: string;
  paymentDate: string;
}

interface PaymentFailedPayloadShape extends Record<string, unknown> {
  paymentId: string;
  invoiceId: string;
  amount: string;
  failureReason: string;
  failureCode: string;
  paymentDate: string;
}

@Injectable()
export class PaymentsService {
  constructor(
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,
    @InjectRepository(Invoice)
    private readonly invoiceRepository: Repository<Invoice>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly tenantContextService: TenantContextService,
    private readonly outboxService: OutboxService,
    private readonly invoicesService: InvoicesService,
    @Optional()
    private readonly paymentMethodsService: PaymentMethodsService,
    @Optional() @Inject(PAYMENT_GATEWAY) _gateway?: PaymentGatewayPort,
    @Optional() private readonly dispatcher?: ProviderDispatchService,
    @Optional() private readonly config?: ConfigService,
  ) {}

  /** Authorized organization, mirroring InvoicesService.resolveAuthorizedOrg. */
  private async resolveAuthorizedOrg(): Promise<string> {
    const currentOrgId = await this.tenantContextService.getCurrentOrganizationId();
    if (currentOrgId) return currentOrgId;
    const requestedOrgId = await this.tenantContextService.getRequestedOrganizationId();
    if (!requestedOrgId) throw new ForbiddenException('Organization context required');
    return this.tenantContextService.requireOrganizationAccess(requestedOrgId);
  }

  /**
   * Record a successful payment against an invoice
   * (`POST /v1/invoices/{id}/payments`).
   *
   * ## Order of operations (WP-04C1A, PI-09)
   *
   *   0. authorize the organization — before ANY key lookup;
   *   1. open the transaction and take the invoice row lock, which is both the scoped
   *      ownership check and the serialization point for the invoice;
   *   2. decide the same-key request — inside that lock, BEFORE eligibility;
   *   3. invoice state check (only issued/partially paid invoices are payable);
   *   4. over-payment rejection against the *derived* outstanding balance;
   *   5. payment insert, carrying the trusted kind and the versioned request binding;
   *   6. invoice status transition (partially_paid / paid);
   *   7. `PaymentSucceeded.v1` enqueue on the same transaction.
   *
   * Steps 0 and 2 are C1A's reordering of a key lookup that used to run before the
   * invoice was resolved. Authorization and target ownership now precede the lookup, so
   * a key cannot be probed for an invoice the caller cannot see, and the replay decision
   * happens under the same lock that serializes that invoice's payments.
   *
   * ## What a same-key request means (see `payment-identity.ts`)
   *
   * - equivalent request → the stored payment, 201, **zero** writes and events (PI-07),
   *   including after the invoice settled;
   * - different or unverifiable request → generic **409**, no write, no disclosure
   *   (PI-04…PI-06, PI-08, PI-12, PI-13). A historical row is `operation_kind='unknown'`
   *   and is unverifiable by construction: its replay is refused, not reconstructed.
   *
   * The client never supplies a status: a manual front-desk recording is money that has
   * already changed hands, so it is written directly as `succeeded` and is excluded from
   * gateway charging (PI-14).
   */
  async recordForInvoice(invoiceId: string, dto: CreatePaymentDto): Promise<Payment> {
    const organizationId = await this.resolveAuthorizedOrg();
    const amount = toMoneyInput(dto.amount);
    // PI-11: trim, keep case, never re-generate a supplied key; an absent or blank key
    // creates a fresh identity exactly as before.
    const requestedKey = normalizeIdempotencyKey(dto.idempotency_key);
    const idempotencyKey = requestedKey ?? `${MANUAL_KEY_PREFIX}${invoiceId}:${randomUUID()}`;
    const paymentDate = dto.payment_date ? new Date(dto.payment_date) : new Date();

    try {
      return await this.dataSource.transaction(async (manager) => {
        const paymentRepository = manager.getRepository(Payment);

        // PI-09: resolve and lock the target invoice under the authorized organization
        // BEFORE examining the key. A foreign or unknown invoice is a 404 here, not a
        // key-resolution opportunity.
        const invoice = await this.invoicesService.loadInvoiceForUpdate(
          manager,
          invoiceId,
          organizationId,
        );

        const facts: PaymentRequestFacts = {
          organizationId,
          kind: PAYMENT_OPERATION_KIND.MANUAL,
          invoiceId: invoice.id,
          memberId: invoice.member_id,
          amountCanonical: amount,
          paymentMethod: dto.payment_method,
          reference: dto.transaction_id,
          paymentDateInput: dto.payment_date,
          paymentDate,
        };

        if (requestedKey) {
          const existing = await paymentRepository.findOne({
            where: { idempotency_key: requestedKey, organization_id: organizationId },
          });
          // PI-07 / PI-08: an equivalent replay returns the stored payment; anything
          // else is a conflict, decided before eligibility so a settled invoice can
          // still answer its own replay.
          if (existing) return this.resolveReplay(existing, facts);
        }

        await InvoicesService.assertNoUnresolvedProviderIntent(manager, invoice);

        if (!PAYABLE_INVOICE_STATUSES.includes(invoice.status)) {
          throw new BadRequestException(
            INVOICE_STATUS_MESSAGES[invoice.status] ??
              `Invoice is '${invoice.status}' and cannot accept a payment`,
          );
        }

        const totals = await this.invoicesService.paymentTotalsByInvoice(
          organizationId,
          [invoice.id],
          manager,
        );
        const alreadyPaid = totals.get(invoice.id) ?? '0.00';
        // P3-02: a credit note reduces what the member still owes, so it must also
        // lower the ceiling an over-payment is measured against. Without this, a
        // credited invoice would accept more money than it is owed — the guard
        // would compare against the un-credited total.
        const credits = await this.invoicesService.creditNoteTotalsByInvoice(
          organizationId,
          [invoice.id],
          manager,
        );
        const alreadyCredited = credits.get(invoice.id) ?? '0.00';
        // The subtraction itself belongs to `InvoicesService.outstanding()`: this
        // ceiling and the API's `outstanding_amount` are now the same expression
        // rather than two copies that have to be kept in step by hand. It floors at
        // zero, so an invoice whose credits already cover it reports exactly 0.00
        // and falls into the "no outstanding balance" branch below.
        const outstanding = InvoicesService.outstanding(
          invoice.total_amount,
          alreadyPaid,
          alreadyCredited,
        );

        if (money.lessThanOrEqual(money.parseMoney(outstanding, 'outstanding'), money.zero())) {
          throw new BadRequestException('Invoice has no outstanding balance');
        }
        if (money.greaterThan(money.parseMoney(amount, 'payment amount'), money.parseMoney(outstanding, 'outstanding'))) {
          // Over-payments are still rejected, not absorbed (P3-02 did not change
          // this): an over-payment is not a payment, and accepting one would
          // silently create a credit balance nothing in the schema represents —
          // `FINANCE_CREDIT_NOTES` reduces an invoice, it does not hold member
          // credit. The message names the real remedies instead of "out of scope".
          throw new BadRequestException(
            `Payment amount ${amount} exceeds the outstanding balance ${outstanding}; ` +
              'reduce the amount, or reduce the invoice with a credit note ' +
              '(POST /v1/invoices/{id}/credit-notes)',
          );
        }

        // WP-04C1A (PI-02/PI-03): the trusted writer stamps the classification and the
        // complete request binding on the row it creates. A row written here can never
        // be classified `unknown`, so its replay is always decidable.
        const binding = buildRequestBinding(facts);

        const payment = await paymentRepository.save(
          paymentRepository.create({
            organization_id: organizationId,
            branch_id: invoice.branch_id ?? null,
            member_id: invoice.member_id,
            invoice_id: invoice.id,
            payment_method: dto.payment_method,
            transaction_id: dto.transaction_id ?? null,
            amount,
            payment_date: paymentDate,
            status: PAYMENT_STATUS.SUCCEEDED,
            idempotency_key: idempotencyKey,
            operation_kind: PAYMENT_OPERATION_KIND.MANUAL,
            request_binding: binding,
            request_binding_version: REQUEST_BINDING_VERSION,
            retry_count: 0,
            last_attempt_at: paymentDate,
            next_retry_at: null,
            last_failure_reason: null,
          }),
        );

        await this.applySuccessfulPaymentToInvoice(manager, invoice, organizationId, 'manual');

        const payload: PaymentSucceededPayloadShape = {
          paymentId: payment.id,
          invoiceId: invoice.id,
          amount: payment.amount,
          paymentMethod: payment.payment_method,
          paymentDate: payment.payment_date.toISOString(),
          ...(payment.transaction_id ? { transactionId: payment.transaction_id } : {}),
        };

        await this.outboxService.saveEventEnvelope(
          FINANCE_EVENT_TYPES.PAYMENT_SUCCEEDED, // docs/event-contracts.md §PaymentSucceeded.v1
          FINANCE_EVENT_VERSION,                 // EVENT_VERSIONS.V1
          organizationId,                        // authorized org (server-derived, never from a DTO)
          payload,
          invoice.id,                            // correlationId = invoice id (money trail of that invoice)
          undefined,                             // causationId: not used for this event
          manager,                               // transaction-scoped: atomic with the payment row
        );

        return payment;
      });
    } catch (error) {
      // WP-04C1A (PI-08, PI-10): the global unique index still arbitrates concurrent
      // same-key writers, but the loser no longer assumes the winner was its own
      // request. Two outcomes are possible and both are decidable:
      //   - the winner is this organization's row  → decide the replay (201 or 409);
      //   - no row exists in this organization     → the key belongs to another tenant,
      //     so this is a named global collision with no authorized winner: generic 409.
      //     Never a 500, and never a lookup outside the authorized organization.
      if (requestedKey && isUniqueViolation(error)) {
        const existing = await this.paymentRepository.findOne({
          where: { idempotency_key: requestedKey, organization_id: organizationId },
        });
        if (existing) {
          return this.resolveReplay(existing, {
            organizationId,
            kind: PAYMENT_OPERATION_KIND.MANUAL,
            invoiceId,
            // The invoice row was not loaded on this path, so the member is taken from
            // the stored row's own organization-scoped identity below rather than
            // guessed: `resolveReplay` never compares `member_id`.
            memberId: existing.member_id,
            amountCanonical: amount,
            paymentMethod: dto.payment_method,
            reference: dto.transaction_id,
            paymentDateInput: dto.payment_date,
            paymentDate,
          });
        }
        throw this.incompatibleRequest();
      }
      throw error;
    }
  }

  /**
   * Decide a same-key request against the row that already owns the key.
   *
   * PI-07: an equivalent request returns the stored payment — the caller's 201, with no
   * additional write, no additional event and no state change (the invoice status is the
   * one the first request produced, even if it has since settled further).
   *
   * PI-08: everything else is the generic conflict. The message is deliberately
   * identical for every conflict reason and names neither the stored amount, the stored
   * invoice, the winning organization nor the key, so a caller cannot use the error as a
   * probe for another tenant's data.
   */
  private resolveReplay(existing: Payment, facts: PaymentRequestFacts): Payment {
    const verdict = classifyReplay(storedIdentityOf(existing), facts);
    if (verdict.outcome === 'replay') return existing;
    throw this.incompatibleRequest();
  }

  /** The single generic 409 used for every incompatible or unverifiable reuse (PI-08). */
  private incompatibleRequest(): ConflictException {
    return new ConflictException(
      'This idempotency key is already bound to a different payment request',
    );
  }

  /**
   * Move an invoice to its post-payment state.
   *
   * The balance is RECOMPUTED from succeeded payments after the insert (never
   * from a counter), so the invoice status always reflects the payments table —
   * including when several payments land one after another.
   */
  private async applySuccessfulPaymentToInvoice(
    manager: EntityManager,
    invoice: Invoice,
    organizationId: string,
    source: 'manual' | 'gateway',
  ): Promise<Invoice> {
    const totals = await this.invoicesService.paymentTotalsByInvoice(
      organizationId,
      [invoice.id],
      manager,
    );
    const amountPaid = totals.get(invoice.id) ?? '0.00';
    // P3-02: an invoice is settled when nothing is left owed on it, and a credit
    // note reduces what is owed exactly as a payment does (Model A puts the credit
    // in the derived balance). Judging this on payments alone would leave a
    // credited invoice permanently stuck in `partially_paid`, because the
    // over-payment guard refuses the extra payment that would otherwise be needed
    // to cross `total_amount`. With no credit notes this is arithmetically
    // identical to the Phase 1 rule, so invoices with no credit notes are
    // arithmetically unaffected.
    const credits = await this.invoicesService.creditNoteTotalsByInvoice(
      organizationId,
      [invoice.id],
      manager,
    );
    const amountCredited = credits.get(invoice.id) ?? '0.00';
    // "Settled" means "nothing left owed", so it is read from the same
    // `outstanding()` the API reports rather than from a second, payments-plus-
    // credits sum kept in step by hand. `outstanding()` floors at zero, so `<= 0`
    // is the settled test and the two can no longer disagree about the border
    // case where credits alone cover the invoice.
    const remaining = InvoicesService.outstanding(
      invoice.total_amount,
      amountPaid,
      amountCredited,
    );
    const fullyPaid = money.lessThanOrEqual(money.parseMoney(remaining, 'remaining'), money.zero());
    const nextStatus = fullyPaid ? INVOICE_STATUS.PAID : INVOICE_STATUS.PARTIALLY_PAID;

    const allowed = VALID_INVOICE_TRANSITIONS[invoice.status] ?? [];
    // A newly recorded manual payment can reduce the receivable while leaving it open.
    const continuedPartial = source === 'manual' &&
      invoice.status === INVOICE_STATUS.PARTIALLY_PAID && nextStatus === INVOICE_STATUS.PARTIALLY_PAID;
    if (!continuedPartial && !allowed.includes(nextStatus)) {
      throw new BadRequestException(
        `Invalid invoice transition from '${invoice.status}' to '${nextStatus}'`,
      );
    }

    const paidAt = fullyPaid ? invoice.paid_at ?? new Date() : null;
    await manager
      .getRepository(Invoice)
      .update({ id: invoice.id, organization_id: organizationId }, { status: nextStatus, paid_at: paidAt });

    return { ...invoice, status: nextStatus, paid_at: paidAt };
  }

  /** Paginated payment list (tenant-scoped, newest first). */
  async findAll(query: QueryPaymentDto): Promise<{
    data: Payment[];
    total: number;
    page: number;
    limit: number;
  }> {
    const organizationId = await this.resolveAuthorizedOrg();
    const page = query.page && query.page > 0 ? query.page : 1;
    const limit = query.limit && query.limit > 0 ? query.limit : 20;

    const where: Record<string, unknown> = { organization_id: organizationId };
    if (query.invoice_id) where.invoice_id = query.invoice_id;
    if (query.member_id) where.member_id = query.member_id;
    if (query.branch_id) where.branch_id = query.branch_id;
    if (query.status) where.status = query.status;

    const [data, total] = await this.paymentRepository.findAndCount({
      where: where as never,
      order: { payment_date: 'DESC' },
      take: limit,
      skip: (page - 1) * limit,
    });

    return { data, total, page, limit };
  }

  /** Single payment, scoped to the authorized organization. */
  async findOne(id: string): Promise<Payment> {
    const organizationId = await this.resolveAuthorizedOrg();
    const payment = await this.paymentRepository.findOne({
      where: { id, organization_id: organizationId },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    return payment;
  }

  /**
   * WP-04C2-P4 — the authoritative currency of the transaction being collected.
   *
   * A payment has no currency column (CUR-02: it inherits through the invoice
   * foreign key), so the denomination comes from the immutable
   * `FINANCE_INVOICES.currency` snapshot — the membership's `currency_at_signup`
   * for a sale/renewal invoice, the organization's billing currency at creation
   * for a standalone desk invoice. It is read here, at charge time, and NOT from
   * `TENANCY_ORGANIZATIONS.currency`: a current setting must never re-denominate
   * an established transaction (CUR-04/CUR-10), and the two can legitimately
   * disagree for a legacy row.
   *
   * The read is tenant-scoped by the payment's own `organization_id` (taken from
   * the row, never from a request), takes NO lock — the value is immutable and a
   * network call must never hold a database lock — and selects the column
   * explicitly because it is `select: false` in the entity.
   *
   * `null` means **currency unknown** and travels to the gateway as unknown; it is
   * never substituted with the organization currency, a branch currency or a
   * provider default.
   */
  private async resolveAuthoritativePaymentCurrency(
    payment: Payment,
    source: DataSource | EntityManager = this.dataSource,
  ): Promise<string | null> {
    const row: { currency: string | null } | undefined = await source
      .createQueryBuilder()
      .select('invoice.currency', 'currency')
      .from('FINANCE_INVOICES', 'invoice')
      .where('invoice.id = :invoiceId AND invoice.organization_id = :organizationId', {
        invoiceId: payment.invoice_id,
        organizationId: payment.organization_id,
      })
      .getRawOne();
    return row?.currency ?? null;
  }

  async process(id: string): Promise<Payment> {
    const organizationId = await this.resolveAuthorizedOrg();
    const payment = await this.paymentRepository.findOne({ where: { id, organization_id: organizationId } });
    if (!payment) throw new NotFoundException('Payment not found');
    if (payment.status !== PAYMENT_STATUS.PENDING) return payment;
    // WP-04C1A (PI-14): a manual recording is money that has already changed hands. It
    // is written `succeeded`, so the status check above already returns it — this guard
    // states the rule instead of relying on that coincidence, and holds even if a manual
    // row is ever left pending by a future change.
    if (!isChargeableOperationKind(payment.operation_kind)) {
      throw new BadRequestException(
        'A manual recording is not chargeable; only pending gateway operations are sent to the provider',
      );
    }
    const savedPaymentMethod = await this.paymentMethodsService.getDefaultPaymentMethod(payment.member_id);
    if (!savedPaymentMethod) {
      throw new BadRequestException('NO_SAVED_PAYMENT_METHOD');
    }
    await this.dispatchPayment(payment, savedPaymentMethod, new Date(), true);
    return this.paymentRepository.findOneOrFail({ where: { id, organization_id: organizationId } });
  }

  /** Called inside the same transaction that creates a new ordinary renewal. */
  async prepareRenewalPayment(manager: EntityManager, payment: Payment): Promise<Payment> {
    if (payment.status !== PAYMENT_STATUS.PENDING || payment.operation_kind !== PAYMENT_OPERATION_KIND.RENEWAL) {
      throw new ConflictException('An automatic renewal payment must start pending');
    }
    const invoice = await this.invoicesService.loadInvoiceForUpdate(manager, payment.invoice_id, payment.organization_id);
    if (invoice.member_id !== payment.member_id || invoice.total_amount !== payment.amount ||
        !await InvoicesService.isEligibleForAutomaticCollection(manager, invoice)) {
      throw new ConflictException('Renewal deferred: invoice is ineligible for automatic collection');
    }
    const namespace = this.dispatcher?.namespace();
    if (!namespace || !this.dispatcher) throw new ConflictException('Renewal deferred: provider namespace unavailable');
    const paymentMethod = await manager.getRepository(PaymentMethod).findOneBy({
      organization_id: payment.organization_id, member_id: payment.member_id, is_default: true,
    });
    if (!paymentMethod) throw new ConflictException('Renewal deferred: no eligible default payment method');
    // The invoice currency is hidden from the public projection. The caller's
    // manager can read the persisted snapshot even for a newly inserted invoice.
    const currency = await this.resolveAuthoritativePaymentCurrency(payment, manager);
    payment.id = randomUUID();
    let request;
    try {
      request = buildProviderRequestIdentity(namespace, { payment, currency, paymentMethod });
    } catch (error) {
      if (!isProviderRequestRefusal(error)) throw error;
      throw new ConflictException('Renewal deferred: invoice amount or currency is not provider eligible', { cause: error });
    }
    if (!request) throw new ConflictException('Renewal deferred: no eligible default payment method');
    const saved = await manager.getRepository(Payment).save(payment);
    await this.dispatcher.prepare(manager, saved, request);
    return saved;
  }

  /** WORKER-ONLY. Select a method in the payment tenant and use the same dispatch capability. */
  async attemptWithSavedMethod(
    payment: Payment,
    now: Date = new Date(),
    _maxAttempts?: number,
  ): Promise<{ status: string; retryCount: number; exhausted: boolean; rescheduled?: boolean; applied?: boolean }> {
    const current = await this.paymentRepository.findOne({
      where: { id: payment.id, organization_id: payment.organization_id },
    });
    const unchanged = {
      status: current?.status ?? PAYMENT_STATUS.FAILED,
      retryCount: current?.retry_count ?? 0,
      exhausted: false,
    };
    if (!current || current.status !== PAYMENT_STATUS.PENDING ||
        !isChargeableOperationKind(current.operation_kind) || (current.next_retry_at && current.next_retry_at > now)) {
      return unchanged;
    }
    const method = await this.paymentMethodsService.getDefaultPaymentMethodForOrganization(current.member_id, current.organization_id);
    if (!method) return unchanged;
    const applied = await this.dispatchPayment(current, method, now);
    return applied ? { ...applied, applied: true } : unchanged;
  }

  private async dispatchPayment(payment: Payment, paymentMethod: PaymentMethod, now: Date, refuseBlocked = false) {
    if (!this.dispatcher) return undefined;
    const currency = await this.resolveAuthoritativePaymentCurrency(payment);
    try {
      const request = { payment, currency, paymentMethod };
      const settle = (manager: EntityManager, locked: Payment, generation: number,
        outcome: PaymentAttemptOutcome, dispatched: boolean) =>
        this.applyGatewayOutcome(manager, locked.id, outcome, { generation, now, dispatched, locked });
      return await (refuseBlocked
        ? this.dispatcher.dispatch(request, settle, { refuseBlocked })
        : this.dispatcher.dispatch(request, settle));
    } catch (error) {
      if (!isProviderRequestRefusal(error)) throw error;
      return undefined;
    }
  }

  /**
   * WORKER-ONLY: pending payments whose retry is due, across ALL organizations.
   *
   * Background workers hold no request/tenant context (there is no authenticated
   * user), so this lookup is intentionally not tenant-scoped; every write that
   * follows is scoped by the payment row's own `organization_id`.
   */
  async findDueRetries(now: Date, limit: number): Promise<Payment[]> {
    const namespace = this.dispatcher?.namespace();
    if (!namespace) return [];
    return this.paymentRepository
      .createQueryBuilder('payment')
      .where('payment.status = :status', { status: PAYMENT_STATUS.PENDING })
      .andWhere('(payment.next_retry_at IS NULL OR payment.next_retry_at <= :now)', { now })
      .andWhere("payment.operation_kind <> 'manual' AND payment.interaction_evidence_version = 1")
      .andWhere(`EXISTS (
        SELECT 1 FROM "FINANCE_PAYMENT_PROVIDER_OPERATIONS" b
        JOIN "FINANCE_INVOICES" i ON i.id = payment.invoice_id AND i.organization_id = payment.organization_id
        JOIN "FINANCE_PAYMENTS" p ON p.id = payment.id AND p.organization_id = payment.organization_id
        WHERE b.payment_id = p.id AND b.organization_id = p.organization_id
          AND b.state = 'prepared' AND (b.lease_expires_at IS NULL OR b.lease_expires_at < now())
          AND c1b_binding_matches(b, p)
          AND b.provider_account_id = :accountId AND b.provider_environment = :environment
          AND (SELECT count(*) FROM "FINANCE_PAYMENT_PROVIDER_OPERATIONS" all_b WHERE all_b.payment_id = p.id) = 1
          AND NOT (${BLOCKED_PREPARED_PAYMENT})
      )`, namespace)
      .orderBy('payment.next_retry_at', 'ASC', 'NULLS FIRST')
      .addOrderBy('payment.created_at', 'ASC')
      .limit(limit)
      .getMany();
  }

  /**
   * WORKER-ONLY: apply the outcome of one gateway retry attempt.
   *
   * Re-reads the payment under a row lock and re-checks that it is still
   * `pending`, so a payment already resolved by a concurrent worker (or by a
   * manual recording) is never processed twice. All retry bookkeeping
   * (`retry_count`, `last_attempt_at`, `next_retry_at`, `last_failure_reason`) is
   * persisted on the row itself, so the retry schedule survives a restart.
   */
  async applyRetryOutcome(
    paymentId: string,
    outcome: PaymentAttemptOutcome,
    options: { maxAttempts: number; now?: Date; organizationId: string },
  ): Promise<{ status: string; retryCount: number; exhausted: boolean; rescheduled?: boolean }> {
    return this.dataSource.transaction(async (manager) =>
      this.applyGatewayOutcome(manager, paymentId, outcome, options),
    );
  }

  /** Apply one provider outcome while participating in an existing transaction. */
  async applyGatewayOutcome(
    manager: EntityManager,
    paymentId: string,
    outcome: PaymentAttemptOutcome,
    options: { maxAttempts?: number; now?: Date; generation?: number; dispatched?: boolean;
      locked?: Payment; invoice?: Invoice; organizationId?: string } = {},
  ): Promise<{ status: string; retryCount: number; exhausted: boolean; rescheduled?: boolean }> {
    const now = options.now ?? new Date();
    const maxAttempts = options.maxAttempts ?? 1;
    const repository = manager.getRepository(Payment);
    const scope = options.locked ?? (options.organizationId ? await repository.findOneBy({
      id: paymentId, organization_id: options.organizationId,
    }) : null);
    if (!scope) throw new NotFoundException('Payment not found');
    // Callers providing a locked payment already entered through its invoice.
    const invoice = options.invoice ??
      await this.invoicesService.loadInvoiceForUpdate(manager, scope.invoice_id, scope.organization_id);
    const payment = options.locked ?? await repository.findOne({
      where: { id: paymentId, organization_id: scope.organization_id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!payment || payment.invoice_id !== invoice.id || payment.member_id !== invoice.member_id) {
      throw new NotFoundException('Payment not found');
    }
    if (payment.status !== PAYMENT_STATUS.PENDING) {
      return { status: payment.status, retryCount: payment.retry_count, exhausted: false };
    }

    const participation = await this.dispatcher?.participation(manager, payment);
    const current = { status: payment.status, retryCount: payment.retry_count, exhausted: false };
    const guarded = participation?.population === 'P3';
    if (!guarded && participation?.population !== 'P2') return current;
    if (guarded && options.generation === undefined) return current;
    if (!guarded && outcome.succeeded && await this.conflictingHistoricalSuccess(manager, invoice, payment)) {
      throw new ConflictException('Provider success conflicts with committed invoice funding or an unresolved provider payment');
    }
    const classification = outcome.classification;
    const terminal = classification === 'terminal_success' || classification === 'terminal_decline';
    if (guarded && classification === 'terminal_success' &&
        !this.dispatcher?.consumeSuccessPermit(manager, payment, options.generation!, outcome)) return current;
    if (guarded && terminal) {
      const operation = participation?.operation;
      if (!operation || operation.ownership_generation !== options.generation ||
          operation.state !== `observed_${classification}`) return current;
      const [{ permitted }]: { permitted: boolean }[] = await manager.query(
        'SELECT c1b_has_definitive_observation(b, $3) AS permitted FROM "FINANCE_PAYMENT_PROVIDER_OPERATIONS" b WHERE b.id = $1 AND b.organization_id = $2',
        [operation.id, payment.organization_id, classification],
      );
      if (!permitted) return current;
      await manager.query("SELECT set_config('c1b.ownership_generation', $1, true)", [String(options.generation)]);
    }

    const counted = options.dispatched ?? !guarded;
    const retryCount = payment.retry_count + (counted ? 1 : 0);
    const organizationId = payment.organization_id;
    payment.retry_count = retryCount;
    if (counted) payment.last_attempt_at = now;

    if (guarded && !terminal) {
      payment.next_retry_at = null;
      await repository.save(payment);
      return { status: payment.status, retryCount, exhausted: false };
    }

    if (guarded ? classification === 'terminal_success' : outcome.succeeded) {
      payment.status = PAYMENT_STATUS.SUCCEEDED;
      payment.next_retry_at = null;
      payment.last_failure_reason = null;
      if (outcome.transactionId) payment.transaction_id = outcome.transactionId;
      payment.gateway_reference = outcome.gatewayReference ?? outcome.transactionId ?? null;
      payment.gateway_status = outcome.gatewayStatus ?? 'succeeded';
      payment.gateway_response = outcome.gatewayResponse ?? null;
      await repository.save(payment);

      if (PAYABLE_INVOICE_STATUSES.includes(invoice.status)) {
        await this.applySuccessfulPaymentToInvoice(manager, invoice, organizationId, 'gateway');
      }
      await this.recordSettlementAfterCancellation(manager, invoice, payment);

      const payload: PaymentSucceededPayloadShape = {
        paymentId: payment.id,
        invoiceId: payment.invoice_id,
        amount: payment.amount,
        paymentMethod: payment.payment_method,
        paymentDate: now.toISOString(),
        ...(payment.transaction_id ? { transactionId: payment.transaction_id } : {}),
      };
      await this.outboxService.saveEventEnvelope(
        FINANCE_EVENT_TYPES.PAYMENT_SUCCEEDED,
        FINANCE_EVENT_VERSION,
        organizationId,
        payload,
        payment.invoice_id,
        undefined,
        manager,
      );
      return { status: payment.status, retryCount, exhausted: false };
    }

    const exhausted = guarded || retryCount >= maxAttempts;
    const failureReason = outcome.failureReason ?? 'Payment attempt failed';
    payment.status = exhausted ? PAYMENT_STATUS.FAILED : PAYMENT_STATUS.PENDING;
    payment.last_failure_reason = failureReason;
    payment.gateway_status = outcome.gatewayStatus ?? 'failed';
    payment.gateway_response = outcome.gatewayResponse ?? null;
    payment.next_retry_at = exhausted ? null : new Date(now.getTime() + paymentRetryDelayMs(retryCount));
    await repository.save(payment);
    if (exhausted) {
      const payload: PaymentFailedPayloadShape = {
        paymentId: payment.id,
        invoiceId: payment.invoice_id,
        amount: payment.amount,
        failureReason,
        failureCode: outcome.failureCode ?? 'UNKNOWN',
        paymentDate: now.toISOString(),
      };
      await this.outboxService.saveEventEnvelope(
        FINANCE_EVENT_TYPES.PAYMENT_FAILED,
        FINANCE_EVENT_VERSION,
        organizationId,
        payload,
        payment.invoice_id,
        undefined,
        manager,
      );
    }
    return exhausted ? { status: payment.status, retryCount, exhausted } :
      { status: payment.status, retryCount, exhausted, rescheduled: true };
  }

  private async recordSettlementAfterCancellation(manager: EntityManager, invoice: Invoice, payment: Payment) {
    if (!invoice.membership_id) return;
    // Cancellation serializes against this settlement on the invoice row. A
    // plain read here sees the winning transition without taking the membership
    // lock in reverse order.
    const organizationId = payment.organization_id;
    const membership = await manager.getRepository(Membership).findOneBy({
      id: invoice.membership_id, organization_id: organizationId, member_id: payment.member_id,
    });
    if (membership?.status !== 'cancelled') return;

    const cancellation = await manager.getRepository(MembershipHistory).findOne({
      where: { membership_id: membership.id, organization_id: organizationId, transition: 'cancel' },
      order: { occurred_at: 'DESC', id: 'DESC' },
    });
    await manager.getRepository(RenewalReconciliationObservation).createQueryBuilder()
      .insert()
      .values({
        organization_id: organizationId,
        payment_id: payment.id,
        invoice_id: invoice.id,
        membership_id: membership.id,
        cancellation_history_id: cancellation?.id ?? null,
        recipient: this.config?.get<string>('WP04E_FINANCE_OPERATIONS_RECIPIENT')?.trim() || 'finance_operations',
      })
      .orIgnore()
      .execute();
  }

  private async conflictingHistoricalSuccess(manager: EntityManager, invoice: Invoice, payment: Payment) {
    if (!PAYABLE_INVOICE_STATUSES.includes(invoice.status) ||
        await InvoicesService.hasUnresolvedProviderIntent(manager, invoice, payment.id)) return true;
    const payments = await this.invoicesService.paymentTotalsByInvoice(invoice.organization_id, [invoice.id], manager);
    const credits = await this.invoicesService.creditNoteTotalsByInvoice(invoice.organization_id, [invoice.id], manager);
    const outstanding = InvoicesService.outstanding(
      invoice.total_amount, payments.get(invoice.id) ?? '0.00', credits.get(invoice.id) ?? '0.00',
    );
    return money.greaterThan(money.parseMoney(payment.amount, 'payment amount'), money.parseMoney(outstanding, 'outstanding'));
  }

  /** Resolve a signed webhook observation without allowing it to mint a binding or attempt. */
  async applyWebhookOutcome(
    manager: EntityManager, payment: Payment, outcome: PaymentAttemptOutcome, evidence: ProviderEvidence, receiptId?: string,
  ): Promise<WebhookDisposition> {
    // The worker already owns this key. Direct transactional callers enter here first.
    await lockSettlement(manager, payment.organization_id, payment.id);
    const receipt = receiptId ? await manager.getRepository(WebhookEvent).findOne({
      where: { id: receiptId, provider: 'stripe', status: 'processing' }, lock: { mode: 'pessimistic_write' },
    }) : null;
    const invoice = await this.invoicesService.loadInvoiceForUpdate(manager, payment.invoice_id, payment.organization_id);
    const locked = await manager.getRepository(Payment).findOne({
      where: { id: payment.id, organization_id: payment.organization_id }, lock: { mode: 'pessimistic_write' },
    });
    if (!locked || locked.invoice_id !== invoice.id || locked.member_id !== invoice.member_id) return 'unmatched';
    const participation = await this.dispatcher?.participation(manager, locked);
    if (participation?.population === 'P2') {
      if (locked.status === PAYMENT_STATUS.PENDING && outcome.succeeded) {
        if (outcome.classification !== 'terminal_success' || !evidence.objectId) return 'ambiguous';
        if (await this.conflictingHistoricalSuccess(manager, invoice, locked)) return 'p2_success_financial_conflict';
      }
      await this.applyGatewayOutcome(manager, locked.id, outcome, { locked, invoice, dispatched: !outcome.succeeded });
      return 'matched';
    }
    if (this.dispatcher && participation?.population === 'P3') {
      if (!receipt) return 'unmatched';
      return this.dispatcher.observeWebhook(manager, locked, receipt.id,
        (unit, row, generation, observed, dispatched) =>
          this.applyGatewayOutcome(unit, row.id, observed, { generation, locked: row, invoice, dispatched }));
    }
    return !participation || participation.population === 'P1' ? 'unmatched' : 'ambiguous';
  }
}
