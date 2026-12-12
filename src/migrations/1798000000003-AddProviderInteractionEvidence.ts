import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddProviderInteractionEvidence1798000000003 implements MigrationInterface {
  name = 'AddProviderInteractionEvidence1798000000003';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "FINANCE_PAYMENTS"
        ADD COLUMN interaction_evidence_version smallint,
        ADD CONSTRAINT "UQ_finance_payments_org_id" UNIQUE (organization_id, id);
      ALTER TABLE "FINANCE_PAYMENTS" ALTER COLUMN interaction_evidence_version SET DEFAULT 1;

      CREATE TABLE "FINANCE_PAYMENT_PROVIDER_OPERATIONS" (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        organization_id uuid NOT NULL,
        payment_id uuid NOT NULL,
        provider_account_id varchar(255) NOT NULL,
        provider_environment varchar(4) NOT NULL,
        provider_key varchar(255) NOT NULL,
        request_identity jsonb NOT NULL,
        equivalence_sha256 char(64) NOT NULL,
        state varchar(40) NOT NULL DEFAULT 'prepared',
        ownership_generation integer NOT NULL DEFAULT 0 CHECK (ownership_generation >= 0),
        lease_expires_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_c1b_operation_payment" UNIQUE (organization_id, payment_id),
        CONSTRAINT "UQ_c1b_operation_org" UNIQUE (organization_id, id),
        CONSTRAINT "UQ_c1b_provider_operation" UNIQUE (provider_account_id, provider_environment, provider_key),
        CONSTRAINT "CHK_c1b_bound_namespace" CHECK (
          provider_account_id ~ '^acct_.+$' AND provider_environment IN ('test', 'live')
          AND (request_identity ->> 'accountId' = provider_account_id) IS TRUE
          AND (request_identity ->> 'environment' = provider_environment) IS TRUE
          AND jsonb_typeof(request_identity -> 'accountId') = 'string'
          AND jsonb_typeof(request_identity -> 'environment') = 'string'
        ),
        CONSTRAINT "FK_c1b_operation_payment" FOREIGN KEY (organization_id, payment_id)
          REFERENCES "FINANCE_PAYMENTS" (organization_id, id) ON UPDATE NO ACTION ON DELETE NO ACTION
          DEFERRABLE INITIALLY IMMEDIATE
      );
      CREATE INDEX "IDX_c1b_operation_payment_id" ON "FINANCE_PAYMENT_PROVIDER_OPERATIONS" (payment_id);

      CREATE TABLE "FINANCE_PAYMENT_DISPATCH_ATTEMPTS" (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        organization_id uuid NOT NULL,
        provider_operation_id uuid NOT NULL,
        ownership_generation integer NOT NULL CHECK (ownership_generation > 0),
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_c1b_attempt_generation" UNIQUE (organization_id, provider_operation_id, ownership_generation),
        CONSTRAINT "UQ_c1b_attempt_org_operation" UNIQUE (organization_id, provider_operation_id, id),
        CONSTRAINT "FK_c1b_attempt_operation" FOREIGN KEY (organization_id, provider_operation_id)
          REFERENCES "FINANCE_PAYMENT_PROVIDER_OPERATIONS" (organization_id, id)
          ON UPDATE NO ACTION ON DELETE NO ACTION DEFERRABLE INITIALLY IMMEDIATE
      );

      CREATE TABLE "FINANCE_PAYMENT_PROVIDER_OBSERVATIONS" (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        organization_id uuid NOT NULL,
        provider_operation_id uuid NOT NULL,
        attempt_id uuid,
        observation_kind varchar(32) NOT NULL,
        outcome_class varchar(32) NOT NULL,
        transmission_no integer,
        provider_request_id varchar(255),
        content_sha256 char(64) NOT NULL,
        evidence_conflict boolean NOT NULL DEFAULT false,
        evidence jsonb NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "CHK_c1b_transport_identity" CHECK (
          observation_kind <> 'transport' OR (attempt_id IS NOT NULL AND transmission_no IS NOT NULL)
        ),
        CONSTRAINT "FK_c1b_observation_operation" FOREIGN KEY (organization_id, provider_operation_id)
          REFERENCES "FINANCE_PAYMENT_PROVIDER_OPERATIONS" (organization_id, id)
          ON UPDATE NO ACTION ON DELETE NO ACTION DEFERRABLE INITIALLY IMMEDIATE,
        CONSTRAINT "FK_c1b_observation_attempt" FOREIGN KEY (organization_id, provider_operation_id, attempt_id)
          REFERENCES "FINANCE_PAYMENT_DISPATCH_ATTEMPTS" (organization_id, provider_operation_id, id)
          MATCH SIMPLE ON UPDATE NO ACTION ON DELETE NO ACTION DEFERRABLE INITIALLY IMMEDIATE
      );
      CREATE INDEX "IDX_c1b_observation_operation" ON "FINANCE_PAYMENT_PROVIDER_OBSERVATIONS" (organization_id, provider_operation_id);
      CREATE UNIQUE INDEX "UQ_c1b_observation_transport" ON "FINANCE_PAYMENT_PROVIDER_OBSERVATIONS" (attempt_id, transmission_no)
        WHERE observation_kind = 'transport';
      CREATE UNIQUE INDEX "UQ_c1b_observation_response" ON "FINANCE_PAYMENT_PROVIDER_OBSERVATIONS" (attempt_id, provider_request_id, content_sha256)
        WHERE observation_kind = 'response' AND provider_request_id IS NOT NULL;
      CREATE UNIQUE INDEX "UQ_c1b_observation_no_request" ON "FINANCE_PAYMENT_PROVIDER_OBSERVATIONS" (attempt_id, observation_kind, content_sha256)
        WHERE attempt_id IS NOT NULL AND provider_request_id IS NULL AND observation_kind <> 'transport';
      CREATE UNIQUE INDEX "UQ_c1b_observation_unresolved" ON "FINANCE_PAYMENT_PROVIDER_OBSERVATIONS"
        (organization_id, provider_operation_id, observation_kind, content_sha256) WHERE attempt_id IS NULL;

      CREATE FUNCTION c1b_binding_matches(
        operation "FINANCE_PAYMENT_PROVIDER_OPERATIONS", payment "FINANCE_PAYMENTS"
      ) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER AS $$
        SELECT (
          operation.payment_id = payment.id
          AND operation.organization_id = payment.organization_id
          AND operation.provider_key = payment.idempotency_key
          AND operation.provider_account_id ~ '^acct_.+$'
          AND operation.provider_environment IN ('test', 'live')
          AND jsonb_typeof(operation.request_identity -> 'accountId') = 'string'
          AND jsonb_typeof(operation.request_identity -> 'environment') = 'string'
          AND operation.request_identity ->> 'accountId' = operation.provider_account_id
          AND operation.request_identity ->> 'environment' = operation.provider_environment
        ) IS TRUE
      $$;

      CREATE FUNCTION c1b_has_definitive_observation(
        operation "FINANCE_PAYMENT_PROVIDER_OPERATIONS", required_class text
      ) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER AS $$
        SELECT EXISTS (
          SELECT 1 FROM "FINANCE_PAYMENT_PROVIDER_OBSERVATIONS" d
          JOIN "FINANCE_PAYMENT_DISPATCH_ATTEMPTS" c
            ON c.id = d.attempt_id AND c.organization_id = d.organization_id
            AND c.provider_operation_id = d.provider_operation_id
          WHERE d.organization_id = operation.organization_id AND d.provider_operation_id = operation.id
            AND d.outcome_class = required_class AND d.evidence_conflict = false
        )
      $$;

      CREATE FUNCTION c1b_guard_payment() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER AS $$
      DECLARE
        operation "FINANCE_PAYMENT_PROVIDER_OPERATIONS"%ROWTYPE;
        required_class text;
      BEGIN
        IF TG_OP = 'INSERT' THEN
          IF NEW.operation_kind IS DISTINCT FROM 'manual' AND (
            NEW.interaction_evidence_version IS DISTINCT FROM 1 OR NEW.status IS DISTINCT FROM 'pending'
          ) THEN
            RAISE EXCEPTION 'New non-manual payments require pending status and evidence version 1'
              USING ERRCODE = '23514';
          END IF;
          RETURN NEW;
        END IF;

        IF NEW.operation_kind IS DISTINCT FROM OLD.operation_kind
          OR NEW.interaction_evidence_version IS DISTINCT FROM OLD.interaction_evidence_version
          OR NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key
          OR NEW.organization_id IS DISTINCT FROM OLD.organization_id THEN
          RAISE EXCEPTION 'Payment provenance is immutable' USING ERRCODE = '23514';
        END IF;

        IF NEW.status IS NOT DISTINCT FROM OLD.status OR OLD.operation_kind = 'manual'
          OR OLD.interaction_evidence_version IS NULL THEN
          RETURN NEW;
        END IF;

        IF OLD.interaction_evidence_version IS DISTINCT FROM 1 OR OLD.status IS DISTINCT FROM 'pending'
          OR NEW.status IS NULL OR NEW.status NOT IN ('succeeded', 'failed') THEN
          RAISE EXCEPTION 'Unsupported payment transition' USING ERRCODE = '23514';
        END IF;

        SELECT * INTO operation FROM "FINANCE_PAYMENT_PROVIDER_OPERATIONS" b
          WHERE b.payment_id = OLD.id AND b.organization_id = OLD.organization_id FOR UPDATE;
        required_class := CASE WHEN NEW.status = 'succeeded' THEN 'terminal_success' ELSE 'terminal_decline' END;
        IF NOT FOUND OR NOT c1b_binding_matches(operation, OLD)
          OR (SELECT count(*) FROM "FINANCE_PAYMENT_PROVIDER_OPERATIONS" b WHERE b.payment_id = OLD.id) <> 1
          OR operation.state IS DISTINCT FROM ('observed_' || required_class)
          OR operation.ownership_generation::text IS DISTINCT FROM current_setting('c1b.ownership_generation', true)
          OR NOT c1b_has_definitive_observation(operation, required_class) THEN
          RAISE EXCEPTION 'Payment transition requires linked definitive evidence and current generation'
            USING ERRCODE = '23514';
        END IF;
        RETURN NEW;
      END $$;

      CREATE TRIGGER "TR_c1b_payment_insert"
        BEFORE INSERT ON "FINANCE_PAYMENTS" FOR EACH ROW EXECUTE FUNCTION c1b_guard_payment();
      CREATE TRIGGER "TR_c1b_payment_update"
        BEFORE UPDATE ON "FINANCE_PAYMENTS" FOR EACH ROW EXECUTE FUNCTION c1b_guard_payment();

      CREATE FUNCTION c1b_guard_operation() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER AS $$
      BEGIN
        IF TG_OP = 'UPDATE' THEN
          IF (NEW.id, NEW.organization_id, NEW.payment_id, NEW.provider_key, NEW.provider_account_id,
              NEW.provider_environment, NEW.request_identity, NEW.equivalence_sha256, NEW.created_at)
            IS DISTINCT FROM
             (OLD.id, OLD.organization_id, OLD.payment_id, OLD.provider_key, OLD.provider_account_id,
              OLD.provider_environment, OLD.request_identity, OLD.equivalence_sha256, OLD.created_at) THEN
            RAISE EXCEPTION 'Provider binding is immutable' USING ERRCODE = '23514';
          END IF;
          RETURN NEW;
        END IF;
        IF EXISTS (SELECT 1 FROM "FINANCE_PAYMENTS" p WHERE p.id = OLD.payment_id
          AND p.organization_id = OLD.organization_id) THEN
          RAISE EXCEPTION 'Cannot delete provider evidence for a live payment' USING ERRCODE = '23514';
        END IF;
        RETURN OLD;
      END $$;

      CREATE FUNCTION c1b_guard_interaction_evidence() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER AS $$
      DECLARE
        parent_id uuid;
      BEGIN
        IF TG_OP = 'UPDATE' THEN
          RAISE EXCEPTION 'Provider interaction evidence is append-only' USING ERRCODE = '23514';
        END IF;
        SELECT payment_id INTO parent_id FROM "FINANCE_PAYMENT_PROVIDER_OPERATIONS"
          WHERE id = OLD.provider_operation_id AND organization_id = OLD.organization_id;
        IF parent_id IS NULL OR EXISTS (SELECT 1 FROM "FINANCE_PAYMENTS"
          WHERE id = parent_id AND organization_id = OLD.organization_id) THEN
          RAISE EXCEPTION 'Cannot delete provider evidence for a live or unresolved payment'
            USING ERRCODE = '23514';
        END IF;
        RETURN OLD;
      END $$;

      CREATE TRIGGER "TR_c1b_operation_immutable" BEFORE UPDATE OR DELETE ON "FINANCE_PAYMENT_PROVIDER_OPERATIONS"
        FOR EACH ROW EXECUTE FUNCTION c1b_guard_operation();
      CREATE TRIGGER "TR_c1b_attempt_append_only" BEFORE UPDATE OR DELETE ON "FINANCE_PAYMENT_DISPATCH_ATTEMPTS"
        FOR EACH ROW EXECUTE FUNCTION c1b_guard_interaction_evidence();
      CREATE TRIGGER "TR_c1b_observation_append_only" BEFORE UPDATE OR DELETE ON "FINANCE_PAYMENT_PROVIDER_OBSERVATIONS"
        FOR EACH ROW EXECUTE FUNCTION c1b_guard_interaction_evidence();
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TRIGGER "TR_c1b_payment_insert" ON "FINANCE_PAYMENTS";
      DROP TRIGGER "TR_c1b_payment_update" ON "FINANCE_PAYMENTS";
      DROP FUNCTION c1b_guard_payment();
      DROP TRIGGER "TR_c1b_operation_immutable" ON "FINANCE_PAYMENT_PROVIDER_OPERATIONS";
      DROP TRIGGER "TR_c1b_attempt_append_only" ON "FINANCE_PAYMENT_DISPATCH_ATTEMPTS";
      DROP TRIGGER "TR_c1b_observation_append_only" ON "FINANCE_PAYMENT_PROVIDER_OBSERVATIONS";
      DROP FUNCTION c1b_guard_operation();
      DROP FUNCTION c1b_guard_interaction_evidence();
      DROP FUNCTION c1b_has_definitive_observation("FINANCE_PAYMENT_PROVIDER_OPERATIONS", text);
      DROP FUNCTION c1b_binding_matches("FINANCE_PAYMENT_PROVIDER_OPERATIONS", "FINANCE_PAYMENTS");
      DROP TABLE "FINANCE_PAYMENT_PROVIDER_OBSERVATIONS";
      DROP TABLE "FINANCE_PAYMENT_DISPATCH_ATTEMPTS";
      DROP TABLE "FINANCE_PAYMENT_PROVIDER_OPERATIONS";
      ALTER TABLE "FINANCE_PAYMENTS" DROP CONSTRAINT "UQ_finance_payments_org_id",
        DROP COLUMN interaction_evidence_version;
    `);
  }
}
