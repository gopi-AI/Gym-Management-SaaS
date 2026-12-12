import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import { Refund } from '../entities/refund.entity';
import { Payment } from '../entities/payment.entity';
import { CreateRefundDto } from '../dto/create-refund.dto';
import { QueryRefundDto } from '../dto/query-refund.dto';
import { TenantContextService } from '../../shared/tenant/tenant-context.service';
import { OutboxService } from '../../shared/outbox/outbox.service';
import { isUniqueViolation } from '../../shared/utils/unique-violation';
import {
  FINANCE_EVENT_TYPES,
  FINANCE_EVENT_VERSION,
  PAYMENT_STATUS,
  REFUND_STATUS,
  toMoney,
  toMoneyInput,
} from '../finance.constants';
import { canonical, greaterThan, lessThanOrEqual, parseMoney, subtract, zero } from '../money';

const REFUND_KEY_INDEX = 'UQ_finance_refunds_org_idempotency';

/**
 * Structural mirror of `RefundIssuedPayload` in
 * `packages/contracts/src/events/finance.events.ts`.
 */
interface RefundIssuedPayloadShape extends Record<string, unknown> {
  refundId: string;
  paymentId: string;
  invoiceId: string;
  amount: string;
  reason: string;
  refundDate: string;
  status: string;
}

/**
 * P3-02 — refunds against payments (`docs/phase3-scoping-plan.md` §2).
 *
 * A refund attaches to a PAYMENT, not an invoice (§2's table). That is what makes
 * the invariant expressible: `SUM(refunds.amount) <= payment.amount`.
 *
 * ## The invariant, and why it is enforced inside the transaction
 *
 * `create()` locks the payment row (`pessimistic_write`) and recomputes the
 * already-refunded total from the refunds table **inside** that transaction. A
 * read-then-write pre-check outside a transaction would let two concurrent refunds
 * each observe the same un-refunded balance and both pass, over-refunding the
 * payment. Holding the row lock serializes them, so the second one sees the
 * first one's refund.
 *
 * ## Why refunds are manual in P3-02 (§15 Q5 ruling)
 *
 * This service does **not** inject `PAYMENT_GATEWAY`. P3-02 refunds are entirely
 * staff-initiated and recorded directly as `succeeded`, because no provider
 * integration exists yet — so there is nothing to call, and injecting a seam that
 * is never used would imply a capability the task does not have. P3-03 adds a
 * gateway-initiated path through the same columns (`pending` already exists in
 * both the value set and the schema) as an addition, not a redesign.
 *
 * ## The gateway-apply transition was removed (DEF-14, 2026-10-04)
 *
 * `applyGatewayOutcome()` — the `pending -> succeeded` transition the webhook
 * processor ran when a gateway refund was confirmed — was deleted with the
 * processor's refund branch, under the owner ruling "delete the unreachable refund
 * branch and its fixtures". It was unreachable: no event type the processor
 * handled could carry the `refundId` it read (a `charge.refunded` event carries a
 * `Charge`, not the `Refund`), and nothing creates a refund at the provider for a
 * webhook to report. P3-03's gateway-initiated path adds the transition back;
 * `pending` remains in the value set and the schema for it.
 *
 * A supplied idempotency key is unique within the organization. A replay must
 * match the recorded payment, amount, reason and any supplied refund date.
 */
@Injectable()
export class RefundsService {
  constructor(
    @InjectRepository(Refund)
    private readonly refundRepository: Repository<Refund>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly tenantContextService: TenantContextService,
    private readonly outboxService: OutboxService,
  ) {}

  /** Authorized organization, mirroring PaymentsService.resolveAuthorizedOrg. */
  private async resolveAuthorizedOrg(): Promise<string> {
    const currentOrgId = await this.tenantContextService.getCurrentOrganizationId();
    if (currentOrgId) return currentOrgId;
    const requestedOrgId = await this.tenantContextService.getRequestedOrganizationId();
    if (!requestedOrgId) throw new ForbiddenException('Organization context required');
    return this.tenantContextService.requireOrganizationAccess(requestedOrgId);
  }

  /**
   * Total already refunded against a payment, counting only refunds that moved
   * money. A `failed` refund returned nothing, so it must not reduce the
   * refundable balance.
   */
  private static async refundedTotal(
    manager: EntityManager,
    organizationId: string,
    paymentId: string,
  ): Promise<string> {
    const row: { refunded: string } | undefined = await manager
      .getRepository(Refund)
      .createQueryBuilder('refund')
      .select('COALESCE(SUM(refund.amount), 0)', 'refunded')
      .where('refund.organization_id = :organizationId', { organizationId })
      .andWhere('refund.payment_id = :paymentId', { paymentId })
      .andWhere('refund.status = :status', { status: REFUND_STATUS.SUCCEEDED })
      .getRawOne();
    return toMoney(row?.refunded ?? 0);
  }

  private matchingReplay(refund: Refund, request: {
    paymentId: string; amount: string; reason: string; refundDate?: Date;
  }): Refund {
    // An omitted date uses the first successful write's timestamp. A supplied
    // date must match the stored instant, regardless of its original offset.
    if (refund.payment_id !== request.paymentId || refund.amount !== request.amount ||
        refund.reason !== request.reason || refund.status !== REFUND_STATUS.SUCCEEDED ||
        (request.refundDate && refund.refund_date.getTime() !== request.refundDate.getTime())) {
      throw new ConflictException('Refund idempotency key belongs to a different request');
    }
    return refund;
  }

  /**
   * Issue a refund against a payment (`POST /v1/payments/{id}/refunds`).
   *
   * One transaction on a row-locked payment:
   *   1. load the payment scoped to the authorized org, `FOR UPDATE`;
   *   2. only a `succeeded` payment is refundable — refunding a `pending` or
   *      `failed` payment would return money that never arrived;
   *   3. recompute the already-refunded total from the refunds table;
   *   4. reject anything exceeding the un-refunded balance;
   *   5. insert the refund as `succeeded`;
   *   6. enqueue `RefundIssued.v1` on the same transaction.
   *
   * The client never supplies a status: a manually recorded refund is money that
   * has already changed hands, so it is written directly as `succeeded`.
   */
  async create(paymentId: string, dto: CreateRefundDto): Promise<Refund> {
    const organizationId = await this.resolveAuthorizedOrg();
    const amount = toMoneyInput(dto.amount);
    const idempotencyKey = dto.idempotency_key?.trim() || `refund:${paymentId}:${randomUUID()}`;
    const refundDate = dto.refund_date ? new Date(dto.refund_date) : undefined;
    if (refundDate && !Number.isFinite(refundDate.getTime())) throw new BadRequestException('Invalid refund date');
    const request = { paymentId, amount, reason: dto.reason, refundDate };
    const keyScope = { organization_id: organizationId, idempotency_key: idempotencyKey };

    return this.dataSource.transaction('READ COMMITTED', async (manager) => {
      const payment = await manager.getRepository(Payment).findOne({
        where: { id: paymentId, organization_id: organizationId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!payment) throw new NotFoundException('Payment not found');
      const repository = manager.getRepository(Refund);
      const existing = await repository.findOne({ where: keyScope });
      if (existing) return this.matchingReplay(existing, request);

      if (payment.status !== PAYMENT_STATUS.SUCCEEDED) {
        throw new BadRequestException(
          `Only a succeeded payment can be refunded; this payment is '${payment.status}'`,
        );
      }

      const alreadyRefunded = await RefundsService.refundedTotal(
        manager,
        organizationId,
        paymentId,
      );
      // WP-04C2-P1-C1 (GAP-D): exact subtraction, not a rounded float difference.
      const refundable = canonical(subtract(
        parseMoney(payment.amount, 'payment amount'),
        parseMoney(alreadyRefunded, 'refunded total'),
      ));

      // Checked against the payment's un-refunded balance, so partial refunds are
      // allowed repeatedly (§15 Q5) with no separate cap: the payment is the cap.
      if (lessThanOrEqual(parseMoney(refundable, 'refundable'), zero())) {
        throw new BadRequestException('Payment has already been fully refunded');
      }
      if (greaterThan(parseMoney(amount, 'refund amount'), parseMoney(refundable, 'refundable'))) {
        throw new BadRequestException(
          `Refund amount ${amount} exceeds the un-refunded balance ${refundable}`,
        );
      }

      let refund: Refund;
      try {
        // TypeORM opens a savepoint on this active manager. A conflict can be
        // recovered after rolling back the insert while retaining the payment lock.
        refund = await manager.transaction(async (insertion) => {
          const refunds = insertion.getRepository(Refund);
          return refunds.save(refunds.create({
            ...keyScope,
            payment_id: payment.id,
            reason: dto.reason,
            amount,
            refund_date: refundDate ?? new Date(),
            status: REFUND_STATUS.SUCCEEDED,
          }));
        });
      } catch (error) {
        const failure = error as { constraint?: string; driverError?: { constraint?: string } };
        if (!isUniqueViolation(error) || (failure.driverError?.constraint ?? failure.constraint) !== REFUND_KEY_INDEX) {
          throw error;
        }
        const replay = await repository.findOne({ where: keyScope });
        if (replay) return this.matchingReplay(replay, request);
        throw error;
      }

      const payload: RefundIssuedPayloadShape = {
        refundId: refund.id,
        paymentId: payment.id,
        // Denormalised into the event from the payment: a refund has no invoice
        // column of its own, but every consumer of this event wants the invoice.
        invoiceId: payment.invoice_id,
        amount: refund.amount,
        reason: refund.reason,
        refundDate: refund.refund_date.toISOString(),
        status: refund.status,
      };

      await this.outboxService.saveEventEnvelope(
        FINANCE_EVENT_TYPES.REFUND_ISSUED, // docs/event-contracts.md §RefundIssued.v1
        FINANCE_EVENT_VERSION,
        organizationId,
        payload,
        payment.invoice_id, // correlationId = invoice id (money trail of that invoice)
        undefined,
        manager, // transaction-scoped: atomic with the refund row
      );

      return refund;
    });
  }

  /** Paginated, tenant-scoped refund list (newest first). */
  async findAll(query: QueryRefundDto): Promise<{
    data: Refund[];
    total: number;
    page: number;
    limit: number;
  }> {
    const organizationId = await this.resolveAuthorizedOrg();
    const page = query.page && query.page > 0 ? query.page : 1;
    const limit = query.limit && query.limit > 0 ? query.limit : 20;

    const where: Record<string, unknown> = { organization_id: organizationId };
    if (query.payment_id) where.payment_id = query.payment_id;
    if (query.status) where.status = query.status;

    const [data, total] = await this.refundRepository.findAndCount({
      where,
      order: { refund_date: 'DESC' },
      take: limit,
      skip: (page - 1) * limit,
    });

    return { data, total, page, limit };
  }

  async findOne(id: string): Promise<Refund> {
    const organizationId = await this.resolveAuthorizedOrg();
    const refund = await this.refundRepository.findOne({
      where: { id, organization_id: organizationId },
    });
    if (!refund) throw new NotFoundException('Refund not found');
    return refund;
  }
}
