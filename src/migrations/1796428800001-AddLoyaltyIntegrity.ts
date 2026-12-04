import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLoyaltyIntegrity1796428800001 implements MigrationInterface {
  name = 'AddLoyaltyIntegrity1796428800001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public."LOYALTY_ACCOUNTS"
        ADD CONSTRAINT loyalty_nonnegative_balance CHECK (balance >= 0);
      ALTER TABLE public."LOYALTY_TRANSACTIONS"
        ADD COLUMN balance_delta integer,
        ADD CONSTRAINT loyalty_bounded_remainder CHECK (remaining_points BETWEEN 0 AND points),
        ADD CONSTRAINT loyalty_signed_delta CHECK (balance_delta IS NULL OR (
          points > 0 AND abs(balance_delta::bigint) = points AND
          ((balance_delta > 0 AND transaction_type IN ('earn','adjust')) OR
           (balance_delta < 0 AND transaction_type IN ('expire','adjust','redeem') AND remaining_points = 0))
        ));

      CREATE UNIQUE INDEX loyalty_expiry_once
        ON public."LOYALTY_TRANSACTIONS" (account_id, reference_id)
        WHERE transaction_type = 'expire' AND reference_type = 'expiry_sweep';
      CREATE INDEX loyalty_open_credits
        ON public."LOYALTY_TRANSACTIONS" (account_id, created_at, id)
        WHERE remaining_points > 0;
      CREATE INDEX loyalty_legacy_check_ins
        ON public."LOYALTY_TRANSACTIONS" (account_id, reference_id)
        WHERE transaction_type = 'earn' AND reference_type = 'check_in' AND balance_delta IS NULL;

      -- These tables belong to the AttendanceEventRecorded.v1 loyalty consumer.
      CREATE TABLE public."LOYALTY_ACTIVITY_RECEIPTS" (
        organization_id uuid NOT NULL,
        source_event_id uuid NOT NULL,
        member_id uuid NOT NULL,
        event_kind text NOT NULL CHECK (event_kind IN ('CHECK_IN','CHECK_OUT')),
        occurred_at timestamptz NOT NULL,
        outcome text NOT NULL CHECK (outcome IN
          ('pending','ignored','no_rule','cap','awarded','historical_award','historical_unknown')),
        rule_id uuid,
        transaction_id uuid UNIQUE,
        PRIMARY KEY (organization_id, source_event_id),
        CHECK ((transaction_id IS NOT NULL) = (outcome IN ('awarded','historical_award'))),
        CHECK ((rule_id IS NOT NULL) = (outcome = 'awarded'))
      );
      CREATE INDEX loyalty_award_occurrence_day
        ON public."LOYALTY_ACTIVITY_RECEIPTS" (organization_id, member_id, occurred_at)
        WHERE outcome = 'awarded';
      CREATE TABLE public."LOYALTY_DELIVERY_IDENTITIES" (
        organization_id uuid NOT NULL,
        envelope_id uuid NOT NULL,
        source_event_id uuid NOT NULL,
        PRIMARY KEY (organization_id, envelope_id),
        FOREIGN KEY (organization_id, source_event_id)
          REFERENCES public."LOYALTY_ACTIVITY_RECEIPTS" (organization_id, source_event_id)
      );

      -- Older dispositions may include swallowed errors or exhausted retries. Preserve
      -- their identities; only a reliably linked historic earn proves an award.
      CREATE TEMP TABLE loyalty_legacy_acknowledgements ON COMMIT DROP AS
        SELECT CASE WHEN "payload" IS JSON OBJECT THEN "payload"::jsonb END AS envelope
        FROM shared.outbox
        WHERE "eventType" = 'AttendanceEventRecorded' AND processed;

      CREATE TEMP TABLE loyalty_legacy_sources ON COMMIT DROP AS
        SELECT source.organization_id, source.id AS source_event_id, source.member_id,
               source.event_type, source.event_time, acknowledgements.envelope->>'eventId' AS envelope_id
        FROM loyalty_legacy_acknowledgements acknowledgements
        JOIN public."ATTENDANCE_ATTENDANCE_EVENTS" source
          ON source.id = CASE
            WHEN acknowledgements.envelope#>>'{payload,eventId}' ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
            THEN (acknowledgements.envelope#>>'{payload,eventId}')::uuid
          END
         AND source.organization_id::text = lower(acknowledgements.envelope->>'organizationId')
         AND source.member_id::text = lower(acknowledgements.envelope#>>'{payload,memberId}')
         AND source.event_type = acknowledgements.envelope#>>'{payload,eventType}'
        WHERE acknowledgements.envelope->>'eventVersion' = 'v1'
          AND acknowledgements.envelope->>'eventId' ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';

      DO $$
      BEGIN
        IF (SELECT count(*) FROM loyalty_legacy_acknowledgements) <>
           (SELECT count(*) FROM loyalty_legacy_sources) THEN
          RAISE EXCEPTION 'Unresolved historical loyalty delivery identity';
        END IF;
      END $$;

      INSERT INTO public."LOYALTY_ACTIVITY_RECEIPTS"
        (organization_id, source_event_id, member_id, event_kind, occurred_at, outcome)
        SELECT DISTINCT organization_id, source_event_id, member_id, event_type, event_time,
                        CASE WHEN event_type = 'CHECK_OUT' THEN 'ignored' ELSE 'historical_unknown' END
        FROM loyalty_legacy_sources;

      INSERT INTO public."LOYALTY_DELIVERY_IDENTITIES" (organization_id, envelope_id, source_event_id)
        SELECT DISTINCT organization_id, envelope_id::uuid, source_event_id FROM loyalty_legacy_sources;
    `);
  }

  async down(): Promise<void> {
    throw new Error('Loyalty receipt and balance history must be preserved. Use an approved forward correction.');
  }
}
