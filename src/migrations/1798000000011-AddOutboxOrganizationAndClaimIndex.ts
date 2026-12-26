import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * WP-05 / F-17–F-18 — additive outbox organization attribution and claim index.
 *
 * Adds a nullable `organization_id uuid` to `shared.outbox` with no default,
 * foreign key or backfill: legacy rows remain NULL, and only new
 * `saveEventEnvelope` writes populate it from the existing authorized
 * organization argument. Also adds a partial btree index for the outbox claim
 * query (processed = false, deadLettered = false, ordered by createdAt, id).
 *
 * No existing column, payload, timestamp or row is changed. The partial index
 * is built non-concurrently inside the guarded migration transaction, so
 * production DDL lock timing remains an owner/operational gate.
 */
export class AddOutboxOrganizationAndClaimIndex1798000000011
  implements MigrationInterface
{
  name = 'AddOutboxOrganizationAndClaimIndex1798000000011';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "shared"."outbox"
      ADD COLUMN "organization_id" uuid;
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_shared_outbox_claim"
      ON "shared"."outbox" ("createdAt", "id")
      WHERE "processed" = false AND "deadLettered" = false;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX "shared"."IDX_shared_outbox_claim";
    `);

    await queryRunner.query(`
      ALTER TABLE "shared"."outbox"
      DROP COLUMN "organization_id";
    `);
  }
}
