import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { LoyaltyAccount } from '../entities/loyalty-account.entity';
import { LoyaltyTransaction } from '../entities/loyalty-transaction.entity';
import { AdjustLoyaltyPointsDto } from '../dto/adjust-loyalty-points.dto';
import {
  LOYALTY_EVENT_TYPES,
  LOYALTY_EVENT_VERSION,
  LOYALTY_REFERENCE_TYPES,
  LOYALTY_TRANSACTION_TYPES,
} from '../loyalty.constants';
import { TenantContextService } from '../../shared/tenant/tenant-context.service';
import { OutboxService } from '../../shared/outbox/outbox.service';
import { assertLoyaltyBalance, lockLoyaltyAccount, loyaltyCutoff } from './loyalty-ledger';

export interface AdjustLoyaltyPointsResult {
  transaction: LoyaltyTransaction;
  /** Account balance after the adjustment (or the current balance on replay). */
  balance: number;
  /** False when an existing transaction was replayed for the same idempotency key. */
  created: boolean;
}

/**
 * Adjust one tenant-scoped account atomically with its credit allocation,
 * audit ledger entry and outgoing event.
 */
@Injectable()
export class LoyaltyAdjustService {
  constructor(
    @InjectRepository(LoyaltyAccount)
    private readonly accountRepository: Repository<LoyaltyAccount>,
    @InjectRepository(LoyaltyTransaction)
    private readonly transactionRepository: Repository<LoyaltyTransaction>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly tenantContextService: TenantContextService,
    private readonly outboxService: OutboxService,
  ) {}

  private async getOrganizationId(): Promise<string> {
    const currentOrgId =
      await this.tenantContextService.getCurrentOrganizationId();
    if (currentOrgId) {
      return currentOrgId;
    }
    const requestedOrgId =
      await this.tenantContextService.getRequestedOrganizationId();
    if (!requestedOrgId) {
      throw new NotFoundException('Organization context not found');
    }
    return this.tenantContextService.requireOrganizationAccess(requestedOrgId);
  }

  async adjust(
    memberId: string,
    dto: AdjustLoyaltyPointsDto,
    actorUserId: string | null,
  ): Promise<AdjustLoyaltyPointsResult> {
    const organizationId = await this.getOrganizationId();

    return this.dataSource.transaction(async (manager) => {
      const accountRepo = manager.getRepository(LoyaltyAccount);
      const transactionRepo = manager.getRepository(LoyaltyTransaction);

      const account = await lockLoyaltyAccount(manager, organizationId, memberId);
      if (!account) {
        throw new NotFoundException('Loyalty account not found');
      }

      const existing = await transactionRepo.findOne({
        where: {
          account_id: account.id,
          reference_type: LOYALTY_REFERENCE_TYPES.ADMIN_ADJUST,
          reference_id: dto.idempotency_key,
        },
      });
      if (existing) {
        return {
          transaction: existing,
          balance: account.balance,
          created: false,
        };
      }

      const cutoff = await loyaltyCutoff(manager);
      await assertLoyaltyBalance(transactionRepo, account);
      if (dto.points < 0) {
        const credits = await transactionRepo.createQueryBuilder('txn')
          .where('txn.account_id = :accountId', { accountId: account.id })
          .andWhere('txn.remaining_points > 0')
          .andWhere('(txn.expires_at IS NULL OR txn.expires_at >= :cutoff)', { cutoff })
          .orderBy('txn.created_at', 'ASC')
          .addOrderBy('txn.id', 'ASC')
          .setLock('pessimistic_write')
          .getMany();
        if (credits.reduce((sum, credit) => sum + credit.remaining_points, 0) < -dto.points) {
          throw new ConflictException('Adjustment exceeds eligible loyalty points');
        }

        let toConsume = -dto.points;
        for (const credit of credits) {
          if (toConsume === 0) break;
          const consumed = Math.min(toConsume, credit.remaining_points);
          await transactionRepo.decrement(
            { id: credit.id, account_id: account.id }, 'remaining_points', consumed,
          );
          toConsume -= consumed;
        }
      }

      const transaction = transactionRepo.create({
        account_id: account.id,
        transaction_type: LOYALTY_TRANSACTION_TYPES.ADJUST,
        points: Math.abs(dto.points),
        balance_delta: dto.points,
        remaining_points: dto.points > 0 ? dto.points : 0,
        reference_type: LOYALTY_REFERENCE_TYPES.ADMIN_ADJUST,
        reference_id: dto.idempotency_key,
        description: dto.reason,
        // Adjustments never expire — matches the entity convention ("Null for
        // expire/redeem/adjust").
        expires_at: null,
        created_by: actorUserId,
      });
      const saved = await transactionRepo.save(transaction);

      // SQL-level arithmetic, never a read-modify-write; org-scoped so a row
      // cannot be moved across tenants between the lock and the update.
      if (dto.points > 0) {
        await accountRepo.increment(
          { id: account.id, organization_id: organizationId },
          'balance',
          dto.points,
        );
      } else {
        await accountRepo.decrement(
          { id: account.id, organization_id: organizationId },
          'balance',
          Math.abs(dto.points),
        );
      }

      const balanceAfter = account.balance + dto.points;

      await this.outboxService.saveEventEnvelope(
        LOYALTY_EVENT_TYPES.LOYALTY_POINTS_ADJUSTED,
        LOYALTY_EVENT_VERSION,
        organizationId,
        {
          accountId: account.id,
          memberId,
          transactionId: saved.id,
          points: dto.points,
          balanceAfter,
          reason: dto.reason,
          adjustedBy: actorUserId,
        },
        saved.id,
        undefined,
        manager,
      );

      // The signed delta is private ledger metadata, including on first write.
      delete saved.balance_delta;
      return { transaction: saved, balance: balanceAfter, created: true };
    });
  }
}
