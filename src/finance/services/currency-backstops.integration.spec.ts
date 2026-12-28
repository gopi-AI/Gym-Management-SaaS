import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { AppDataSource } from '../../data-source';
import { IdentityRole } from '../../identity/entities/identity-roles.entity';
import { IdentityUser } from '../../identity/entities/identity-users.entity';
import { IdentityUserOrganization } from '../../identity/entities/identity-user-organizations.entity';
import { Member } from '../../members/entities/member.entity';
import { Branch } from '../../tenancy/entities/branch.entity';
import { Organization } from '../../tenancy/entities/organization.entity';

/**
 * WP-04C2-P5 (P5-D2 + P5-D3) — the database backstops, on real PostgreSQL.
 *
 * Gated on an owned scratch database (`gym_test_p5_backstops`). Every case below
 * exercises the layer that is actually supposed to refuse the write, and the
 * concurrency cases use TWO independent connections with real blocker evidence —
 * a timeout or a deadlock is recorded as a failure, never as enforcement.
 *
 * Two things are deliberately NOT claimed here and are asserted as boundaries
 * instead: nothing stops a PRIVILEGED role that can disable a trigger (P0-03B3),
 * and a write-time trigger cannot re-validate a read an arbitrary client already
 * performed inside its own transaction.
 */
const database = process.env.DB_DATABASE ?? '';
const integration = process.env.RUN_DB_INTEGRATION === '1' &&
  /^gym_test_p5_backstops$/.test(database) ? describe : describe.skip;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

integration('WP-04C2-P5 currency backstops on PostgreSQL', () => {
  let ds: DataSource;
  let second: DataSource;
  let actor: string;
  let owner: string;

  beforeAll(async () => {
    if (process.env.DB_HOST !== '127.0.0.1') throw new Error('WP-04C2-P5 backstop fixtures require loopback PostgreSQL');
    ds = await new DataSource(AppDataSource.options).initialize();
    second = await new DataSource(AppDataSource.options).initialize();
    actor = (await ds.getRepository(IdentityUser).save({
      email: randomUUID() + '@example.test', password_hash: 'fixture',
      first_name: 'Backstop', last_name: 'Fixture',
    })).id;
    owner = (await ds.getRepository(IdentityRole).findOneByOrFail({ name: 'owner' })).id;
  }, 24000);

  afterAll(async () => {
    if (second?.isInitialized) await second.destroy();
    if (ds?.isInitialized) await ds.destroy();
  });

  type Scope = { org: string; branch: string; member: string };

  async function fixture(currency = 'USD'): Promise<Scope> {
    const org = (await ds.getRepository(Organization).save({
      name: 'Backstop fixture', timezone: 'UTC', currency, locale: 'en-US',
    })).id;
    const branch = (await ds.getRepository(Branch).save({
      organization_id: org, name: 'Backstop branch', address: 'Fixture street', phone: '5550100',
    })).id;
    await ds.getRepository(IdentityUserOrganization).insert({
      user_id: actor, organization_id: org, role_id: owner, is_active: true,
    });
    const member = (await ds.getRepository(Member).save({
      organization_id: org, branch_id: branch, global_uuid: randomUUID(),
      local_id: Math.floor(Math.random() * 1e9), first_name: 'Backstop', last_name: 'Fixture',
      is_active: true,
    })).id;
    return { org, branch, member };
  }

  async function invoice(scope: Scope, currency: string | null): Promise<string> {
    const rows: Array<{ id: string }> = await ds.query(
      `INSERT INTO "FINANCE_INVOICES"
         (organization_id, branch_id, member_id, invoice_number, invoice_date, due_date,
          subtotal, tax_amount, total_amount, currency, status)
       VALUES ($1, $2, $3, $4, now(), now(), '1.00', '0.00', '1.00', $5, 'sent')
       RETURNING id`,
      [scope.org, scope.branch, scope.member, 'INV-' + randomUUID().slice(0, 12), currency],
    );
    return rows[0].id;
  }

  const changeCurrency = (org: string, code: string) =>
    ds.query('UPDATE "TENANCY_ORGANIZATIONS" SET currency = $2 WHERE id = $1', [org, code]);

  const storedCurrency = async (org: string) => {
    const rows: Array<{ currency: string }> = await ds.query(
      'SELECT currency FROM "TENANCY_ORGANIZATIONS" WHERE id = $1', [org],
    );
    return rows[0].currency;
  };

  /** Capture the SQLSTATE of a refused statement, so the LAYER can be asserted. */
  async function refusal(statement: Promise<unknown>): Promise<{ code: string; message: string }> {
    try {
      await statement;
    } catch (error) {
      const failure = error as { code?: string; message: string };
      return { code: failure.code ?? '', message: failure.message };
    }
    throw new Error('expected the statement to be refused, but it succeeded');
  }

  describe('B1/B2 — currency lexical conformance (NOT VALID CHECKs)', () => {
    it('refuses a non-conformant organization currency on INSERT and UPDATE', async () => {
      const scope = await fixture('USD');

      const inserted = await refusal(ds.query(
        `INSERT INTO "TENANCY_ORGANIZATIONS" (name, timezone, locale, currency)
         VALUES ('Bad currency', 'UTC', 'en-US', 'usd')`,
      ));
      expect(inserted.code).toBe('23514');
      expect(inserted.message).toContain('CHK_tenancy_organizations_currency_format');

      const updated = await refusal(changeCurrency(scope.org, 'us'));
      expect(updated.code).toBe('23514');
      expect(await storedCurrency(scope.org)).toBe('USD');
    });

    it('still accepts every conformant code, including non-provider and legacy codes', async () => {
      for (const code of ['JPY', 'INR', 'AED', 'CHF', 'XYZ']) {
        const scope = await fixture(code);
        expect(await storedCurrency(scope.org)).toBe(code);
      }
    });

    it('refuses a non-conformant invoice currency on a new write, but accepts NULL', async () => {
      const scope = await fixture('USD');

      const refused = await refusal(ds.query(
        `INSERT INTO "FINANCE_INVOICES"
           (organization_id, branch_id, member_id, invoice_number, invoice_date, due_date,
            subtotal, tax_amount, total_amount, currency, status)
         VALUES ($1, $2, $3, 'INV-BAD', now(), now(), '1.00', '0.00', '1.00', 'usd', 'sent')`,
        [scope.org, scope.branch, scope.member],
      ));
      expect(refused.code).toBe('23514');
      expect(refused.message).toContain('CHK_finance_invoices_currency_format');

      // Unknown is a legitimate historical state, not a violation (CUR-10).
      const unknownId = await invoice(scope, null);
      const rows = await ds.query('SELECT currency FROM "FINANCE_INVOICES" WHERE id = $1', [unknownId]);
      expect(rows[0].currency).toBeNull();
    });
  });

  describe('B3 — invoice currency immutability', () => {
    it('refuses changing an established currency to another established currency', async () => {
      const scope = await fixture('USD');
      const id = await invoice(scope, 'USD');

      const refused = await refusal(
        ds.query('UPDATE "FINANCE_INVOICES" SET currency = $2 WHERE id = $1', [id, 'EUR']),
      );

      expect(refused.code).toBe('23000');
      expect(refused.message).toContain('immutable once established');
      const rows = await ds.query('SELECT currency FROM "FINANCE_INVOICES" WHERE id = $1', [id]);
      expect(rows[0].currency).toBe('USD');
    });

    it('refuses replacing an established currency with NULL', async () => {
      const scope = await fixture('USD');
      const id = await invoice(scope, 'USD');

      const refused = await refusal(
        ds.query('UPDATE "FINANCE_INVOICES" SET currency = NULL WHERE id = $1', [id]),
      );
      expect(refused.code).toBe('23000');
      const rows = await ds.query('SELECT currency FROM "FINANCE_INVOICES" WHERE id = $1', [id]);
      expect(rows[0].currency).toBe('USD');
    });

    it('keeps a NULL -> code transition available for authorized provenance work', async () => {
      const scope = await fixture('USD');
      const id = await invoice(scope, null);

      await ds.query('UPDATE "FINANCE_INVOICES" SET currency = $2 WHERE id = $1', [id, 'INR']);

      const rows = await ds.query('SELECT currency FROM "FINANCE_INVOICES" WHERE id = $1', [id]);
      expect(rows[0].currency).toBe('INR');
      // …and from then on it is immutable again.
      expect((await refusal(
        ds.query('UPDATE "FINANCE_INVOICES" SET currency = $2 WHERE id = $1', [id, 'EUR']),
      )).code).toBe('23000');
    });

    it('leaves every non-currency update working, historical rows included', async () => {
      const scope = await fixture('USD');
      const established = await invoice(scope, 'USD');
      const historical = await invoice(scope, null);

      await ds.query(
        `UPDATE "FINANCE_INVOICES" SET status = 'partially_paid', total_amount = '2.00' WHERE id = $1`,
        [established],
      );
      await ds.query(
        `UPDATE "FINANCE_INVOICES" SET status = 'partially_paid' WHERE id = $1`,
        [historical],
      );

      const rows: Array<{ currency: string | null; status: string }> = await ds.query(
        'SELECT currency, status FROM "FINANCE_INVOICES" WHERE id = ANY($1::uuid[])',
        [[established, historical]],
      );
      expect(rows.map((row) => [row.currency, row.status]).sort()).toEqual([
        [null, 'partially_paid'],
        ['USD', 'partially_paid'],
      ]);
    });

    it('refuses the same change inside a transaction and rolls the whole statement back', async () => {
      const scope = await fixture('USD');
      const id = await invoice(scope, 'USD');
      const before = await ds.query('SELECT count(*)::int AS n FROM "FINANCE_INVOICES" WHERE organization_id = $1', [scope.org]);

      const runner = ds.createQueryRunner();
      await runner.connect();
      await runner.startTransaction();
      await runner.query('UPDATE "FINANCE_INVOICES" SET currency = $2 WHERE id = $1', [id, 'EUR'])
        .then(() => { throw new Error('expected refusal'); }, () => undefined);
      await runner.rollbackTransaction();
      await runner.release();

      const after = await ds.query('SELECT count(*)::int AS n FROM "FINANCE_INVOICES" WHERE organization_id = $1', [scope.org]);
      expect(after[0].n).toBe(before[0].n);
      const rows = await ds.query('SELECT currency FROM "FINANCE_INVOICES" WHERE id = $1', [id]);
      expect(rows[0].currency).toBe('USD');
    });
  });

  describe('B8 — organization currency freeze', () => {
    const ptPackage = (scope: Scope) => ds.query(
      `INSERT INTO "PT_PACKAGES" (organization_id, name, session_count, price, currency)
       VALUES ($1, 'P5 PT pack', 1, '10.00', 'USD')`, [scope.org],
    );

    async function inventoryItem(scope: Scope): Promise<string> {
      const rows: Array<{ id: string }> = await ds.query(
        `INSERT INTO "INVENTORY_ITEMS" (organization_id, branch_id, name, sku)
         VALUES ($1, $2, 'P5 item', $3) RETURNING id`,
        [scope.org, scope.branch, 'SKU-' + randomUUID().slice(0, 8)],
      );
      return rows[0].id;
    }

    async function supplier(scope: Scope): Promise<string> {
      const rows: Array<{ id: string }> = await ds.query(
        `INSERT INTO "INVENTORY_SUPPLIERS" (organization_id, name)
         VALUES ($1, 'P5 supplier') RETURNING id`, [scope.org],
      );
      return rows[0].id;
    }

    const lot = (scope: Scope, itemId: string) => ds.query(
      `INSERT INTO "INVENTORY_LOTS" (organization_id, inventory_item_id, quantity, unit_cost)
       VALUES ($1, $2, '1.00', '5.00')`, [scope.org, itemId],
    );

    const purchaseOrder = (scope: Scope, supplierId: string) => ds.query(
      `INSERT INTO "INVENTORY_PURCHASE_ORDERS" (organization_id, branch_id, supplier_id)
       VALUES ($1, $2, $3)`, [scope.org, scope.branch, supplierId],
    );

    const movement = (scope: Scope, itemId: string, unitCost: string | null) => ds.query(
      `INSERT INTO "INVENTORY_TRANSACTIONS"
         (organization_id, branch_id, inventory_item_id, transaction_type, quantity, unit_cost)
       VALUES ($1, $2, $3, 'adjustment', '1.00', $4)`,
      [scope.org, scope.branch, itemId, unitCost],
    );

    it('allows a change before any applicable history exists', async () => {
      const scope = await fixture('USD');

      await changeCurrency(scope.org, 'EUR');

      expect(await storedCurrency(scope.org)).toBe('EUR');
    });

    it('allows a same-currency submission even after history exists', async () => {
      const scope = await fixture('USD');
      await invoice(scope, 'USD');

      await changeCurrency(scope.org, 'USD');

      expect(await storedCurrency(scope.org)).toBe('USD');
    });

    it('refuses a change after an invoice, including a VOID or NULL-currency one', async () => {
      const voidScope = await fixture('USD');
      await invoice(voidScope, 'USD');
      await ds.query(`UPDATE "FINANCE_INVOICES" SET status = 'void' WHERE organization_id = $1`, [voidScope.org]);
      expect((await refusal(changeCurrency(voidScope.org, 'EUR'))).message)
        .toMatch(/cannot change after financial history/i);

      // D-4: unknown-currency history counts just as much.
      const unknownScope = await fixture('USD');
      await invoice(unknownScope, null);
      expect((await refusal(changeCurrency(unknownScope.org, 'EUR'))).message)
        .toMatch(/cannot change after financial history/i);
    });

    it('refuses a change after a PT package (D-1)', async () => {
      const scope = await fixture('USD');
      await ptPackage(scope);

      expect((await refusal(changeCurrency(scope.org, 'EUR'))).message)
        .toMatch(/cannot change after financial history/i);
      expect(await storedCurrency(scope.org)).toBe('USD');
    });

    it('refuses a change after a purchase order or a lot (D-2)', async () => {
      const withOrder = await fixture('USD');
      await purchaseOrder(withOrder, await supplier(withOrder));
      expect((await refusal(changeCurrency(withOrder.org, 'EUR'))).code).toBe('23000');

      const withLot = await fixture('USD');
      await lot(withLot, await inventoryItem(withLot));
      expect((await refusal(changeCurrency(withLot.org, 'EUR'))).code).toBe('23000');
    });

    it('participates for a costed inventory movement but not a quantity-only one (D-2)', async () => {
      const costed = await fixture('USD');
      await movement(costed, await inventoryItem(costed), '3.00');
      expect((await refusal(changeCurrency(costed.org, 'EUR'))).code).toBe('23000');

      const quantityOnly = await fixture('USD');
      await movement(quantityOnly, await inventoryItem(quantityOnly), null);
      // A movement with no cost of goods is NOT applicable history, so the change
      // is still allowed — the predicate is not "any inventory row".
      await changeCurrency(quantityOnly.org, 'EUR');
      expect(await storedCurrency(quantityOnly.org)).toBe('EUR');
    });

    it('does not freeze another tenant (cross-tenant independence)', async () => {
      const frozen = await fixture('USD');
      const free = await fixture('USD');
      await invoice(frozen, 'USD');

      expect((await refusal(changeCurrency(frozen.org, 'EUR'))).code).toBe('23000');
      await changeCurrency(free.org, 'EUR');

      expect(await storedCurrency(frozen.org)).toBe('USD');
      expect(await storedCurrency(free.org)).toBe('EUR');
    });

    it('writes nothing when the change is refused', async () => {
      const scope = await fixture('USD');
      await invoice(scope, 'USD');
      const counts = async () => (await ds.query(
        `SELECT (SELECT count(*) FROM "FINANCE_INVOICES" WHERE organization_id = $1)::int AS invoices,
                (SELECT count(*) FROM "FINANCE_PAYMENTS" WHERE organization_id = $1)::int AS payments,
                (SELECT count(*) FROM "shared"."outbox")::int AS outbox`,
        [scope.org],
      ))[0];
      const before = await counts();

      await refusal(changeCurrency(scope.org, 'EUR'));

      expect(await counts()).toEqual(before);
      expect(await storedCurrency(scope.org)).toBe('USD');
    });
  });

  describe('concurrency — real connections, real blocker evidence', () => {
    const insertInvoiceOn = (runner: { query: (sql: string, params?: unknown[]) => Promise<unknown> }, scope: Scope) =>
      runner.query(
        `INSERT INTO "FINANCE_INVOICES"
           (organization_id, branch_id, member_id, invoice_number, invoice_date, due_date,
            subtotal, tax_amount, total_amount, currency, status)
         VALUES ($1, $2, $3, $4, now(), now(), '1.00', '0.00', '1.00', 'USD', 'sent')`,
        [scope.org, scope.branch, scope.member, 'INV-' + randomUUID().slice(0, 12)],
      );

    it('blocks the settings change behind an in-flight writer, then refuses it', async () => {
      const scope = await fixture('USD');
      const writer = second.createQueryRunner();
      await writer.connect();
      await writer.startTransaction();
      // The lock the application has taken since P3, taken here by a PLAIN SQL
      // client: the database must coordinate the two identically.
      await writer.query(
        'SELECT "currency" FROM "TENANCY_ORGANIZATIONS" WHERE "id" = $1 FOR SHARE', [scope.org],
      );
      await insertInvoiceOn(writer, scope);

      let settled = false;
      const change = changeCurrency(scope.org, 'EUR')
        .then(() => ({ ok: true as const }), (error: Error) => ({ ok: false as const, error }));
      void change.then(() => { settled = true; });
      await sleep(400);
      expect(settled).toBe(false); // genuinely blocked, not silently allowed

      await writer.commitTransaction();
      await writer.release();

      const outcome = await change;
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) expect(outcome.error.message).toMatch(/cannot change after financial history/i);
      expect(await storedCurrency(scope.org)).toBe('USD');
    });

    it('lets the change commit first and then admits the writer under the new code', async () => {
      const scope = await fixture('USD');
      const settings = second.createQueryRunner();
      await settings.connect();
      await settings.startTransaction();
      await settings.query(
        'UPDATE "TENANCY_ORGANIZATIONS" SET currency = $2 WHERE id = $1', [scope.org, 'EUR'],
      );

      // A direct INSERT now has to wait for the row lock the UPDATE holds: the
      // BEFORE INSERT trigger takes the shared lock the application would.
      const writer = ds.createQueryRunner();
      await writer.connect();
      let inserted = false;
      const insert = insertInvoiceOn(writer, scope).then(() => { inserted = true; });
      await sleep(400);
      expect(inserted).toBe(false);

      await settings.commitTransaction();
      await settings.release();
      await insert;
      await writer.release();

      expect(inserted).toBe(true);
      expect(await storedCurrency(scope.org)).toBe('EUR');
      // And now the organization is frozen for real.
      expect((await refusal(changeCurrency(scope.org, 'GBP'))).code).toBe('23000');
    });

    it('creates no freeze when the first writer rolls back', async () => {
      const scope = await fixture('USD');
      const writer = second.createQueryRunner();
      await writer.connect();
      await writer.startTransaction();
      await writer.query(
        'SELECT "currency" FROM "TENANCY_ORGANIZATIONS" WHERE "id" = $1 FOR SHARE', [scope.org],
      );
      await insertInvoiceOn(writer, scope);
      await writer.rollbackTransaction();
      await writer.release();

      await changeCurrency(scope.org, 'EUR');
      expect(await storedCurrency(scope.org)).toBe('EUR');
    });

    it('keeps the invoice-counter lock compatible with the freeze (no deadlock)', async () => {
      const scope = await fixture('USD');
      await ds.query(
        `INSERT INTO "FINANCE_INVOICE_NUMBER_COUNTERS" (organization_id, last_invoice_number)
         VALUES ($1, 0) ON CONFLICT DO NOTHING`, [scope.org],
      );

      const numbering = second.createQueryRunner();
      await numbering.connect();
      await numbering.startTransaction();
      // The numbering lock the renewal / desk-invoice path takes …
      await numbering.query(
        `SELECT "last_invoice_number" FROM "FINANCE_INVOICE_NUMBER_COUNTERS"
          WHERE "organization_id" = $1 FOR UPDATE`, [scope.org],
      );
      // … and then the invoice insert, which takes the shared organization lock.
      await insertInvoiceOn(numbering, scope);

      const change = changeCurrency(scope.org, 'EUR')
        .then(() => ({ ok: true as const }), (error: { code?: string; message: string }) =>
          ({ ok: false as const, error }));
      await sleep(350);
      await numbering.commitTransaction();
      await numbering.release();

      const outcome = await change;
      // A deadlock (40P01) or a timeout would be an unsafe topology; the only
      // acceptable outcomes are "blocked then refused".
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) {
        expect(outcome.error.code).not.toBe('40P01');
        expect(outcome.error.message).toMatch(/cannot change after financial history/i);
      }
      expect(await storedCurrency(scope.org)).toBe('USD');
    });
  });
});
