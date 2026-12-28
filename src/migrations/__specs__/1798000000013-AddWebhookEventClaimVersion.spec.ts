import { AddWebhookEventClaimVersion1798000000013 } from '../1798000000013-AddWebhookEventClaimVersion';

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

describe('AddWebhookEventClaimVersion1798000000013', () => {
  const migrationName = 'AddWebhookEventClaimVersion1798000000013';

  it('adds the dedicated bigint claim_version column with a constant zero default and no DML', async () => {
    const migration = new AddWebhookEventClaimVersion1798000000013();
    const runner = new RecordingQueryRunner();

    await migration.up(runner as never);

    expect(runner.statements).toEqual([
      'ALTER TABLE "FINANCE_WEBHOOK_EVENTS" ADD COLUMN "claim_version" bigint NOT NULL DEFAULT 0',
    ]);
    expect(runner.text()).not.toMatch(/\b(?:INSERT\s+INTO|UPDATE\s+(?:"|\w+)\s+SET|DELETE\s+FROM|TRUNCATE(?:\s+TABLE)?)\b/i);
    expect(runner.text()).not.toMatch(/\b(?:CONCURRENTLY|UNIQUE|REFERENCES|FOREIGN\s+KEY|NOT\s+VALID)\b/i);
  });

  it('reverses only the added column without touching rows or other objects', async () => {
    const migration = new AddWebhookEventClaimVersion1798000000013();
    const runner = new RecordingQueryRunner();

    await migration.down(runner as never);

    expect(runner.statements).toEqual([
      'ALTER TABLE "FINANCE_WEBHOOK_EVENTS" DROP COLUMN "claim_version"',
    ]);
    expect(runner.text()).not.toMatch(
      /\b(?:DELETE\s+FROM|TRUNCATE(?:\s+TABLE)?|UPDATE\s+(?:"|\w+)\s+SET|DROP\s+TABLE|DROP\s+INDEX|DROP\s+CONSTRAINT)\b/i,
    );
  });

  it('keeps a stable, timestamp-suffixed migration identity', () => {
    const migration = new AddWebhookEventClaimVersion1798000000013();

    expect(migration.name).toBe(migrationName);
    expect(migration.name).toMatch(/\d{13}$/);
  });
});
