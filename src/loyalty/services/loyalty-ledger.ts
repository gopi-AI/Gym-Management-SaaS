import { EntityManager, Repository } from 'typeorm';
import { Member } from '../../members/entities/member.entity';
import { LoyaltyAccount } from '../entities/loyalty-account.entity';
import { LoyaltyTransaction } from '../entities/loyalty-transaction.entity';

export async function lockLoyaltyAccount(
  manager: EntityManager,
  organizationId: string,
  memberId: string,
): Promise<LoyaltyAccount | null> {
  if (!await manager.getRepository(Member).existsBy({ id: memberId, organization_id: organizationId })) {
    return null;
  }
  return manager.getRepository(LoyaltyAccount).findOne({
    where: { organization_id: organizationId, member_id: memberId },
    lock: { mode: 'pessimistic_write' },
  });
}

// Preserve the database clock's full precision when sending the cutoff back to SQL.
export async function loyaltyCutoff(manager: EntityManager): Promise<string> {
  const [now] = await manager.query('SELECT clock_timestamp()::text AS cutoff');
  return now.cutoff;
}

export async function assertLoyaltyBalance(
  repository: Repository<LoyaltyTransaction>,
  account: LoyaltyAccount,
): Promise<void> {
  const totals = await repository.createQueryBuilder('txn')
    .select('COALESCE(SUM(txn.remaining_points), 0)', 'remaining')
    .addSelect(`COUNT(*) FILTER (WHERE txn.remaining_points > 0 AND (
      txn.transaction_type NOT IN ('earn', 'adjust') OR
      (txn.transaction_type = 'adjust' AND txn.expires_at IS NOT NULL)
    ))`, 'invalid')
    .where('txn.account_id = :accountId', { accountId: account.id })
    .getRawOne<{ remaining: string; invalid: string }>();
  if (!totals || Number(totals.remaining) !== account.balance || Number(totals.invalid) !== 0) {
    throw new Error('Loyalty account requires historical balance reconciliation');
  }
}
