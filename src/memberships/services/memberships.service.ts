import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource, EntityManager, LessThanOrEqual, MoreThan, IsNull, Or, FindOptionsOrder } from 'typeorm';
import { ACTIVE_MEMBERSHIP_INDEX, Membership } from '../entities/membership.entity';
import { Member } from '../../members/entities/member.entity';
import { MembershipHistory } from '../entities/membership-history.entity';
import { MembershipPlan } from '../entities/membership-plan.entity';
import { MembershipDiscount } from '../entities/membership-discount.entity';
import { CreateMembershipDiscountDto } from '../dto/create-membership-discount.dto';
import { CreateMembershipDto } from '../dto/create-membership.dto';
import { UpdateMembershipDto } from '../dto/update-membership.dto';
import { QueryMembershipDto } from '../dto/query-membership.dto';
import { MembershipLifecycleDto } from '../dto/membership-lifecycle.dto';
import { ExtendMembershipDto } from '../dto/extend-membership.dto';
import { TransferMembershipDto } from '../dto/transfer-membership.dto';
import { Branch } from '../../tenancy/entities/branch.entity';
import { Organization } from '../../tenancy/entities/organization.entity';
import { TenantContextService } from '../../shared/tenant/tenant-context.service';
import { OutboxService } from '../../shared/outbox/outbox.service';
import { InvoicesService } from '../../finance/services/invoices.service';
import { PaymentsService } from '../../finance/services/payments.service';
import { Payment } from '../../finance/entities/payment.entity';
import { Invoice } from '../../finance/entities/invoice.entity';
import { InvoiceItem } from '../../finance/entities/invoice-item.entity';
import { INVOICE_STATUS, PAYABLE_INVOICE_STATUSES, PAYMENT_STATUS } from '../../finance/finance.constants';
import {
  PAYMENT_OPERATION_KIND,
  PaymentRequestFacts,
  REQUEST_BINDING_VERSION,
  buildRequestBinding,
} from '../../finance/payment-identity';
import * as money from '../../finance/money';
import { isUniqueViolation } from '../../shared/utils/unique-violation';
import {
  assertKnownCurrencyCompatible,
  isKnownCurrencyIncompatible,
  lockOrganizationBillingCurrencyForWrite,
} from '../../shared/currency/organization-currency';

/**
 * Deterministic tie-break for the three "in force" discount reads
 * (`renewOne`, `create`, `addDiscount`). One shared constant so the three
 * cannot drift apart.
 *
 * Ruling (owner, 2026-10-01, plan §15 Q8): when two discount windows are both
 * in force, the latest `starts_at` wins, then the latest `created_at`, then
 * `id`. `id ASC` is an assumption — the ruling says "then id" without a
 * direction.
 */
export const MEMBERSHIP_DISCOUNT_TIE_BREAK_ORDER: FindOptionsOrder<MembershipDiscount> = {
  starts_at: 'DESC',
  created_at: 'DESC',
  id: 'ASC',
};

const MEMBERSHIP_STATUS = {
  ACTIVE: 'active',
  PAUSED: 'paused',
  FROZEN: 'frozen',
  CANCELLED: 'cancelled',
  EXPIRED: 'expired',
} as const;

type MembershipStatus = (typeof MEMBERSHIP_STATUS)[keyof typeof MEMBERSHIP_STATUS];

const ACTIVE_MEMBERSHIP_CONFLICT = 'Member already has an active membership';
const NO_CHARGE_RENEWAL_REFERENCE = 'renew_no_charge';

type RenewalResult = { membership: Membership; payment: Payment | null };

function rethrowActiveSlotConflict(error: unknown): never {
  const failure = error as { constraint?: string; driverError?: { constraint?: string } };
  const constraint = failure?.driverError?.constraint ?? failure?.constraint;
  if (isUniqueViolation(error) && constraint === ACTIVE_MEMBERSHIP_INDEX) {
    throw new ConflictException(ACTIVE_MEMBERSHIP_CONFLICT);
  }
  throw error;
}

const VALID_TRANSITIONS: Record<string, string[]> = {
  [MEMBERSHIP_STATUS.ACTIVE]: [MEMBERSHIP_STATUS.PAUSED, MEMBERSHIP_STATUS.FROZEN, MEMBERSHIP_STATUS.CANCELLED, MEMBERSHIP_STATUS.EXPIRED],
  [MEMBERSHIP_STATUS.PAUSED]: [MEMBERSHIP_STATUS.ACTIVE, MEMBERSHIP_STATUS.CANCELLED, MEMBERSHIP_STATUS.EXPIRED],
  [MEMBERSHIP_STATUS.FROZEN]: [MEMBERSHIP_STATUS.ACTIVE, MEMBERSHIP_STATUS.CANCELLED, MEMBERSHIP_STATUS.EXPIRED],
  [MEMBERSHIP_STATUS.CANCELLED]: [],
  [MEMBERSHIP_STATUS.EXPIRED]: [],
};

const TRANSITION_NAMES: Record<string, string> = {
  [`${MEMBERSHIP_STATUS.ACTIVE}->${MEMBERSHIP_STATUS.PAUSED}`]: 'pause',
  [`${MEMBERSHIP_STATUS.PAUSED}->${MEMBERSHIP_STATUS.ACTIVE}`]: 'resume',
  [`${MEMBERSHIP_STATUS.ACTIVE}->${MEMBERSHIP_STATUS.FROZEN}`]: 'freeze',
  [`${MEMBERSHIP_STATUS.FROZEN}->${MEMBERSHIP_STATUS.ACTIVE}`]: 'unfreeze',
  [`${MEMBERSHIP_STATUS.ACTIVE}->${MEMBERSHIP_STATUS.CANCELLED}`]: 'cancel',
  [`${MEMBERSHIP_STATUS.PAUSED}->${MEMBERSHIP_STATUS.CANCELLED}`]: 'cancel',
  [`${MEMBERSHIP_STATUS.FROZEN}->${MEMBERSHIP_STATUS.CANCELLED}`]: 'cancel',
  [`${MEMBERSHIP_STATUS.ACTIVE}->${MEMBERSHIP_STATUS.EXPIRED}`]: 'expire',
  [`${MEMBERSHIP_STATUS.PAUSED}->${MEMBERSHIP_STATUS.EXPIRED}`]: 'expire',
  [`${MEMBERSHIP_STATUS.FROZEN}->${MEMBERSHIP_STATUS.EXPIRED}`]: 'expire',
};

/**
 * Membership statuses that BLOCK a front-desk check-in, mapped to the reason
 * returned to the caller. Derived from `VALID_TRANSITIONS`/`MEMBERSHIP_STATUS`
 * above so the two can never drift.
 */
const CHECK_IN_BLOCKED_REASONS: Record<string, string> = {
  [MEMBERSHIP_STATUS.PAUSED]: 'paused',
  [MEMBERSHIP_STATUS.FROZEN]: 'frozen',
  [MEMBERSHIP_STATUS.CANCELLED]: 'cancelled',
  [MEMBERSHIP_STATUS.EXPIRED]: 'expired',
};

/** Statuses that are still "in force" and therefore candidates for expiry. */
const NON_TERMINAL_STATUSES: MembershipStatus[] = [
  MEMBERSHIP_STATUS.ACTIVE,
  MEMBERSHIP_STATUS.PAUSED,
  MEMBERSHIP_STATUS.FROZEN,
];

/** Result of validating a member's eligibility at check-in time. */
export type CheckInEligibility =
  | { eligible: true; membership: Membership }
  | { eligible: false; reason: string };

/**
 * Result of an extend call. `created` is false when the request replayed an
 * existing `(membership_id, reference_type='extend', reference_id=key)` row —
 * the same replay shape loyalty's manual adjustment returns.
 */
export interface ExtendMembershipResult {
  membership: Membership;
  created: boolean;
}

/** A membership is eligible only while `active` AND inside its date window. */
export function isMembershipEligibleAt(
  membership: Pick<Membership, 'status' | 'start_date' | 'end_date'>,
  at: Date = new Date(),
): boolean {
  if (membership.status !== MEMBERSHIP_STATUS.ACTIVE) return false;
  const day = at.toISOString().split('T')[0];
  if (membership.start_date && membership.start_date > day) return false;
  // A null end_date means the membership is open-ended.
  if (membership.end_date && membership.end_date < day) return false;
  return true;
}

/**
 * Evaluate a member's membership set for check-in eligibility.
 *
 * Eligible when ANY membership is active and inside its window (a member may
 * hold an old expired record plus a current one). When none qualifies, the
 * reason is derived from the most recent membership so the front desk gets an
 * actionable message ("membership paused", "membership expired", …).
 */
export function evaluateCheckInEligibility(
  memberships: Pick<Membership, 'status' | 'start_date' | 'end_date'>[],
  at: Date = new Date(),
): CheckInEligibility {
  if (memberships.length === 0) {
    return { eligible: false, reason: 'no_membership' };
  }
  const eligible = memberships.find((m) => isMembershipEligibleAt(m, at));
  if (eligible) {
    return { eligible: true, membership: eligible as Membership };
  }
  const latest = memberships[0];
  const blocked = CHECK_IN_BLOCKED_REASONS[latest.status];
  if (blocked) return { eligible: false, reason: blocked };
  const day = at.toISOString().split('T')[0];
  if (latest.start_date && latest.start_date > day) {
    return { eligible: false, reason: 'not_started' };
  }
  return { eligible: false, reason: 'ended' };
}

/**
 * Whole calendar days between two Date instants (floored).
 * Returns 0 when `to` is before `from` or when the diff is under one day.
 */
function diffDays(from: Date, to: Date): number {
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.max(0, Math.floor((to.getTime() - from.getTime()) / msPerDay));
}

/**
 * Add `days` whole calendar days to a `YYYY-MM-DD` date string.
 * Returns the result in the same `YYYY-MM-DD` form.
 */
function addDaysToDate(dateStr: string, days: number): string {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().split('T')[0];
}

/**
 * Current event version for membership events. Mirrors EVENT_VERSIONS.V1 in
 * packages/contracts/src/events/membership.events.ts (lines 99-101).
 */
const MEMBERSHIP_EVENT_VERSION = 'v1';

/**
 * `MembershipHistory.reference_type` value that scopes an extend idempotency
 * key. The partial unique index `UQ_membership_history_extend_key` constrains
 * only rows carrying this value.
 */
const EXTEND_REFERENCE_TYPE = 'extend';

/**
 * Structural mirror of MembershipStartedPayload in
 * packages/contracts/src/events/membership.events.ts (lines 9-15).
 */
interface MembershipStartedPayloadShape extends Record<string, unknown> {
  membershipId: string;
  memberId: string;
  planId: string;
  startDate: string;
  initialFee: string;
}

/**
 * Structural mirror of MembershipExpiredPayload in
 * packages/contracts/src/events/membership.events.ts.
 */
interface MembershipExpiredPayloadShape extends Record<string, unknown> {
  membershipId: string;
  memberId: string;
  expiredAt: string;
  endDate?: string;
}

/**
 * Structural mirror of MembershipRenewedPayload in
 * packages/contracts/src/events/membership.events.ts (lines 17-22), documented as
 * `MembershipRenewed.v1` in docs/event-contracts.md (line 44). Both the interface
 * and the doc entry pre-date Phase 3, so emitting this event creates no net-new
 * contract.
 */
interface MembershipRenewedPayloadShape extends Record<string, unknown> {
  membershipId: string;
  renewalDate: string;
  nextPaymentDate: string;
  renewalFee: string;
}

/**
 * Structural mirror of MembershipExtendedPayload in
 * packages/contracts/src/events/membership.events.ts.
 */
interface MembershipExtendedPayloadShape extends Record<string, unknown> {
  membershipId: string;
  memberId: string;
  previousEndDate: string;
  newEndDate: string;
  days: number;
  reason: string;
  extendedBy: string | null;
}

interface MembershipScanCursor {
  date: string;
  id: string;
}

@Injectable()
export class MembershipsService {
  private renewalCursor?: MembershipScanCursor;
  private expiryCursor?: MembershipScanCursor;

  constructor(
    @InjectRepository(Membership)
    private readonly membershipRepository: Repository<Membership>,
    @InjectRepository(MembershipPlan)
    private readonly planRepository: Repository<MembershipPlan>,
    @InjectRepository(MembershipHistory)
    private readonly historyRepository: Repository<MembershipHistory>,
    @InjectRepository(MembershipDiscount)
    private readonly discountRepository: Repository<MembershipDiscount>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly tenantContextService: TenantContextService,
    private readonly outboxService: OutboxService,
    private readonly invoicesService: InvoicesService,
    // REQUIRED, deliberately not @Optional(): an optional injection would turn a
    // future DI regression into a silent financial failure — `renewOne` would
    // skip the gateway charge and leave the renewal payment `pending` forever
    // with no error anywhere. FinanceModule exports this provider, and the
    // AppModule boot specs (app.module.spec.ts, app.boot.spec.ts) fail loudly if
    // the wiring ever breaks.
    private readonly paymentsService: PaymentsService,
  ) {}

  private async resolveAuthorizedOrg(): Promise<string> {
    const currentOrgId = await this.tenantContextService.getCurrentOrganizationId();
    if (currentOrgId) return currentOrgId;
    const requestedOrgId = await this.tenantContextService.getRequestedOrganizationId();
    if (!requestedOrgId) throw new ForbiddenException('Organization context required');
    return this.tenantContextService.requireOrganizationAccess(requestedOrgId);
  }

  private async ensureResourceBelongsToOrg(
    repository: Repository<any>,
    id: string,
    organizationId: string,
    entityName: string,
    activeCheck?: boolean,
  ): Promise<any> {
    const where: any = { id, organization_id: organizationId };
    if (activeCheck) where.is_active = true;
    const resource = await repository.findOne({ where } as any);
    if (!resource) throw new BadRequestException(`${entityName} not found or not in the authorized organization`);
    return resource;
  }

  private async lockSlotOwner(
    manager: EntityManager, organizationId: string, memberId: string, activeOnly: boolean,
  ): Promise<void> {
    const member = await manager.getRepository(Member).findOne({
      select: { id: true },
      where: { id: memberId, organization_id: organizationId, ...(activeOnly ? { is_active: true } : {}) },
      // Serialize slot acquirers while allowing the foreign-key key-share
      // checks of existing membership-first writers.
      lock: { mode: 'for_no_key_update' },
    });
    if (member) return;
    if (activeOnly) throw new BadRequestException('Member not found or does not belong to the authorized organization');
    throw new NotFoundException('Membership not found');
  }

  private async assertActiveSlotAvailable(
    repository: Repository<Membership>, organizationId: string, memberId: string,
  ): Promise<void> {
    const occupied = await repository.existsBy({
      organization_id: organizationId, member_id: memberId, status: MEMBERSHIP_STATUS.ACTIVE,
    });
    if (occupied) throw new ConflictException(ACTIVE_MEMBERSHIP_CONFLICT);
  }

  async findAll(query: QueryMembershipDto): Promise<{ data: Membership[]; total: number; page: number; limit: number }> {
    const organizationId = await this.resolveAuthorizedOrg();
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;
    const where: any = { organization_id: organizationId };
    if (query.status) where.status = query.status;
    if (query.member_id) where.member_id = query.member_id;
    if (query.plan_id) where.plan_id = query.plan_id;
    if (query.branch_id) where.branch_id = query.branch_id;
    const [data, total] = await this.membershipRepository.findAndCount({
      where, order: { created_at: 'DESC' }, take: limit, skip,
    });
    return { data, total, page, limit };
  }

  async findOne(id: string): Promise<Membership> {
    const organizationId = await this.resolveAuthorizedOrg();
    const membership = await this.membershipRepository.findOne({
      where: { id, organization_id: organizationId } as any,
    });
    if (!membership) throw new NotFoundException('Membership not found');
    return membership;
  }

  async findByMember(memberId: string, query: QueryMembershipDto): Promise<{ data: Membership[]; total: number; page: number; limit: number }> {
    const organizationId = await this.resolveAuthorizedOrg();
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;
    const where: any = { organization_id: organizationId, member_id: memberId };
    if (query.status) where.status = query.status;
    const [data, total] = await this.membershipRepository.findAndCount({
      where, order: { created_at: 'DESC' }, take: limit, skip,
    });
    return { data, total, page, limit };
  }

  /**
   * Resolve a member's check-in eligibility.
   *
   * Reuses the membership status model owned by this module (see
   * `evaluateCheckInEligibility`) instead of duplicating the rules in the
   * attendance module. The caller passes the AUTHORIZED organization id obtained
   * from `TenantContextService`; this method never widens the tenant scope.
   */
  async getCheckInEligibility(
    memberId: string,
    organizationId: string,
    at: Date = new Date(),
  ): Promise<CheckInEligibility> {
    const memberships = await this.membershipRepository.find({
      where: { member_id: memberId, organization_id: organizationId } as any,
      order: { created_at: 'DESC' },
      take: 20,
    });
    return evaluateCheckInEligibility(memberships, at);
  }

  /**
   * Transition every membership that has passed its end date to `expired`.
   *
   * WORKER-ONLY: background workers hold no request/tenant context (there is no
   * authenticated user), so this method intentionally scans across
   * organizations and must never be reachable from an HTTP controller. Each
   * candidate is re-validated under a row lock inside its own transaction, and
   * every write is scoped by the candidate row's own `organization_id`, so
   * concurrent workers cannot double-transition or double-publish.
   */
  async expireDueMemberships(
    options: { limit?: number; today?: string } = {},
  ): Promise<{ scanned: number; expired: number; membershipIds: string[] }> {
    const limit = options.limit ?? 200;
    const today = options.today ?? new Date().toISOString().split('T')[0];

    const scan = this.membershipRepository.createQueryBuilder('membership')
      .where('membership.status IN (:...statuses)', { statuses: NON_TERMINAL_STATUSES })
      .andWhere('membership.end_date IS NOT NULL')
      .andWhere('membership.end_date < :today', { today });
    if (this.expiryCursor) {
      scan.andWhere('(membership.end_date, membership.id) > (:date, :id)', this.expiryCursor);
    }
    const candidates = await scan.orderBy('membership.end_date', 'ASC').addOrderBy('membership.id', 'ASC')
      .limit(limit).getMany();
    const last = candidates.at(-1);
    this.expiryCursor = candidates.length === limit && last?.end_date ? { date: last.end_date, id: last.id } : undefined;

    const membershipIds: string[] = [];
    for (const candidate of candidates) {
      const didExpire = await this.expireOne(
        candidate.id,
        candidate.organization_id,
        today,
      );
      if (didExpire) membershipIds.push(candidate.id);
    }

    return {
      scanned: candidates.length,
      expired: membershipIds.length,
      membershipIds,
    };
  }

  /**
   * Renew one membership at its renewal date. Request calls are tenant-scoped;
   * the worker calls the internal organization-pinned path below. Invoice and
   * pending payment creation are idempotent per membership/renewal period.
   *
   * A failed charge deliberately leaves the membership untouched: it stays
   * `active` (not expired, not extended) and the `pending` payment is handed to
   * the existing retry/dunning flow by `PaymentRetryService.retryDuePayments()`,
   * which picks it up through `findDueRetries()` (next_retry_at IS NULL OR <=
   * now). A fully discounted cycle closes its invoice and advances the term in
   * one transaction, with a null payment result.
   */
  async renew(id: string): Promise<RenewalResult> {
    const organizationId = await this.resolveAuthorizedOrg();
    const membership = await this.membershipRepository.findOne({
      where: { id, organization_id: organizationId },
    });
    if (!membership) throw new NotFoundException('Membership not found');
    const { payment, membership: renewed } = await this.renewOne(membership, new Date().toISOString().slice(0, 10));
    return { membership: renewed, payment };
  }

  /** WORKER-ONLY scan. Each candidate is revalidated under a row lock. */
  async renewDueMemberships(options: { limit?: number; today?: string } = {}): Promise<{
    scanned: number;
    renewed: number;
    membershipIds: string[];
  }> {
    const limit = options.limit ?? 200;
    const today = options.today ?? new Date().toISOString().slice(0, 10);
    const scan = this.membershipRepository.createQueryBuilder('membership')
      .where('membership.status = :active', { active: MEMBERSHIP_STATUS.ACTIVE })
      .andWhere('membership.renewal_date IS NOT NULL')
      .andWhere('membership.renewal_date <= :today', { today });
    if (this.renewalCursor) {
      scan.andWhere('(membership.renewal_date, membership.id) > (:date, :id)', this.renewalCursor);
    }
    const candidates = await scan.orderBy('membership.renewal_date', 'ASC').addOrderBy('membership.id', 'ASC')
      .limit(limit).getMany();
    const last = candidates.at(-1);
    this.renewalCursor = candidates.length === limit && last?.renewal_date ? { date: last.renewal_date, id: last.id } : undefined;
    const membershipIds: string[] = [];
    for (const candidate of candidates) {
      try {
        const result = await this.renewOne(candidate, today);
        if (result.fulfilled) membershipIds.push(candidate.id);
      } catch {
        // Isolate a bad renewal so one member cannot prevent the remainder of
        // the cross-organization batch from being considered.
      }
    }
    return { scanned: candidates.length, renewed: membershipIds.length, membershipIds };
  }

  private async renewOne(
    candidate: Membership,
    today: string,
  ): Promise<RenewalResult & { fulfilled: boolean }> {
    const created = await this.dataSource.transaction(async (manager) => {
      // WP-04C2-P3 — coordinate with the organization currency (freeze atomicity);
      // acquired before the membership row lock so organization is outermost.
      const orgCurrency = await lockOrganizationBillingCurrencyForWrite(manager, candidate.organization_id);
      const memberships = manager.getRepository(Membership);
      const membership = await memberships.findOne({
        where: { id: candidate.id, organization_id: candidate.organization_id },
        // Serialize lifecycle writers while allowing linked invoice foreign-key checks.
        lock: { mode: 'for_no_key_update' },
      });
      if (!membership || membership.status !== MEMBERSHIP_STATUS.ACTIVE ||
          !membership.end_date || !membership.renewal_date || membership.renewal_date > today ||
          membership.renewal_date !== candidate.renewal_date) {
        throw new ConflictException('Membership is not due for renewal');
      }
      if (!membership.price_at_signup || Number(membership.price_at_signup) <= 0 || !membership.currency_at_signup) {
        throw new BadRequestException('Membership does not have a renewable price snapshot');
      }
      const invoices = manager.getRepository(Invoice);
      const plan = membership.plan_id
        ? await manager.getRepository(MembershipPlan).findOne({
            where: { id: membership.plan_id, organization_id: membership.organization_id },
          })
        : null;
      const durationDays = plan?.duration_days;
      if (!durationDays || durationDays < 1) throw new BadRequestException('Membership plan duration is unavailable');
      const cycleDate = membership.renewal_date;
      const completed = await manager.getRepository(MembershipHistory).findOneBy({
        membership_id: membership.id,
        organization_id: membership.organization_id,
        reference_type: NO_CHARGE_RENEWAL_REFERENCE,
        reference_id: cycleDate,
      });
      if (completed) throw new ConflictException('Membership renewal cycle is already fulfilled');
      const idempotencyKey = `membership-renewal:${membership.id}:${cycleDate}`;
      const existingPayment = await manager.getRepository(Payment).findOne({
        where: { organization_id: membership.organization_id, idempotency_key: idempotencyKey },
      });
      const dueInvoice = await this.findRenewalInvoice(manager, membership, membership.renewal_date);
      let invoice = dueInvoice;
      if (!invoice && existingPayment) {
        invoice = await invoices.findOne({
          where: { id: existingPayment.invoice_id, organization_id: membership.organization_id },
        });
      }
      if (invoice) {
        invoice = await this.invoicesService.loadInvoiceForUpdate(manager, invoice.id, membership.organization_id);
        if (invoice.member_id !== membership.member_id || (existingPayment && existingPayment.invoice_id !== invoice.id)) {
          throw new ConflictException('Renewal invoice does not match this cycle');
        }
        if (existingPayment?.status !== PAYMENT_STATUS.SUCCEEDED &&
            !await InvoicesService.isEligibleForAutomaticCollection(manager, invoice, existingPayment?.id)) {
          throw new ConflictException('Renewal deferred: invoice is ineligible for automatic collection');
        }
      }
      if (!invoice) {
        // WP-04C2-P3 (D-3): refuse a NEW renewal invoice whose known snapshot
        // currency is incompatible with the authoritative billing currency, before
        // any financial write. A replayed cycle (invoice already exists) settles
        // exactly as before — this never blocks settling a historical invoice.
        assertKnownCurrencyCompatible(membership.currency_at_signup, orgCurrency);
        // D5 fix — the renewal invoice must reflect an active discount.
        //
        // This is the only place a discount can reach an invoice at all: the
        // lookup in `create()` runs for a membership that was inserted moments
        // earlier, which by construction cannot have a discount row yet (see the
        // note on that lookup). Without the read below a
        // MEMBERSHIP_MEMBERSHIP_DISCOUNTS row is inert — it exists, the
        // `POST /v1/memberships/:id/discount` call returned 201, and the member
        // is charged full price on every cycle. Read on the caller's manager so
        // the discount is seen on the same connection/transaction as the invoice
        // write, and scoped by organization_id as well as membership_id.
        //
        // Predicate is identical to `create()`'s: in force now
        // (`starts_at <= now`) and not yet ended (`ends_at IS NULL OR > now`).
        const renewalAt = new Date();
        const discount = await manager.getRepository(MembershipDiscount).findOne({
          where: {
            membership_id: membership.id,
            organization_id: membership.organization_id,
            starts_at: LessThanOrEqual(renewalAt),
            ends_at: Or(IsNull(), MoreThan(renewalAt)),
          } as any,
          order: MEMBERSHIP_DISCOUNT_TIE_BREAK_ORDER,
        });
        const result = await this.invoicesService.createForMembershipSale({
          organizationId: membership.organization_id,
          memberId: membership.member_id,
          membershipId: membership.id,
          branchId: membership.branch_id,
          description: `Membership renewal${plan ? `: ${plan.name}` : ''}`,
          amount: membership.price_at_signup,
          discount: discount ? {
            id: discount.id,
            discount_type: discount.discount_type,
            amount: discount.amount,
          } : undefined,
          dueDate: new Date(),
          manager,
        });
        invoice = result.invoice;
      }
      const payments = manager.getRepository(Payment);
      let payment = existingPayment ?? await payments.findOne({
        where: { organization_id: membership.organization_id, invoice_id: invoice.id, idempotency_key: idempotencyKey },
      });
      const invoiceTotal = money.parseMoney(invoice.total_amount, 'invoice total');
      if (invoiceTotal.isZero()) {
        if (payment || invoice.membership_id !== membership.id) {
          throw new ConflictException('Invoice does not match an unfunded zero-value renewal');
        }
        await this.invoicesService.closeNoChargeRenewal(manager, invoice, membership.price_at_signup);
        await this.fulfillRenewal(manager, membership, cycleDate, durationDays, invoice, null);
        return { membership, payment: null, fulfilled: true } as const;
      }
      if (payment) {
        // WP-04C1A (PI-12) — verify trusted classification before renewal reuse.
        //
        // The key is client-writable text, so a manual recording may legitimately own a
        // string that looks like a renewal key. A manual recording is never a renewal
        // collection, so reusing it here would report a cycle as collected when no money
        // was ever asked for. Refuse instead of adopting it.
        //
        // A row classified `unknown` (every pre-C1A renewal payment) is NOT refused:
        // PI-13 forbids inferring provenance, and refusing would strand a legitimate
        // interrupted historical cycle. `unknown` keeps the behaviour it always had.
        if (payment.operation_kind === PAYMENT_OPERATION_KIND.MANUAL) {
          throw new ConflictException(
            'This renewal key is owned by a manual recording and cannot be reused for a renewal collection',
          );
        }
      }
      if (!payment) {
        const renewalAt = new Date();
        const renewalFacts: PaymentRequestFacts = {
          organizationId: membership.organization_id,
          kind: PAYMENT_OPERATION_KIND.RENEWAL,
          invoiceId: invoice.id,
          memberId: membership.member_id,
          // The authoritative amount is the invoice's own persisted total (a
          // `numeric(15,2)` string); it is canonicalised through the money module so the
          // binding compares like with like and inherits P1's precision rules unchanged.
          amountCanonical: money.canonical(invoiceTotal),
          paymentMethod: 'card',
          reference: undefined,
          paymentDateInput: undefined,
          paymentDate: renewalAt,
        };
        payment = await this.paymentsService.prepareRenewalPayment(manager, payments.create({
          organization_id: membership.organization_id,
          branch_id: membership.branch_id ?? null,
          member_id: membership.member_id,
          invoice_id: invoice.id,
          payment_method: 'card',
          amount: invoice.total_amount,
          payment_date: renewalAt,
          status: PAYMENT_STATUS.PENDING,
          idempotency_key: idempotencyKey,
          operation_kind: PAYMENT_OPERATION_KIND.RENEWAL,
          request_binding: buildRequestBinding(renewalFacts),
          request_binding_version: REQUEST_BINDING_VERSION,
          retry_count: 0,
          next_retry_at: null,
        }));
      }
      return { membership, payment, durationDays, cycleDate };
    });
    if (created.payment === null) return created;

    // The gateway attempt happens OUTSIDE the transaction above: a network call
    // must never hold a row lock. A payment that is still pending after this has
    // been handed to the retry/dunning flow (see the `renew()` docblock).
    if (created.payment.status === PAYMENT_STATUS.PENDING &&
        (!created.payment.next_retry_at || created.payment.next_retry_at <= new Date())) {
      await this.paymentsService.attemptWithSavedMethod(created.payment, new Date(), 1);
    }
    const payment = await this.dataSource.getRepository(Payment).findOne({
      where: { id: created.payment.id, organization_id: created.membership.organization_id },
    });
    if (!payment) throw new NotFoundException('Renewal payment not found');
    if (payment.status !== PAYMENT_STATUS.SUCCEEDED) {
      return { membership: created.membership, payment, fulfilled: false };
    }

    return this.dataSource.transaction(async (manager) => {
      const membership = await manager.getRepository(Membership).findOne({
        where: { id: created.membership.id, organization_id: created.membership.organization_id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!membership) throw new NotFoundException('Membership not found');
      // A committed cancellation remains terminal even when a real payment settles.
      if (membership.status === MEMBERSHIP_STATUS.CANCELLED || membership.renewal_date !== created.cycleDate) {
        return { membership, payment, fulfilled: false };
      }
      await this.fulfillRenewal(manager, membership, created.cycleDate, created.durationDays,
        { id: payment.invoice_id, total_amount: payment.amount }, payment);
      return { membership, payment, fulfilled: true };
    });
  }

  private async fulfillRenewal(
    manager: EntityManager,
    membership: Membership,
    cycleDate: string,
    durationDays: number,
    invoice: Pick<Invoice, 'id' | 'total_amount'>,
    payment: Payment | null,
  ): Promise<void> {
    const nextEndDate = addDaysToDate(membership.end_date!, durationDays);
    await manager.getRepository(Membership).update(
      { id: membership.id, organization_id: membership.organization_id },
      { end_date: nextEndDate, renewal_date: nextEndDate },
    );
    const history = manager.getRepository(MembershipHistory);
    await history.save(history.create({
      membership_id: membership.id,
      organization_id: membership.organization_id,
      member_id: membership.member_id,
      from_status: membership.status,
      to_status: membership.status,
      transition: 'renew',
      reason: payment ? 'Membership renewed after successful payment' : 'Fully discounted membership renewal',
      ...(payment ? {} : { reference_type: NO_CHARGE_RENEWAL_REFERENCE, reference_id: cycleDate }),
      metadata: {
        invoice_id: invoice.id,
        ...(payment ? { payment_id: payment.id } : {}),
        end_date: nextEndDate,
      },
    }));
    await this.outboxService.saveEventEnvelope(
      'MembershipRenewed',
      MEMBERSHIP_EVENT_VERSION,
      membership.organization_id,
      {
        membershipId: membership.id,
        renewalDate: cycleDate,
        nextPaymentDate: nextEndDate,
        renewalFee: invoice.total_amount,
      } satisfies MembershipRenewedPayloadShape,
      membership.id,
      undefined,
      manager,
    );
    membership.end_date = nextEndDate;
    membership.renewal_date = nextEndDate;
  }

  private findRenewalInvoice(manager: EntityManager, membership: Membership, cycle: string, statuses?: string[]) {
    const statement = manager.getRepository(Invoice).createQueryBuilder('invoice')
      .innerJoin(InvoiceItem, 'item', 'item.invoice_id = invoice.id AND item.organization_id = invoice.organization_id')
      .where('invoice.organization_id = :organizationId', { organizationId: membership.organization_id })
      .andWhere('invoice.membership_id = :membershipId', { membershipId: membership.id })
      .andWhere('invoice.status <> :closedNoCharge', { closedNoCharge: INVOICE_STATUS.CLOSED_NO_CHARGE })
      .andWhere('item.description LIKE :renewalDescription', { renewalDescription: 'Membership renewal%' })
      .andWhere('invoice.invoice_date >= :cycleStart', { cycleStart: new Date(`${cycle}T00:00:00.000Z`) })
      // An already fulfilled cycle's late-issued invoice can postdate this cycle.
      .andWhere(query => {
        const fulfilled = query.subQuery().select('1').from(MembershipHistory, 'fulfilled')
          .where('fulfilled.organization_id = invoice.organization_id')
          .andWhere('fulfilled.membership_id = invoice.membership_id')
          .andWhere("fulfilled.transition = 'renew'")
          .andWhere("fulfilled.metadata ->> 'invoice_id' = invoice.id::text");
        return `NOT EXISTS ${fulfilled.getQuery()}`;
      })
      .orderBy('invoice.invoice_date', 'DESC').addOrderBy('invoice.id', 'DESC');
    if (statuses) statement.andWhere('invoice.status IN (:...statuses)', { statuses });
    return statement.getOne();
  }

  private async hasUnconsumedRenewalCycle(manager: EntityManager, membership: Membership, today: string) {
    if (membership.status !== MEMBERSHIP_STATUS.ACTIVE || !membership.renewal_date ||
        membership.renewal_date > today || !membership.price_at_signup ||
        Number(membership.price_at_signup) <= 0 || !membership.currency_at_signup || !membership.plan_id) return false;
    const plan = await manager.getRepository(MembershipPlan).findOne({
      where: { id: membership.plan_id, organization_id: membership.organization_id },
    });
    if (!plan?.duration_days || plan.duration_days < 1) return false;
    const payment = await manager.getRepository(Payment).findOne({
      where: {
        organization_id: membership.organization_id,
        idempotency_key: `membership-renewal:${membership.id}:${membership.renewal_date}`,
      },
    });
    if (payment) return false;
    // Expiry already holds the membership lock. Read the billing snapshot
    // without taking the organization lock in the reverse acquisition order.
    const organization = await manager.getRepository(Organization).findOne({
      where: { id: membership.organization_id }, select: ['currency'],
    });
    if (!isKnownCurrencyIncompatible(membership.currency_at_signup, organization?.currency)) return true;
    return Boolean(await this.findRenewalInvoice(manager, membership, membership.renewal_date, ['paid']));
  }

  /** Expire a single membership atomically, emitting MembershipExpired.v1. */
  private async expireOne(
    id: string,
    organizationId: string,
    today: string,
  ): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      const membershipRepo = manager.getRepository(Membership);
      const historyRepo = manager.getRepository(MembershipHistory);

      const membership = await membershipRepo.findOne({
        where: { id, organization_id: organizationId } as any,
        lock: { mode: 'pessimistic_write' },
      });

      // Re-validate under the lock: another worker, a web request, or a prior
      // run may already have transitioned this membership out of a
      // non-terminal status.
      if (!membership) return false;
      if (!NON_TERMINAL_STATUSES.includes(membership.status as MembershipStatus)) {
        return false;
      }
      if (!membership.end_date || membership.end_date >= today) return false;

      // Existing open renewal debt retains its lifecycle protection.
      if (membership.renewal_date && await this.findRenewalInvoice(manager, membership, membership.renewal_date,
        PAYABLE_INVOICE_STATUSES)) return false;
      if (await this.hasUnconsumedRenewalCycle(manager, membership, today)) return false;

      const expiredAt = new Date();
      await membershipRepo.update({ id, organization_id: organizationId } as any, {
        status: MEMBERSHIP_STATUS.EXPIRED,
      });

      const history = historyRepo.create({
        membership_id: id,
        organization_id: organizationId,
        member_id: membership.member_id,
        from_status: membership.status,
        to_status: MEMBERSHIP_STATUS.EXPIRED,
        transition: 'expire',
        reason: 'Membership end date reached',
        occurred_at: expiredAt,
      });
      await historyRepo.save(history);

      const payload: MembershipExpiredPayloadShape = {
        membershipId: membership.id,
        memberId: membership.member_id,
        expiredAt: expiredAt.toISOString(),
        endDate: membership.end_date,
      };
      await this.outboxService.saveEventEnvelope(
        'MembershipExpired',      // EVENT_TYPES.MEMBERSHIP_EXPIRED
        MEMBERSHIP_EVENT_VERSION, // EVENT_VERSIONS.V1
        organizationId,           // from the row itself: no tenant context available
        payload,
        membership.id,            // correlationId = membership id (existing convention)
        undefined,                // causationId: not used for this event
        manager,                  // transaction-scoped: atomic with the status write
      );

      return true;
    });
  }

  async create(dto: CreateMembershipDto): Promise<Membership> {
    const organizationId = await this.resolveAuthorizedOrg();
    const userId = await this.tenantContextService.getCurrentUserId();
    return this.dataSource.transaction(async (manager) => {
      // WP-04C2-P3 — coordinate with the organization currency (freeze atomicity);
      // acquired before the member-slot lock so organization is outermost.
      const orgCurrency = await lockOrganizationBillingCurrencyForWrite(manager, organizationId);
      await this.lockSlotOwner(manager, organizationId, dto.member_id, true);
      const plan = await this.ensureResourceBelongsToOrg(
        manager.getRepository(MembershipPlan), dto.plan_id, organizationId, 'Membership plan', true,
      );
      if (dto.branch_id) {
        const ok = await this.tenantContextService.validateBranchAccess(organizationId, dto.branch_id, manager);
        if (!ok) throw new BadRequestException('Branch does not belong to the authorized organization');
      }
      // WP-04C2-P3 (D-3): refuse a new membership SALE whose known plan currency is
      // incompatible with the authoritative billing currency, before any write. A
      // zero-price plan produces no financial activity and is not refused.
      if (Number(plan.price) > 0) {
        assertKnownCurrencyCompatible(plan.currency, orgCurrency);
      }
      const membershipRepo = manager.getRepository(Membership);
      const historyRepo = manager.getRepository(MembershipHistory);
      await this.assertActiveSlotAvailable(membershipRepo, organizationId, dto.member_id);
      const startDate = dto.start_date || new Date().toISOString().split('T')[0];
      const endDate = dto.end_date || this.calculateEndDate(startDate, plan.duration_days);
      const membership = membershipRepo.create({
        member_id: dto.member_id, plan_id: dto.plan_id,
        branch_id: dto.branch_id || undefined, organization_id: organizationId,
        status: MEMBERSHIP_STATUS.ACTIVE, start_date: startDate, end_date: endDate,
        renewal_date: endDate, price_at_signup: plan.price, currency_at_signup: plan.currency,
      });
      const saved = await membershipRepo.save(membership);
      const history = historyRepo.create({
        membership_id: saved.id, organization_id: organizationId, member_id: dto.member_id,
        from_status: undefined, to_status: MEMBERSHIP_STATUS.ACTIVE, transition: 'create',
        reason: 'Membership created', changed_by: userId || undefined,
        metadata: { plan_id: dto.plan_id, plan_name: plan.name, price: plan.price, currency: plan.currency },
      });
      await historyRepo.save(history);
      // The sale's invoice (if the plan costs anything) is generated INSIDE this
      // transaction, so a rolled-back membership write can never leave an orphan
      // invoice, and a failed invoice can never leave a membership without one.
      if (Number(plan.price) > 0) {
        const saleAt = new Date();
        // DEAD IN PRODUCTION — kept deliberately, pending a separate decision.
        //
        // This lookup cannot match, and that is structural, not a bug in the
        // predicate: `addDiscount()` only writes a discount for a membership that
        // ALREADY exists (it 404s on an unknown id), while `saved` was inserted
        // three statements above, inside this same transaction. A
        // MEMBERSHIP_MEMBERSHIP_DISCOUNTS row for `saved.id` therefore cannot
        // exist yet, so `discount` is always null here and the ternary below
        // always passes `discount: undefined`.
        //
        // An active discount does reach invoices — on the renewal path, which is
        // where a discount can be in force at the moment an invoice is raised
        // (`renewOne`). Keeping this block is intentional: whether a discount
        // should also apply at sale time is an open design question (answering it
        // means loosening `addDiscount`'s precondition), and deleting this
        // read would prejudge that. Do not read its presence as evidence that
        // sale-time discounts work.
        const discount = await manager.getRepository(MembershipDiscount).findOne({
          where: {
            membership_id: saved.id,
            organization_id: organizationId,
            starts_at: LessThanOrEqual(saleAt),
            ends_at: Or(IsNull(), MoreThan(saleAt)),
          } as any,
          order: MEMBERSHIP_DISCOUNT_TIE_BREAK_ORDER,
        });
        await this.invoicesService.createForMembershipSale({
          organizationId,
          memberId: dto.member_id,
          membershipId: saved.id,
          branchId: dto.branch_id || undefined,
          description: `Membership: ${plan.name}`,
          amount: plan.price,
          discount: discount ? {
            id: discount.id,
            discount_type: discount.discount_type,
            amount: discount.amount,
          } : undefined,
          manager,
        });
      }
      await this.outboxService.saveEventEnvelope(
        'MembershipStarted',                                     // EVENT_TYPES.MEMBERSHIP_STARTED (membership.events.ts:88)
        MEMBERSHIP_EVENT_VERSION,                                // EVENT_VERSIONS.V1 (membership.events.ts:99-101)
        organizationId,                                          // authorized org (server-derived, never from DTO)
        {
          membershipId: saved.id, memberId: saved.member_id, planId: saved.plan_id,
          startDate: saved.start_date, initialFee: plan.price,
        } as MembershipStartedPayloadShape,
        saved.id,                                                // correlationId = membership id (existing convention)
        undefined,                                               // causationId: not used for this event
        manager,                                                 // transaction-scoped: event commits/rolls back with the membership
      );
      return saved;
    }).catch(rethrowActiveSlotConflict);
  }

  async update(id: string, dto: UpdateMembershipDto): Promise<Membership> {
    const organizationId = await this.resolveAuthorizedOrg();
    const membership = await this.membershipRepository.findOne({ where: { id, organization_id: organizationId } as any });
    if (!membership) throw new NotFoundException('Membership not found');
    if (dto.plan_id && dto.plan_id !== membership.plan_id) {
      await this.ensureResourceBelongsToOrg(this.planRepository, dto.plan_id, organizationId, 'Membership plan', true);
    }
    if (dto.branch_id && dto.branch_id !== membership.branch_id) {
      const ok = await this.tenantContextService.validateBranchAccess(organizationId, dto.branch_id);
      if (!ok) throw new BadRequestException('Branch does not belong to the authorized organization');
    }
    const updates: Partial<Membership> = {};
    if (dto.plan_id !== undefined) updates.plan_id = dto.plan_id;
    if (dto.branch_id !== undefined) updates.branch_id = dto.branch_id;
    if (dto.start_date !== undefined) updates.start_date = dto.start_date;
    if (dto.end_date !== undefined) updates.end_date = dto.end_date;
    await this.membershipRepository.update({ id, organization_id: organizationId } as any, updates);
    return this.findOne(id);
  }

  async addDiscount(id: string, dto: CreateMembershipDiscountDto): Promise<MembershipDiscount> {
    const organizationId = await this.resolveAuthorizedOrg();
    const membership = await this.membershipRepository.findOne({ where: { id, organization_id: organizationId } as any });
    if (!membership) throw new NotFoundException('Membership not found');
    const startsAt = dto.starts_at ? new Date(dto.starts_at) : new Date();
    const endsAt = dto.ends_at ? new Date(dto.ends_at) : null;
    if (endsAt && endsAt <= startsAt) throw new BadRequestException('ends_at must be after starts_at');
    // Mirrors the table's CHK_membership_discounts_amount check (`amount <= 100`
    // for a percentage). Without this guard a 150% discount passes DTO validation
    // (the DTO caps every type at 1_000_000_000_000) and violates the constraint,
    // and there is no QueryFailedError filter anywhere in the API to turn that
    // database error into a 4xx — so it would surface as a raw 500.
    if (dto.discount_type === 'percentage' && dto.amount > 100) {
      throw new BadRequestException('A percentage discount cannot exceed 100');
    }
    return this.dataSource.transaction(async (manager) => {
      const membershipRepository = manager.getRepository(Membership);
      const lockedMembership = await membershipRepository.findOne({
        where: { id, organization_id: organizationId } as any,
        lock: { mode: 'pessimistic_write' },
      });
      if (!lockedMembership) throw new NotFoundException('Membership not found');

      const repository = manager.getRepository(MembershipDiscount);
      // The window belongs IN the query. The previous guard read one arbitrary
      // row (`findOne` with no `order`, then an activity test in TypeScript) and
      // assumed a membership can only own one row. That assumption is not
      // enforced by the schema: `UQ_membership_discounts_one_active` is a
      // PARTIAL unique index (`WHERE ends_at IS NULL`), so a row that carries an
      // `ends_at` is invisible to it and two rows per membership are legal —
      // which is exactly what a create/expire/create cycle leaves behind. With
      // both rows present Postgres returned the EXPIRED one (no Sort node in the
      // plan, so heap order decided), the condition below evaluated false, and a
      // second active discount was accepted. See
      // `membership-discount-ambiguity.integration.spec.ts`, which pins the raw
      // plan behaviour and the rejection.
      //
      // Predicate identical to `renewOne`'s and `create()`'s: in force now
      // (`starts_at <= now`) and not yet ended (`ends_at IS NULL OR > now`).
      const inForceAt = new Date();
      const existing = await repository.findOne({
        where: {
          membership_id: id,
          organization_id: organizationId,
          starts_at: LessThanOrEqual(inForceAt),
          ends_at: Or(IsNull(), MoreThan(inForceAt)),
        } as any,
        order: MEMBERSHIP_DISCOUNT_TIE_BREAK_ORDER,
      });
      if (existing) {
        throw new ConflictException('Membership already has an active discount');
      }
      try {
        return await repository.save(repository.create({
          membership_id: id,
          organization_id: organizationId,
          discount_type: dto.discount_type,
          amount: dto.amount.toFixed(2),
          starts_at: startsAt,
          ends_at: endsAt,
        }));
      } catch (error) {
        // The window check above is a belt, not the whole guard: a row that
        // starts in the FUTURE (`starts_at > now`, `ends_at IS NULL`) is not in
        // force now, so that predicate skips it and a second open-ended row can
        // still reach this INSERT. The real guard is the partial unique index
        // UQ_membership_discounts_one_active on `(membership_id) WHERE ends_at
        // IS NULL`, and the decision is taken here — the same shape as the
        // payout-period race in commission-payouts.service.ts. Mapping the
        // SQLSTATE to the guard's own message keeps the loser a controlled 409
        // instead of an unhandled QueryFailedError (500). The transaction is
        // already aborted at this point, so nothing may be queried inside it.
        // On THIS insert a 23505 can only be that index: the PK is
        // database-generated, FK failures are 23503 and CHECK failures 23514.
        if (isUniqueViolation(error)) {
          throw new ConflictException('Membership already has an active discount');
        }
        throw error;
      }
    });
  }

  private async transitionState(
    id: string,
    targetStatus: MembershipStatus,
    dto: MembershipLifecycleDto,
    requiredSource?: MembershipStatus,
  ): Promise<Membership> {
    const organizationId = await this.resolveAuthorizedOrg();
    const userId = await this.tenantContextService.getCurrentUserId();
    return this.dataSource.transaction(async (manager) => {
      const membershipRepo = manager.getRepository(Membership);
      const historyRepo = manager.getRepository(MembershipHistory);
      const scope = { id, organization_id: organizationId };
      const acquiringSlot = targetStatus === MEMBERSHIP_STATUS.ACTIVE;
      let memberId: string | undefined;
      if (acquiringSlot) {
        // Use the scoped lookup only to identify the parent. Revalidate the
        // target after taking the parent lock, then the membership lock.
        const target = await membershipRepo.findOneBy(scope);
        if (!target) throw new NotFoundException('Membership not found');
        memberId = target.member_id;
        await this.lockSlotOwner(manager, organizationId, memberId, false);
      }
      const membership = await membershipRepo.findOne({
        where: { ...scope, ...(memberId === undefined ? {} : { member_id: memberId }) },
        lock: { mode: 'pessimistic_write' },
      });
      if (!membership) throw new NotFoundException('Membership not found');
      const currentStatus = membership.status;
      if (!VALID_TRANSITIONS[currentStatus]?.includes(targetStatus) ||
          (requiredSource !== undefined && currentStatus !== requiredSource)) {
        throw new BadRequestException(`Invalid transition from '${currentStatus}' to '${targetStatus}'`);
      }
      if (acquiringSlot) {
        await this.assertActiveSlotAvailable(membershipRepo, organizationId, membership.member_id);
      }
      if (targetStatus === MEMBERSHIP_STATUS.CANCELLED) {
        // Serialize with settlement on any linked invoice that has an in-flight
        // provider payment. Preparation cannot add one while we hold this membership.
        await manager.getRepository(Invoice).createQueryBuilder('invoice')
          .innerJoin(Payment, 'payment', 'payment.invoice_id = invoice.id AND payment.organization_id = invoice.organization_id')
          .where('invoice.membership_id = :id AND invoice.organization_id = :organizationId', { id, organizationId })
          .andWhere('payment.status = :pending AND payment.operation_kind <> :manual', {
            pending: PAYMENT_STATUS.PENDING, manual: PAYMENT_OPERATION_KIND.MANUAL,
          })
          .orderBy('invoice.id', 'ASC')
          .setLock('pessimistic_write', undefined, ['invoice'])
          .getMany();
      }
      const transitionName = TRANSITION_NAMES[`${currentStatus}->${targetStatus}`] || targetStatus;
      const updates: Partial<Membership> = { status: targetStatus };
      const now = new Date();
      if (targetStatus === MEMBERSHIP_STATUS.CANCELLED) { updates.cancelled_at = now; updates.cancellation_reason = dto.reason || undefined; }
      if (targetStatus === MEMBERSHIP_STATUS.PAUSED) updates.paused_at = now;
      if (targetStatus === MEMBERSHIP_STATUS.FROZEN) updates.frozen_at = now;
      let effectiveEndDate: string | undefined;
      if (targetStatus === MEMBERSHIP_STATUS.ACTIVE) {
        if (currentStatus === MEMBERSHIP_STATUS.PAUSED) { updates.paused_at = null as any; updates.pause_end_at = null as any; }
        if (currentStatus === MEMBERSHIP_STATUS.FROZEN) {
          updates.frozen_at = null as any;
          // Extend the membership's end_date by the number of whole calendar days
          // frozen, so frozen time is not deducted from the paid term.
          if (membership.end_date && membership.frozen_at) {
            const frozenDays = diffDays(membership.frozen_at, now);
            if (frozenDays >= 1) {
              updates.end_date = addDaysToDate(membership.end_date, frozenDays);
            }
          }
        }
        // Both resume and unfreeze report the corrected end_date (extended term).
        effectiveEndDate = updates.end_date || membership.end_date;
      }
      const result = await membershipRepo.update({ ...scope, status: currentStatus }, updates);
      if (result.affected !== 1) throw new ConflictException('Membership changed during transition');
      const history = historyRepo.create({
        membership_id: id, organization_id: organizationId, member_id: membership.member_id,
        from_status: currentStatus, to_status: targetStatus, transition: transitionName,
        reason: dto.reason || undefined, changed_by: userId || undefined, occurred_at: now,
      });
      await historyRepo.save(history);
      const eventPayload = this.buildLifecycleEventPayload(transitionName, membership, dto, now, effectiveEndDate);
      if (eventPayload) {
        await this.outboxService.saveEventEnvelope(
          eventPayload.eventType,
          MEMBERSHIP_EVENT_VERSION,
          organizationId,
          eventPayload.payload,
          membership.id,
          undefined,
          manager,
        );
      }
      return membershipRepo.findOneByOrFail(scope);
    }).catch(rethrowActiveSlotConflict);
  }

  async pause(id: string, dto: MembershipLifecycleDto = {}): Promise<Membership> { return this.transitionState(id, MEMBERSHIP_STATUS.PAUSED as MembershipStatus, dto); }
  async resume(id: string, dto: MembershipLifecycleDto = {}): Promise<Membership> {
    return this.transitionState(id, MEMBERSHIP_STATUS.ACTIVE, dto, MEMBERSHIP_STATUS.PAUSED);
  }
  async freeze(id: string, dto: MembershipLifecycleDto = {}): Promise<Membership> { return this.transitionState(id, MEMBERSHIP_STATUS.FROZEN as MembershipStatus, dto); }
  async unfreeze(id: string, dto: MembershipLifecycleDto = {}): Promise<Membership> {
    return this.transitionState(id, MEMBERSHIP_STATUS.ACTIVE, dto, MEMBERSHIP_STATUS.FROZEN);
  }
  async cancel(id: string, dto: MembershipLifecycleDto = {}): Promise<Membership> { return this.transitionState(id, MEMBERSHIP_STATUS.CANCELLED as MembershipStatus, dto); }
  async expire(id: string, dto: MembershipLifecycleDto = {}): Promise<Membership> { return this.transitionState(id, MEMBERSHIP_STATUS.EXPIRED as MembershipStatus, dto); }

  /**
   * Extend (or shorten) a membership's end date by a signed number of days.
   *
   * Extend deliberately sits outside `VALID_TRANSITIONS`: it changes
   * `end_date`, not `status`, so it is not a state-machine edge. The write
   * still follows the lifecycle pattern — one transaction, a history row, an
   * outbox event, and the fresh membership returned.
   *
   * Idempotency: the replay read is
   * `(membership_id, organization_id, reference_type='extend', reference_id=key)`
   * and is backed by the partial unique index
   * `UQ_membership_history_extend_key`. A same-key retry returns the current
   * membership with `created: false` and writes nothing.
   *
   * The membership row is locked for the duration. That is not needed for the
   * same-key case (the index covers it) but IS needed for two concurrent
   * extends with DIFFERENT keys: without the lock both transactions read the
   * same `end_date`, both compute the same new value, and one extension is
   * lost. The module already uses `pessimistic_write` in `renewOne`,
   * `expireOne` and `addDiscount`.
   */
  async extend(id: string, dto: ExtendMembershipDto): Promise<ExtendMembershipResult> {
    const organizationId = await this.resolveAuthorizedOrg();
    const userId = await this.tenantContextService.getCurrentUserId();
    try {
      return await this.dataSource.transaction(async (manager) => {
        const membershipRepo = manager.getRepository(Membership);
        const historyRepo = manager.getRepository(MembershipHistory);
        const membership = await membershipRepo.findOne({
          where: { id, organization_id: organizationId } as any,
          lock: { mode: 'pessimistic_write' },
        });
        if (!membership) throw new NotFoundException('Membership not found');

        // Replay BEFORE the eligibility guards: a retry of an extension that
        // already succeeded must return the original outcome even if the
        // membership has since been cancelled or expired.
        const existing = await historyRepo.findOne({
          where: {
            membership_id: id,
            organization_id: organizationId,
            reference_type: EXTEND_REFERENCE_TYPE,
            reference_id: dto.idempotency_key,
          } as any,
        });
        if (existing) return { membership, created: false };

        this.assertExtendableStatus(membership, 'extend');
        if (!membership.end_date) {
          throw new BadRequestException('Membership has no end date to extend');
        }
        const previousEndDate = membership.end_date;
        const newEndDate = addDaysToDate(previousEndDate, dto.days);
        if (newEndDate < membership.start_date) {
          throw new ConflictException(
            'Extended end date would fall before the membership start date',
          );
        }

        await membershipRepo.update(
          { id, organization_id: organizationId } as any,
          { end_date: newEndDate },
        );
        await historyRepo.save(historyRepo.create({
          membership_id: id,
          organization_id: organizationId,
          member_id: membership.member_id,
          from_status: membership.status,
          to_status: membership.status,
          transition: 'extend',
          reason: dto.reason,
          changed_by: userId || undefined,
          reference_type: EXTEND_REFERENCE_TYPE,
          reference_id: dto.idempotency_key,
          metadata: {
            previous_end_date: previousEndDate,
            new_end_date: newEndDate,
            days: dto.days,
          },
        }));
        await this.outboxService.saveEventEnvelope(
          'MembershipExtended',        // EVENT_TYPES.MEMBERSHIP_EXTENDED
          MEMBERSHIP_EVENT_VERSION,    // EVENT_VERSIONS.V1
          organizationId,              // authorized org, never client-supplied
          {
            membershipId: membership.id,
            memberId: membership.member_id,
            previousEndDate,
            newEndDate,
            days: dto.days,
            reason: dto.reason,
            extendedBy: userId ?? null,
          } as MembershipExtendedPayloadShape,
          membership.id,               // correlationId = membership id (existing convention)
          undefined,                   // causationId: not used for this event
          manager,                     // transaction-scoped: atomic with the date write
        );

        const fresh = await membershipRepo.findOne({
          where: { id, organization_id: organizationId } as any,
        });
        if (!fresh) throw new NotFoundException('Membership not found');
        return { membership: fresh, created: true };
      });
    } catch (error) {
      // Backstop for a same-key request that raced past the replay read. The
      // membership lock makes this unreachable in the normal path; it exists so
      // the unique index is a correctness guarantee rather than a 500. A 23505
      // here can only be UQ_membership_history_extend_key: the history PK is
      // database-generated and the table has no other unique constraint. The
      // transaction is already aborted, so the replay read happens outside it.
      if (!isUniqueViolation(error)) throw error;
      const existing = await this.historyRepository.findOne({
        where: {
          membership_id: id,
          organization_id: organizationId,
          reference_type: EXTEND_REFERENCE_TYPE,
          reference_id: dto.idempotency_key,
        } as any,
      });
      if (!existing) throw error;
      const membership = await this.membershipRepository.findOne({
        where: { id, organization_id: organizationId } as any,
      });
      if (!membership) throw new NotFoundException('Membership not found');
      return { membership, created: false };
    }
  }

  /**
   * Move a membership to another branch in the same organization.
   *
   * Transfer changes only `branch_id`; pricing is locked in at signup
   * (`price_at_signup`), and plans/discounts carry no branch, so nothing
   * financial moves.
   *
   * Naturally idempotent: a repeat targeting the current branch is a no-op —
   * no history row and no event. An actual change writes `MembershipHistory`
   * (`transition = 'transfer'`) and emits `MembershipTransferred.v1` with the
   * committed payload shape.
   *
   * The target lookup is organization-scoped, so a cross-tenant branch id is
   * indistinguishable from a missing one (404) and cannot be used to probe
   * another tenant's data.
   */
  async transfer(id: string, dto: TransferMembershipDto): Promise<Membership> {
    const organizationId = await this.resolveAuthorizedOrg();
    const userId = await this.tenantContextService.getCurrentUserId();
    return this.dataSource.transaction(async (manager) => {
      const membershipRepo = manager.getRepository(Membership);
      const historyRepo = manager.getRepository(MembershipHistory);
      const membership = await membershipRepo.findOne({
        where: { id, organization_id: organizationId } as any,
        lock: { mode: 'pessimistic_write' },
      });
      if (!membership) throw new NotFoundException('Membership not found');

      this.assertExtendableStatus(membership, 'transfer');

      if (membership.branch_id === dto.to_branch_id) return membership;

      const fromBranchId = membership.branch_id;
      if (!fromBranchId) {
        // `MembershipTransferredPayload.fromBranchId` is a required string, so
        // a membership with no branch has no representable transfer event.
        throw new BadRequestException(
          'Membership has no current branch to transfer from',
        );
      }

      const target = await manager.getRepository(Branch).findOne({
        where: { id: dto.to_branch_id, organization_id: organizationId },
      });
      if (!target) throw new NotFoundException('Branch not found');
      if (!target.is_active) {
        throw new ConflictException('Target branch is inactive');
      }

      await membershipRepo.update(
        { id, organization_id: organizationId } as any,
        { branch_id: dto.to_branch_id },
      );
      await historyRepo.save(historyRepo.create({
        membership_id: id,
        organization_id: organizationId,
        member_id: membership.member_id,
        from_status: membership.status,
        to_status: membership.status,
        transition: 'transfer',
        reason: dto.reason || undefined,
        changed_by: userId || undefined,
        metadata: {
          from_branch_id: fromBranchId,
          to_branch_id: dto.to_branch_id,
        },
      }));
      await this.outboxService.saveEventEnvelope(
        'MembershipTransferred',     // EVENT_TYPES.MEMBERSHIP_TRANSFERRED
        MEMBERSHIP_EVENT_VERSION,    // EVENT_VERSIONS.V1
        organizationId,              // authorized org, never client-supplied
        {
          membershipId: membership.id,
          memberId: membership.member_id,
          fromBranchId,
          toBranchId: dto.to_branch_id,
          transferDate: new Date().toISOString(),
        },
        membership.id,               // correlationId = membership id (existing convention)
        undefined,                   // causationId: not used for this event
        manager,                     // transaction-scoped: atomic with the branch write
      );

      const fresh = await membershipRepo.findOne({
        where: { id, organization_id: organizationId } as any,
      });
      if (!fresh) throw new NotFoundException('Membership not found');
      return fresh;
    });
  }

  /** Extend and transfer are legal only while the membership is still in force. */
  private assertExtendableStatus(
    membership: Membership,
    action: 'extend' | 'transfer',
  ): void {
    if (!NON_TERMINAL_STATUSES.includes(membership.status as MembershipStatus)) {
      throw new BadRequestException(
        `Cannot ${action} a membership with status '${membership.status}'`,
      );
    }
  }

  private calculateEndDate(startDate: string, durationDays: number): string {
    const start = new Date(startDate);
    start.setDate(start.getDate() + durationDays);
    return start.toISOString().split('T')[0];
  }

  private buildLifecycleEventPayload(transitionName: string, membership: Membership, dto: MembershipLifecycleDto, now: Date, effectiveEndDate?: string): { eventType: string; payload: Record<string, any> } | null {
    const transitionedAt = now.toISOString();
    switch (transitionName) {
      case 'pause': return { eventType: 'MembershipPaused', payload: { membershipId: membership.id, pauseStartDate: transitionedAt, pauseFee: '0' } };
      case 'resume': {
        const endDate = effectiveEndDate || membership.end_date;
        const remainingDays = endDate ? diffDays(now, new Date(endDate + 'T00:00:00Z')) : 0;
        return { eventType: 'MembershipResumed', payload: { membershipId: membership.id, resumeDate: transitionedAt, remainingDays } };
      }
      case 'freeze': {
        // freezeDurationDays is a placeholder until the freeze-duration feature is implemented.
        // Currently all freezes are open-ended (see docs/event-contracts.md — freezeEndDate
        // is documented as optional for this reason).
        return { eventType: 'MembershipFreezeStarted', payload: { membershipId: membership.id, freezeStartDate: transitionedAt, freezeDurationDays: 0 } };
      }
      case 'unfreeze': {
        const endDate = effectiveEndDate || membership.end_date;
        const daysRemaining = endDate ? diffDays(now, new Date(endDate + 'T00:00:00Z')) : 0;
        return { eventType: 'MembershipFreezeEnded', payload: { membershipId: membership.id, freezeEndDate: transitionedAt, actualEndDate: endDate, daysRemaining } };
      }
      case 'cancel': return { eventType: 'MembershipCancelled', payload: { membershipId: membership.id, cancellationDate: transitionedAt, reason: dto.reason } };
      case 'expire': return { eventType: 'MembershipExpired', payload: { membershipId: membership.id, memberId: membership.member_id, expiredAt: transitionedAt, endDate: membership.end_date } };
      default: return null;
    }
  }

}

export { MEMBERSHIP_STATUS, MembershipStatus, VALID_TRANSITIONS, TRANSITION_NAMES, NON_TERMINAL_STATUSES };
