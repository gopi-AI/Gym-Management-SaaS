import { AddOutboxOrganizationAndClaimIndex1798000000011 } from '../1798000000011-AddOutboxOrganizationAndClaimIndex';

class RecordingQueryRunner {
  readonly statements: string[] = [];

  async query(sql: string): Promise<Array<Record<string, unknown>>> {
    this.statements.push(sql.replace(/\s+/g, ' ').trim());
    return [];
  }

  text(): string {
    return this.statements.join('\n');
  }
}

describe('AddOutboxOrganizationAndClaimIndex1798000000011', () => {
  const migrationName = 'AddOutboxOrganizationAndClaimIndex1798000000011';

  it('adds nullable organization attribution and the partial claim index without DML', async () => {
    const migration = new AddOutboxOrganizationAndClaimIndex1798000000011();
    const runner = new RecordingQueryRunner();

    await migration.up(runner as never);

    expect(runner.statements).toEqual([
      'ALTER TABLE "shared"."outbox" ADD COLUMN "organization_id" uuid;',
      'CREATE INDEX "IDX_shared_outbox_claim" ON "shared"."outbox" ("createdAt", "id") WHERE "processed" = false AND "deadLettered" = false;',
    ]);
    expect(runner.text()).not.toMatch(/\b(?:NOT\s+NULL|DEFAULT|REFERENCES|FOREIGN\s+KEY)\b/i);
    expect(runner.text()).not.toMatch(/\b(?:CONCURRENTLY|UNIQUE|NOT\s+VALID)\b/i);
    expect(runner.text()).not.toMatch(
      /\b(?:INSERT\s+INTO|UPDATE\s+(?:"|\w+)\s+SET|DELETE\s+FROM|TRUNCATE(?:\s+TABLE)?)\b/i,
    );
  });

  it('reverses only the added index and column in dependency order', async () => {
    const migration = new AddOutboxOrganizationAndClaimIndex1798000000011();
    const runner = new RecordingQueryRunner();

    await migration.down(runner as never);

    expect(runner.statements).toEqual([
      'DROP INDEX "shared"."IDX_shared_outbox_claim";',
      'ALTER TABLE "shared"."outbox" DROP COLUMN "organization_id";',
    ]);
    expect(runner.text()).not.toMatch(
      /\b(?:DELETE\s+FROM|TRUNCATE(?:\s+TABLE)?|UPDATE\s+(?:"|\w+)\s+SET|DROP\s+TABLE)\b/i,
    );
  });

  it('keeps a stable, timestamp-suffixed migration identity', () => {
    const migration = new AddOutboxOrganizationAndClaimIndex1798000000011();

    expect(migration.name).toBe(migrationName);
    expect(migration.name).toMatch(/\d{13}$/);
  });
});
