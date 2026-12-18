import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { isUUID } from 'class-validator';
import { Member } from '../../members/entities/member.entity';
import { assertLoyaltyBalance, lockLoyaltyAccount, loyaltyCutoff } from './loyalty-ledger';
import { LoyaltyAccount } from '../entities/loyalty-account.entity';
import { LoyaltyTransaction } from '../entities/loyalty-transaction.entity';
import { LoyaltyRule } from '../entities/loyalty-rule.entity';
import { Organization } from '../../tenancy/entities/organization.entity';
import { OutboxService } from '../../shared/outbox/outbox.service';
import {
  LOYALTY_TRIGGER_EVENTS,
  LOYALTY_TRANSACTION_TYPES,
  LOYALTY_REFERENCE_TYPES,
  LOYALTY_EVENT_TYPES,
  LOYALTY_EVENT_VERSION,
  DEFAULT_POINTS_EXPIRY_DAYS,
} from '../loyalty.constants';

export interface CheckInEventInput {
  organizationId: string;
  memberId: string;
  eventType: string;
  eventId: string;
  envelopeId: string;
  eventTime: string;
}

type ReceiptOutcome = 'pending' | 'ignored' | 'no_rule' | 'cap' |
  'awarded' | 'historical_award' | 'historical_unknown';

interface AttendanceSource {
  member_id: string;
  event_type: string;
  event_time: Date;
  occurrence_day: string;
}

interface HistoricalEarn {
  id: string;
  reference_id: string | null;
  occurrence_day: string | null;
}

/**
 * Input payload for the `workout_logged` trigger (mirrors WorkoutSessionLoggedPayload).
 *
 * NO PRODUCER EXISTS IN PHASE 2 — this handler is built against the defined
 * contract and is inert until the Workouts module emits `WorkoutSessionLogged.v1`.
 */
export interface WorkoutLoggedEventInput {
  organizationId: string;
  memberId: string;
  sessionId: string;
  sessionDate?: string;
}

export interface AccrualResult {
  awarded: boolean;
  accountId?: string;
  transactionId?: string;
  points?: number;
  /** Human-readable reason when no points were awarded. */
  reason: string;
}

/**
 * Loyalty accrual — the module's synchronous event consumer (see §12 Q21).
 *
 * This service is the inbox consumer handler: given an inbound domain event it matches
 * a LoyaltyRule, enforces the per-day cap, and writes the earn transaction plus the
 * account balance update in ONE DB transaction, then emits `LoyaltyPointsAwarded.v1`
 * through the transactional outbox.
 *
 * WIRING: the outbox-to-consumer dispatch chain exists (`OutboxWorker` →
 * `OutboxPoller` → `EventHandlerRegistry`), and `handleCheckIn()` is wired
 * through it — `LoyaltyModule.onModuleInit()` registers this handler against
 * `AttendanceEventRecorded.v1`.
 *
 * The `WorkoutSessionLogged.v1` accrual path is the dead one:
 * `handleWorkoutLogged()` has no registration and no producer, because the
 * Workouts module does not yet emit that event.
 */
@Injectable()
export class LoyaltyAccrualService {
  private readonly logger = new Logger(LoyaltyAccrualService.name);

  constructor(
    @InjectRepository(LoyaltyAccount)
    private readonly accountRepository: Repository<LoyaltyAccount>,
    @InjectRepository(LoyaltyTransaction)
    private readonly transactionRepository: Repository<LoyaltyTransaction>,
    @InjectRepository(LoyaltyRule)
    private readonly ruleRepository: Repository<LoyaltyRule>,
    @InjectRepository(Organization)
    private readonly organizationRepository: Repository<Organization>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly outboxService: OutboxService,
  ) {}

  async handleCheckIn(input: CheckInEventInput): Promise<AccrualResult> {
    if (![input.organizationId, input.memberId, input.eventId, input.envelopeId].every(value => isUUID(value)) ||
        !['CHECK_IN', 'CHECK_OUT'].includes(input.eventType) ||
        typeof input.eventTime !== 'string' || !Number.isFinite(Date.parse(input.eventTime))) {
      throw new Error('Invalid loyalty attendance envelope');
    }

    const scope = {
      organizationId: input.organizationId,
      memberId: input.memberId,
      sourceId: input.eventId,
      envelopeId: input.envelopeId,
    };
    const { organizationId, memberId, sourceId, envelopeId } = scope;

    return this.dataSource.transaction(async (manager) => {
      const [source]: AttendanceSource[] = await manager.query(`
        SELECT source.member_id, source.event_type, source.event_time,
               (source.event_time AT TIME ZONE 'UTC')::date::text AS occurrence_day
        FROM "ATTENDANCE_ATTENDANCE_EVENTS" source
        JOIN "MEMBERS_MEMBERS" member ON member.id = source.member_id
                                    AND member.organization_id = source.organization_id
        WHERE source.id = $1 AND source.organization_id = $2 AND source.member_id = $3
          AND source.event_time = $4::timestamptz
          AND EXISTS (SELECT 1 FROM "ATTENDANCE_ACCESS_DECISIONS" decision
                      WHERE decision.attendance_event_id = source.id
                      HAVING count(*) = 1 AND bool_and(decision.is_granted))
      `, [sourceId, organizationId, memberId, input.eventTime]);
      if (!source || source.event_type !== input.eventType) {
        throw new Error('Loyalty attendance envelope does not match a granted tenant source');
      }

      // Same activity serializes here even if a delivery has a new transport ID.
      // Every caller then takes the delivery lock before taking any account lock.
      await manager.query(`
        INSERT INTO "LOYALTY_ACTIVITY_RECEIPTS"
          (organization_id, source_event_id, member_id, event_kind, occurred_at, outcome)
        VALUES ($1, $2, $3, $4, $5, 'pending') ON CONFLICT DO NOTHING
      `, [organizationId, sourceId, memberId, source.event_type, source.event_time]);
      const [receipt]: { outcome: ReceiptOutcome; member_id: string; event_kind: string; occurred_at: Date }[] =
        await manager.query(`
          SELECT outcome, member_id, event_kind, occurred_at FROM "LOYALTY_ACTIVITY_RECEIPTS"
          WHERE organization_id = $1 AND source_event_id = $2 FOR UPDATE
        `, [organizationId, sourceId]);
      if (receipt.member_id !== source.member_id || receipt.event_kind !== source.event_type ||
          receipt.occurred_at.getTime() !== source.event_time.getTime()) {
        throw new Error('Conflicting loyalty activity identity');
      }

      await manager.query(`
        INSERT INTO "LOYALTY_DELIVERY_IDENTITIES" (organization_id, envelope_id, source_event_id)
        VALUES ($1, $2, $3) ON CONFLICT DO NOTHING
      `, [organizationId, envelopeId, sourceId]);
      const [delivery]: { matches: boolean }[] = await manager.query(`
        SELECT source_event_id = $3 AS matches FROM "LOYALTY_DELIVERY_IDENTITIES"
        WHERE organization_id = $1 AND envelope_id = $2
      `, [organizationId, envelopeId, sourceId]);
      if (!delivery.matches) throw new Error('Conflicting loyalty delivery identity');

      if (receipt.outcome !== 'pending' && receipt.outcome !== 'historical_unknown') {
        return { awarded: false, reason: receipt.outcome };
      }
      if (source.event_type === 'CHECK_OUT') {
        return this.completeAttendance(manager, scope, 'ignored');
      }

      let account = await lockLoyaltyAccount(manager, organizationId, memberId);
      if (!account) {
        // An account row cannot be locked before it exists. Serialize first
        // processing on the member row and re-read before resolving the rule.
        await manager.getRepository(Member).findOneOrFail({
          where: { organization_id: organizationId, id: memberId },
          select: { id: true },
          lock: { mode: 'pessimistic_write' },
        });
        account = await lockLoyaltyAccount(manager, organizationId, memberId);
      }
      const historical = await this.historicalAttendanceAwards(manager, account);
      const historicAward = historical.find(row => row.reference_id === sourceId.toLowerCase());
      if (historicAward) {
        return this.completeAttendance(manager, scope, 'historical_award', historicAward.id);
      }
      if (receipt.outcome === 'historical_unknown') {
        throw new Error('Historical loyalty acknowledgement has no attributable award');
      }

      const rules = await manager.getRepository(LoyaltyRule).find({
        where: {
          organization_id: organizationId,
          trigger_event: LOYALTY_TRIGGER_EVENTS.CHECK_IN,
          is_active: true,
        },
        take: 2,
      });
      if (rules.length === 0) return this.completeAttendance(manager, scope, 'no_rule');
      if (rules.length !== 1) throw new Error('Ambiguous active loyalty check-in rules');
      const [rule] = rules;
      if (!Number.isSafeInteger(rule.points_per_event) || rule.points_per_event <= 0 ||
          !Number.isSafeInteger(rule.max_per_day) || rule.max_per_day < 0) {
        throw new Error('Invalid active loyalty check-in rule');
      }
      if (rule.max_per_day === 0) return this.completeAttendance(manager, scope, 'cap');

      account ??= await this.getOrCreateAccount(manager, scope);
      const [{ count }]: { count: string }[] = await manager.query(`
        SELECT COUNT(*) AS count FROM "LOYALTY_ACTIVITY_RECEIPTS"
        WHERE organization_id = $1 AND member_id = $2 AND outcome = 'awarded'
          AND occurred_at >= ($3::date::timestamp AT TIME ZONE 'UTC')
          AND occurred_at < (($3::date + 1)::timestamp AT TIME ZONE 'UTC')
      `, [organizationId, memberId, source.occurrence_day]);
      const priorAwards = historical.filter(row => row.occurrence_day === source.occurrence_day).length;
      if (Number(count) + priorAwards >= rule.max_per_day) {
        return this.completeAttendance(manager, scope, 'cap');
      }

      const transaction = await this.persistAward(manager, account, rule, {
        organizationId, memberId, referenceId: sourceId.toLowerCase(),
        referenceType: LOYALTY_REFERENCE_TYPES.CHECK_IN,
        description: 'Check-in at the gym', envelopeId,
      });
      await this.completeAttendance(manager, scope, 'awarded', transaction.id, rule.id);
      return {
        awarded: true, accountId: account.id, transactionId: transaction.id,
        points: transaction.points, reason: 'awarded',
      };
    });
  }

  private async completeAttendance(
    manager: EntityManager,
    scope: { organizationId: string; sourceId: string },
    outcome: ReceiptOutcome,
    transactionId?: string,
    ruleId?: string,
  ): Promise<AccrualResult> {
    await manager.query(`
      UPDATE "LOYALTY_ACTIVITY_RECEIPTS" SET outcome = $3, transaction_id = $4, rule_id = $5
      WHERE organization_id = $1 AND source_event_id = $2
    `, [scope.organizationId, scope.sourceId, outcome, transactionId ?? null, ruleId ?? null]);
    return { awarded: false, reason: outcome };
  }

  private async historicalAttendanceAwards(
    manager: EntityManager,
    account: LoyaltyAccount | null,
  ): Promise<HistoricalEarn[]> {
    if (!account) return [];
    await assertLoyaltyBalance(manager.getRepository(LoyaltyTransaction), account);
    const rows: HistoricalEarn[] = await manager.query(`
      SELECT txn.id, source.id::text AS reference_id,
             (source.event_time AT TIME ZONE 'UTC')::date::text AS occurrence_day
      FROM "LOYALTY_TRANSACTIONS" txn
      LEFT JOIN "ATTENDANCE_ATTENDANCE_EVENTS" source
             ON source.id = CASE
               WHEN txn.points > 0 AND txn.reference_id ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
               THEN txn.reference_id::uuid
             END
            AND source.organization_id = $2 AND source.member_id = $3
            AND source.event_type = 'CHECK_IN'
            AND EXISTS (SELECT 1 FROM "ATTENDANCE_ACCESS_DECISIONS" decision
                        WHERE decision.attendance_event_id = source.id
                        HAVING count(*) = 1 AND bool_and(decision.is_granted))
      WHERE txn.account_id = $1 AND txn.transaction_type = 'earn'
        AND txn.reference_type = 'check_in' AND txn.balance_delta IS NULL
    `, [account.id, account.organization_id, account.member_id]);
    const seen = new Set<string>();
    for (const row of rows) {
      if (!row.reference_id || seen.has(row.reference_id)) {
        throw new Error('Historical loyalty attendance awards require reconciliation');
      }
      seen.add(row.reference_id);
    }
    return rows;
  }

  /**
   * Process an inbound `WorkoutSessionLogged.v1` event.
   *
   * The consumer logic is implemented against the defined contract, but there is no
   * producer in Phase 2 (the Workouts module does not emit this event). This
   * handler correctly does nothing when no such event is delivered — proven by tests.
   */
  async handleWorkoutLogged(input: WorkoutLoggedEventInput): Promise<AccrualResult> {
    return this.awardForTrigger({
      organizationId: input.organizationId,
      memberId: input.memberId,
      triggerEvent: LOYALTY_TRIGGER_EVENTS.WORKOUT_LOGGED,
      referenceType: LOYALTY_REFERENCE_TYPES.WORKOUT_SESSION,
      referenceId: input.sessionId,
      description: 'Workout session logged',
      occurredAt: input.sessionDate ? new Date(input.sessionDate) : new Date(),
    });
  }

  // -------------------------------------------------------------------------
  // Core accrual: shared by both triggers
  // -------------------------------------------------------------------------

  private async awardForTrigger(params: {
    organizationId: string;
    memberId: string;
    triggerEvent: string;
    referenceType: string;
    referenceId: string | null;
    description: string;
    occurredAt: Date;
  }): Promise<AccrualResult> {
    const rule = await this.ruleRepository.findOne({
      where: {
        organization_id: params.organizationId,
        trigger_event: params.triggerEvent,
        is_active: true,
      },
    });
    if (!rule) {
      return { awarded: false, reason: `No active ${params.triggerEvent} rule for org ${params.organizationId}` };
    }

    try {
      return await this.dataSource.transaction(async (manager) => {
        const account = await this.getOrCreateAccount(manager, params);

        if (await this.reachedDailyCap(
          manager, account.id, params.referenceType, params.occurredAt, rule.max_per_day,
        )) {
          return { awarded: false, reason: `Daily cap (${rule.max_per_day}) reached for ${params.triggerEvent}` };
        }

        const savedTxn = await this.persistAward(manager, account, rule, params);
        return {
          awarded: true,
          accountId: account.id,
          transactionId: savedTxn.id,
          points: rule.points_per_event,
          reason: `Awarded ${rule.points_per_event} pts for ${params.triggerEvent}`,
        };
      });
    } catch (error) {
      this.logger.error(
        `Loyalty accrual failed for ${params.triggerEvent}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return { awarded: false, reason: `Accrual error: ${error instanceof Error ? error.message : String(error)}` };
    }
  }

  private async persistAward(
    manager: EntityManager,
    account: LoyaltyAccount,
    rule: LoyaltyRule,
    params: {
      organizationId: string;
      memberId: string;
      referenceType: string;
      referenceId: string | null;
      description: string;
      envelopeId?: string;
    },
  ): Promise<LoyaltyTransaction> {
    const org = await manager.getRepository(Organization).findOneByOrFail({ id: params.organizationId });
    const expiryDays = org.points_expiry_days ?? DEFAULT_POINTS_EXPIRY_DAYS;
    const createdAt = new Date(await loyaltyCutoff(manager));
    const repo = manager.getRepository(LoyaltyTransaction);
    const txn = repo.create({
      account_id: account.id,
      transaction_type: LOYALTY_TRANSACTION_TYPES.EARN,
      points: rule.points_per_event,
      balance_delta: rule.points_per_event,
      remaining_points: rule.points_per_event,
      reference_type: params.referenceType,
      reference_id: params.referenceId,
      description: params.description,
      created_at: createdAt,
      expires_at: new Date(createdAt.getTime() + expiryDays * 24 * 60 * 60 * 1000),
    });
    const saved = await repo.save(txn);
    const conditions = { id: account.id, organization_id: params.organizationId, member_id: params.memberId };
    await manager.getRepository(LoyaltyAccount).increment(conditions, 'balance', rule.points_per_event);
    await manager.getRepository(LoyaltyAccount).increment(conditions, 'lifetime_points_earned', rule.points_per_event);
    await this.outboxService.saveEventEnvelope(
      LOYALTY_EVENT_TYPES.LOYALTY_POINTS_AWARDED,
      LOYALTY_EVENT_VERSION,
      params.organizationId,
      {
        accountId: account.id, memberId: params.memberId, points: rule.points_per_event,
        transactionId: saved.id, referenceType: params.referenceType,
        referenceId: params.referenceId, description: params.description,
      },
      saved.id,
      params.envelopeId,
      manager,
    );
    return saved;
  }

  private async getOrCreateAccount(
    manager: EntityManager,
    { organizationId, memberId }: { organizationId: string; memberId: string },
  ): Promise<LoyaltyAccount> {
    await manager.query(`
      INSERT INTO "LOYALTY_ACCOUNTS" (organization_id, member_id)
      VALUES ($1, $2) ON CONFLICT (organization_id, member_id) DO NOTHING
    `, [organizationId, memberId]);
    const account = await lockLoyaltyAccount(manager, organizationId, memberId);
    if (!account) throw new Error('Loyalty account disappeared during creation');
    return account;
  }

  private async reachedDailyCap(
    manager: EntityManager,
    accountId: string,
    referenceType: string,
    day: Date,
    maxPerDay: number,
  ): Promise<boolean> {
    const start = new Date(day);
    start.setHours(0, 0, 0, 0);
    const end = new Date(day);
    end.setHours(23, 59, 59, 999);

    const count = await manager
      .getRepository(LoyaltyTransaction)
      .createQueryBuilder('txn')
      .where('txn.account_id = :accountId', { accountId })
      .andWhere('txn.reference_type = :referenceType', { referenceType })
      .andWhere('txn.transaction_type = :txnType', { txnType: LOYALTY_TRANSACTION_TYPES.EARN })
      .andWhere('txn.created_at >= :start', { start })
      .andWhere('txn.created_at <= :end', { end })
      .getCount();

    return count >= maxPerDay;
  }
}
