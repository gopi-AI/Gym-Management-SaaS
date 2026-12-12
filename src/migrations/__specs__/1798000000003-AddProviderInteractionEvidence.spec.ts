import { QueryRunner } from 'typeorm';
import { AddProviderInteractionEvidence1798000000003 } from '../1798000000003-AddProviderInteractionEvidence';

describe('AddProviderInteractionEvidence migration contract', () => {
  it('installs the nullable, unbackfilled marker before its default and preserves all-row immutability', async () => {
    const query = jest.fn().mockResolvedValue(undefined);
    await new AddProviderInteractionEvidence1798000000003().up({ query } as unknown as QueryRunner);
    const sql: string = query.mock.calls[0][0];
    expect(query).toHaveBeenCalledTimes(1);
    expect(sql.indexOf('ADD COLUMN interaction_evidence_version smallint')).toBeLessThan(sql.indexOf('SET DEFAULT 1'));
    expect(sql).toContain("NEW.status IS DISTINCT FROM 'pending'");
    for (const key of ['operation_kind', 'interaction_evidence_version', 'idempotency_key', 'organization_id']) {
      expect(sql).toContain(`NEW.${key} IS DISTINCT FROM OLD.${key}`);
    }
    expect(sql.match(/DEFERRABLE INITIALLY IMMEDIATE/g)).toHaveLength(4);
    expect(sql).toContain("current_setting('c1b.ownership_generation', true)");
    expect(sql).not.toMatch(/ON DELETE CASCADE|UPDATE "FINANCE_PAYMENTS" SET/i);
  });

  it('removes the new triggers, evidence tables and marker in dependency order', async () => {
    const query = jest.fn().mockResolvedValue(undefined);
    await new AddProviderInteractionEvidence1798000000003().down({ query } as unknown as QueryRunner);
    const sql: string = query.mock.calls[0][0];
    expect(sql.indexOf('DROP TABLE "FINANCE_PAYMENT_PROVIDER_OBSERVATIONS"'))
      .toBeLessThan(sql.indexOf('DROP TABLE "FINANCE_PAYMENT_PROVIDER_OPERATIONS"'));
    expect(sql).toContain('DROP COLUMN interaction_evidence_version');
  });
});
