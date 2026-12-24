import { AddIdentityEmailUniqueness1798000000010 } from '../1798000000010-AddIdentityEmailUniqueness';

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

describe('AddIdentityEmailUniqueness1798000000010', () => {
  const migrationName = 'AddIdentityEmailUniqueness1798000000010';

  it('adds one validated global unique expression index over normalized email', async () => {
    const migration = new AddIdentityEmailUniqueness1798000000010();
    const runner = new RecordingQueryRunner();

    await migration.up(runner as never);

    expect(runner.statements).toHaveLength(1);
    expect(runner.text()).toBe(
      `CREATE UNIQUE INDEX "UQ_identity_users_email_normalized" ON public."IDENTITY_USERS" (lower(btrim("email", E' \\t\\n\\r\\f\\013')))`,
    );
    expect(runner.text()).not.toMatch(/NOT VALID/i);
    expect(runner.text()).not.toMatch(/CONCURRENTLY/i);
    expect(runner.text()).not.toMatch(
      /\b(?:DELETE\s+FROM|TRUNCATE(?:\s+TABLE)?|UPDATE\s+(?:"|\w+)\s+SET|DROP\s+TABLE|ALTER\s+TABLE)\b/i,
    );
  });

  it('reverses only the added expression index', async () => {
    const migration = new AddIdentityEmailUniqueness1798000000010();
    const runner = new RecordingQueryRunner();

    await migration.down(runner as never);

    expect(runner.statements).toEqual([
      'DROP INDEX public."UQ_identity_users_email_normalized"',
    ]);
  });

  it('keeps a stable, timestamp-suffixed migration identity', () => {
    const migration = new AddIdentityEmailUniqueness1798000000010();

    expect(migration.name).toBe(migrationName);
    expect(migration.name).toMatch(/\d{13}$/);
  });
});
