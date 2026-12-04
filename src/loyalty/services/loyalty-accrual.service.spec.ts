import { randomUUID } from 'node:crypto';
import { DataSource, Repository } from 'typeorm';
import { LoyaltyAccrualService } from './loyalty-accrual.service';
import { LoyaltyAccount } from '../entities/loyalty-account.entity';
import { LoyaltyRule } from '../entities/loyalty-rule.entity';
import { LoyaltyTransaction } from '../entities/loyalty-transaction.entity';
import { Organization } from '../../tenancy/entities/organization.entity';
import { OutboxService } from '../../shared/outbox/outbox.service';

describe('LoyaltyAccrualService ingress', () => {
  const event = {
    organizationId: randomUUID(), memberId: randomUUID(), eventId: randomUUID(),
    envelopeId: randomUUID(), eventType: 'CHECK_IN', eventTime: '2026-12-05T00:00:00.000Z',
  };
  const transaction = jest.fn();
  const findOne = jest.fn().mockResolvedValue(null);
  const service = new LoyaltyAccrualService(
    {} as Repository<LoyaltyAccount>, {} as Repository<LoyaltyTransaction>,
    { findOne } as unknown as Repository<LoyaltyRule>, {} as Repository<Organization>,
    { transaction } as unknown as DataSource, {} as OutboxService,
  );

  it.each([
    { envelopeId: '' }, { organizationId: 'invalid' }, { memberId: 'invalid' },
    { eventId: 'invalid' }, { eventType: 'unknown' }, { eventTime: 'invalid' },
  ])('rejects invalid attendance input %j before opening a transaction', async replacement => {
    await expect(service.handleCheckIn({ ...event, ...replacement })).rejects.toThrow('Invalid loyalty attendance envelope');
    expect(transaction).not.toHaveBeenCalled();
  });

  it('propagates transaction failure to its delivery owner', async () => {
    transaction.mockRejectedValueOnce(new Error('database unavailable'));
    await expect(service.handleCheckIn(event)).rejects.toThrow('database unavailable');
  });

  it('leaves the dormant workout path with no active rule and no side effect', async () => {
    const result = await service.handleWorkoutLogged({
      organizationId: event.organizationId, memberId: event.memberId, sessionId: randomUUID(),
    });
    expect(result).toMatchObject({ awarded: false, reason: expect.stringContaining('workout_logged') });
    expect(transaction).not.toHaveBeenCalled();
  });
});
