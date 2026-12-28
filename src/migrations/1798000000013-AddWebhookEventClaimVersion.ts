import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * DEF-18 — monotonic webhook-event lease fencing token.
 *
 * Adds a dedicated `claim_version bigint NOT NULL DEFAULT 0` to
 * `FINANCE_WEBHOOK_EVENTS`. Each successful claim increments it atomically in
 * the claim statement; versions are never reset or reused. The constant
 * default is a PostgreSQL metadata-only addition, so existing rows read zero
 * without a table rewrite or data backfill. No existing column, row, index or
 * constraint is changed.
 */
export class AddWebhookEventClaimVersion1798000000013
  implements MigrationInterface
{
  name = 'AddWebhookEventClaimVersion1798000000013';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "FINANCE_WEBHOOK_EVENTS"
      ADD COLUMN "claim_version" bigint NOT NULL DEFAULT 0
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "FINANCE_WEBHOOK_EVENTS"
      DROP COLUMN "claim_version"
    `);
  }
}
