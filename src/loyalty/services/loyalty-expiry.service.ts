import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LoyaltyAccount } from '../entities/loyalty-account.entity';
import { LoyaltyTransaction } from '../entities/loyalty-transaction.entity';
import { OutboxService } from '../../shared/outbox/outbox.service';
import { assertLoyaltyBalance, lockLoyaltyAccount, loyaltyCutoff } from './loyalty-ledger';
import {
  LOYALTY_TRANSACTION_TYPES,
  LOYALTY_REFERENCE_TYPES,
  LOYALTY_EVENT_TYPES,
  LOYALTY_EVENT_VERSION,
} from '../loyalty.constants';

interface ExpiryCandidate {
  credit_id: string;
  account_id: string;
  organization_id: string;
  member_id: string;
}

@Injectable()
export class LoyaltyExpiryService {
  private readonly logger = new Logger(LoyaltyExpiryService.name);

  constructor(
    @InjectRepository(LoyaltyTransaction)
    private readonly transactionRepository: Repository<LoyaltyTransaction>,
    private readonly outboxService: OutboxService,
  ) {}

  async sweepExpiredTransactions(batchSize = 200): Promise<number> {
    const candidates = await this.transactionRepository.createQueryBuilder('txn')
      .innerJoin(LoyaltyAccount, 'acct', 'acct.id = txn.account_id')
      .select('txn.id', 'credit_id')
      .addSelect('acct.id', 'account_id')
      .addSelect('acct.organization_id', 'organization_id')
      .addSelect('acct.member_id', 'member_id')
      .where('txn.expires_at < clock_timestamp()')
      .andWhere('txn.remaining_points > 0')
      .orderBy('txn.expires_at', 'ASC')
      .addOrderBy('txn.id', 'ASC')
      .limit(batchSize)
      .getRawMany<ExpiryCandidate>();

    let processed = 0;
    for (const candidate of candidates) {
      try {
        if (await this.expireTransaction(candidate)) processed++;
      } catch (error) {
        this.logger.error(`Failed to expire transaction ${candidate.credit_id}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    return processed;
  }

  private async expireTransaction(candidate: ExpiryCandidate): Promise<boolean> {
    return this.transactionRepository.manager.transaction(async manager => {
      const account = await lockLoyaltyAccount(manager, candidate.organization_id, candidate.member_id);
      if (!account || account.id !== candidate.account_id) return false;

      const cutoff = await loyaltyCutoff(manager);
      const repo = manager.getRepository(LoyaltyTransaction);
      // The scan can be stale. The debit uses the current credit under the account lock.
      const credit = await repo.createQueryBuilder('txn')
        .where('txn.id = :id AND txn.account_id = :accountId', { id: candidate.credit_id, accountId: account.id })
        .andWhere('txn.expires_at < :cutoff AND txn.remaining_points > 0', { cutoff })
        .setLock('pessimistic_write')
        .getOne();
      if (!credit) return false;
      await assertLoyaltyBalance(repo, account);

      const pointsToExpire = credit.remaining_points;
      await repo.update({ id: credit.id, account_id: account.id }, { remaining_points: 0 });
      const expireTxn = await repo.save(repo.create({
        account_id: account.id,
        transaction_type: LOYALTY_TRANSACTION_TYPES.EXPIRE,
        points: pointsToExpire,
        balance_delta: -pointsToExpire,
        remaining_points: 0,
        reference_type: LOYALTY_REFERENCE_TYPES.EXPIRY_SWEEP,
        reference_id: credit.id,
        description: `Points expired from transaction ${credit.id}`,
        expires_at: null,
      }));
      await manager.getRepository(LoyaltyAccount).decrement(
        { id: account.id, organization_id: account.organization_id, member_id: account.member_id },
        'balance', pointsToExpire,
      );

      await this.outboxService.saveEventEnvelope(
        LOYALTY_EVENT_TYPES.LOYALTY_POINTS_EXPIRED, LOYALTY_EVENT_VERSION, account.organization_id,
        {
          accountId: account.id,
          transactionId: credit.id,
          expireTransactionId: expireTxn.id,
          pointsExpired: pointsToExpire,
        },
        expireTxn.id, undefined, manager,
      );
      return true;
    });
  }
}
