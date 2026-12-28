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
  const trimLiteral =
    "E' \\t\\n\\r\\f\\013\\u00A0\\u1680\\u2000\\u2001\\u2002\\u2003\\u2004\\u2005\\u2006\\u2007\\u2008\\u2009\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF'";
  const destructiveSql =
    /\b(?:DELETE\s+FROM|TRUNCATE(?:\s+TABLE)?|UPDATE\s+(?:"|\w+)\s+SET|DROP\s+TABLE|ALTER\s+TABLE)\b/i;

  it('installs database-authoritative normalization, a write trigger and a validated global unique expression index', async () => {
    const migration = new AddIdentityEmailUniqueness1798000000010();
    const runner = new RecordingQueryRunner();

    await migration.up(runner as never);

    expect(runner.statements).toHaveLength(6);

    expect(runner.statements[0]).toContain('pg_catalog.pg_collation');
    expect(runner.statements[0]).toContain("collname = 'und-x-icu'");
    expect(runner.statements[0]).toContain('collprovider = \'i\'');
    expect(runner.statements[0]).toContain('collisdeterministic');
    expect(runner.statements[0]).toContain('RAISE EXCEPTION');

    expect(runner.statements[1]).toContain(
      'CREATE FUNCTION public.identity_email_normalize(value text) RETURNS text',
    );
    expect(runner.statements[1]).toContain('LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE');
    expect(runner.statements[1]).toContain(`pg_catalog.btrim(value, ${trimLiteral})`);
    expect(runner.statements[1]).toContain('COLLATE pg_catalog."und-x-icu"');

    expect(runner.statements[2]).toContain('public.identity_email_normalize("email")');
    expect(runner.statements[2]).toContain('HAVING count(*) > 1');
    expect(runner.statements[2]).toContain('public.identity_email_normalize("email") = \'\'');
    expect(runner.statements[2]).toContain('char_length(public.identity_email_normalize("email")) > 255');
    expect(runner.statements[2]).toContain('RAISE EXCEPTION');
    expect(runner.statements[2]).toContain("ERRCODE = '23514'");
    expect(runner.statements[2]).toContain("ERRCODE = '23505'");

    expect(runner.statements[3]).toContain(
      'CREATE FUNCTION public.enforce_identity_email_normalization() RETURNS trigger',
    );
    expect(runner.statements[3]).toContain(
      'NEW.email := public.identity_email_normalize(NEW.email)',
    );

    expect(runner.statements[4]).toBe(
      'CREATE TRIGGER identity_email_normalization_on_write BEFORE INSERT OR UPDATE OF email ON public."IDENTITY_USERS" FOR EACH ROW EXECUTE FUNCTION public.enforce_identity_email_normalization()',
    );

    expect(runner.statements[5]).toBe(
      'CREATE UNIQUE INDEX "UQ_identity_users_email_normalized" ON public."IDENTITY_USERS" (public.identity_email_normalize("email"))',
    );

    expect(runner.text()).not.toMatch(/NOT VALID/i);
    expect(runner.text()).not.toMatch(/CONCURRENTLY/i);
    expect(runner.text()).not.toMatch(destructiveSql);
  });

  it('reverses exactly the created objects in dependency order', async () => {
    const migration = new AddIdentityEmailUniqueness1798000000010();
    const runner = new RecordingQueryRunner();

    await migration.down(runner as never);

    expect(runner.statements).toEqual([
      'DROP TRIGGER identity_email_normalization_on_write ON public."IDENTITY_USERS"',
      'DROP FUNCTION public.enforce_identity_email_normalization()',
      'DROP INDEX public."UQ_identity_users_email_normalized"',
      'DROP FUNCTION public.identity_email_normalize(text)',
    ]);
    expect(runner.text()).not.toMatch(destructiveSql);
  });

  it('keeps a stable, timestamp-suffixed migration identity', () => {
    const migration = new AddIdentityEmailUniqueness1798000000010();

    expect(migration.name).toBe(migrationName);
    expect(migration.name).toMatch(/\d{13}$/);
  });
});
