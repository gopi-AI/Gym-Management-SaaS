--
-- PostgreSQL database dump
--


-- Dumped from database version 16.15 (Debian 16.15-1.pgdg13+2)
-- Dumped by pg_dump version 16.15 (Debian 16.15-1.pgdg13+2)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: shared; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA shared;


--
-- Name: uuid-ossp; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA public;


--
-- Name: EXTENSION "uuid-ossp"; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION "uuid-ossp" IS 'generate universally unique identifiers (UUIDs)';


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: FINANCE_PAYMENTS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."FINANCE_PAYMENTS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    branch_id uuid,
    member_id uuid NOT NULL,
    invoice_id uuid NOT NULL,
    payment_method character varying(50) NOT NULL,
    transaction_id character varying(255),
    amount numeric(15,2) NOT NULL,
    payment_date timestamp with time zone NOT NULL,
    status character varying(50) DEFAULT 'pending'::character varying NOT NULL,
    idempotency_key character varying(255) NOT NULL,
    retry_count integer DEFAULT 0 NOT NULL,
    last_attempt_at timestamp with time zone,
    next_retry_at timestamp with time zone,
    last_failure_reason character varying(500),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    gateway_reference character varying(255),
    gateway_status character varying(100),
    gateway_response text,
    operation_kind character varying(16) DEFAULT 'unknown'::character varying NOT NULL,
    request_binding jsonb,
    request_binding_version smallint,
    interaction_evidence_version smallint DEFAULT 1,
    CONSTRAINT "CHK_finance_payments_binding_pairing" CHECK (((request_binding IS NULL) = (request_binding_version IS NULL))),
    CONSTRAINT "CHK_finance_payments_binding_version" CHECK (((request_binding_version IS NULL) OR (request_binding_version = 1))),
    CONSTRAINT "CHK_finance_payments_operation_kind" CHECK (((operation_kind)::text = ANY ((ARRAY['unknown'::character varying, 'manual'::character varying, 'renewal'::character varying])::text[])))
);


--
-- Name: FINANCE_PAYMENT_PROVIDER_OPERATIONS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."FINANCE_PAYMENT_PROVIDER_OPERATIONS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    payment_id uuid NOT NULL,
    provider_account_id character varying(255) NOT NULL,
    provider_environment character varying(4) NOT NULL,
    provider_key character varying(255) NOT NULL,
    request_identity jsonb NOT NULL,
    equivalence_sha256 character(64) NOT NULL,
    state character varying(40) DEFAULT 'prepared'::character varying NOT NULL,
    ownership_generation integer DEFAULT 0 NOT NULL,
    lease_expires_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "CHK_c1b_bound_namespace" CHECK ((((provider_account_id)::text ~ '^acct_.+$'::text) AND ((provider_environment)::text = ANY ((ARRAY['test'::character varying, 'live'::character varying])::text[])) AND (((request_identity ->> 'accountId'::text) = (provider_account_id)::text) IS TRUE) AND (((request_identity ->> 'environment'::text) = (provider_environment)::text) IS TRUE) AND (jsonb_typeof((request_identity -> 'accountId'::text)) = 'string'::text) AND (jsonb_typeof((request_identity -> 'environment'::text)) = 'string'::text))),
    CONSTRAINT "FINANCE_PAYMENT_PROVIDER_OPERATIONS_ownership_generation_check" CHECK ((ownership_generation >= 0))
);


--
-- Name: c1b_binding_matches(public."FINANCE_PAYMENT_PROVIDER_OPERATIONS", public."FINANCE_PAYMENTS"); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.c1b_binding_matches(operation public."FINANCE_PAYMENT_PROVIDER_OPERATIONS", payment public."FINANCE_PAYMENTS") RETURNS boolean
    LANGUAGE sql STABLE
    AS $_$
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
      $_$;


--
-- Name: c1b_guard_interaction_evidence(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.c1b_guard_interaction_evidence() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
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


--
-- Name: c1b_guard_operation(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.c1b_guard_operation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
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


--
-- Name: c1b_guard_payment(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.c1b_guard_payment() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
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


--
-- Name: c1b_has_definitive_observation(public."FINANCE_PAYMENT_PROVIDER_OPERATIONS", text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.c1b_has_definitive_observation(operation public."FINANCE_PAYMENT_PROVIDER_OPERATIONS", required_class text) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
        SELECT EXISTS (
          SELECT 1 FROM "FINANCE_PAYMENT_PROVIDER_OBSERVATIONS" d
          JOIN "FINANCE_PAYMENT_DISPATCH_ATTEMPTS" c
            ON c.id = d.attempt_id AND c.organization_id = d.organization_id
            AND c.provider_operation_id = d.provider_operation_id
          WHERE d.organization_id = operation.organization_id AND d.provider_operation_id = operation.id
            AND d.outcome_class = required_class AND d.evidence_conflict = false
        )
      $$;


--
-- Name: enforce_identity_auth_generation(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enforce_identity_auth_generation() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
      BEGIN
        IF NEW.auth_generation IS DISTINCT FROM OLD.auth_generation THEN
          RAISE EXCEPTION 'Authentication generation is managed by account deactivation'
            USING ERRCODE = '23514';
        END IF;

        IF OLD.is_active AND NOT NEW.is_active THEN
          NEW.auth_generation := OLD.auth_generation + 1;
        END IF;

        RETURN NEW;
      END;
      $$;


--
-- Name: finance_invoice_currency_immutable(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.finance_invoice_currency_immutable() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
      BEGIN
          IF OLD."currency" IS NOT NULL AND NEW."currency" IS DISTINCT FROM OLD."currency" THEN
              RAISE EXCEPTION
                  'FINANCE_INVOICES.currency is immutable once established (invoice %)', OLD."id"
                  USING ERRCODE = 'integrity_constraint_violation',
                        HINT = 'A recorded denomination is never re-labelled or erased. A NULL -> code transition remains possible for separately authorized provenance work.';
          END IF;
          RETURN NEW;
      END;
      $$;


--
-- Name: finance_organization_history_share_lock(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.finance_organization_history_share_lock() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
      BEGIN
          PERFORM 1 FROM "TENANCY_ORGANIZATIONS" WHERE "id" = NEW."organization_id" FOR SHARE;
          RETURN NEW;
      END;
      $$;


--
-- Name: inventory_transaction_org_share_lock(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.inventory_transaction_org_share_lock() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
      BEGIN
          IF NEW."unit_cost" IS NULL THEN
              RETURN NEW;
          END IF;
          PERFORM 1 FROM "TENANCY_ORGANIZATIONS" WHERE "id" = NEW."organization_id" FOR SHARE;
          RETURN NEW;
      END;
      $$;


--
-- Name: settlement_journal_append_only(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.settlement_journal_append_only() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
      BEGIN
        RAISE EXCEPTION 'Settlement discrepancy journal entries are append-only';
      END
      $$;


--
-- Name: tenancy_organization_currency_frozen(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.tenancy_organization_currency_frozen() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
      BEGIN
          IF NEW."currency" IS DISTINCT FROM OLD."currency" THEN
              IF EXISTS (SELECT 1 FROM "FINANCE_INVOICES" WHERE "organization_id" = NEW."id")
              OR EXISTS (SELECT 1 FROM "PT_PACKAGES" WHERE "organization_id" = NEW."id")
              OR EXISTS (SELECT 1 FROM "INVENTORY_PURCHASE_ORDERS" WHERE "organization_id" = NEW."id")
              OR EXISTS (SELECT 1 FROM "INVENTORY_LOTS" WHERE "organization_id" = NEW."id")
              OR EXISTS (SELECT 1 FROM "INVENTORY_TRANSACTIONS" WHERE "organization_id" = NEW."id" AND "unit_cost" IS NOT NULL)
              THEN
                  RAISE EXCEPTION
                      'The organization billing currency cannot change after financial history exists (organization %)', NEW."id"
                      USING ERRCODE = 'integrity_constraint_violation';
              END IF;
          END IF;
          RETURN NEW;
      END;
      $$;


--
-- Name: AI_AUDIT_EVENTS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AI_AUDIT_EVENTS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    user_id uuid NOT NULL,
    request_type character varying(100) NOT NULL,
    provider character varying(50) NOT NULL,
    model character varying(100) NOT NULL,
    prompt_hash character varying(64) NOT NULL,
    prompt_summary character varying(500) NOT NULL,
    response_summary character varying(500),
    tool_calls jsonb,
    input_tokens integer DEFAULT 0 NOT NULL,
    output_tokens integer DEFAULT 0 NOT NULL,
    success boolean DEFAULT false NOT NULL,
    error_code character varying(100),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: AI_USAGE; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AI_USAGE" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    user_id uuid NOT NULL,
    request_type character varying(100) NOT NULL,
    provider character varying(50) NOT NULL,
    model character varying(100) NOT NULL,
    input_tokens integer DEFAULT 0 NOT NULL,
    output_tokens integer DEFAULT 0 NOT NULL,
    total_tokens integer DEFAULT 0 NOT NULL,
    latency_ms integer DEFAULT 0 NOT NULL,
    estimated_cost_usd numeric(12,6),
    success boolean DEFAULT false NOT NULL,
    error_code character varying(100),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: ATTENDANCE_ACCESS_DECISIONS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ATTENDANCE_ACCESS_DECISIONS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    attendance_event_id uuid NOT NULL,
    is_granted boolean NOT NULL,
    reason character varying(100),
    decided_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: ATTENDANCE_ATTENDANCE_EVENTS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ATTENDANCE_ATTENDANCE_EVENTS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    branch_id uuid,
    device_id uuid,
    member_id uuid NOT NULL,
    event_time timestamp with time zone NOT NULL,
    event_type character varying(50) NOT NULL,
    biometric_id character varying(255)
);


--
-- Name: ATTENDANCE_ATTENDANCE_RECORDS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ATTENDANCE_ATTENDANCE_RECORDS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    branch_id uuid,
    member_id uuid NOT NULL,
    check_in_time timestamp with time zone NOT NULL,
    check_out_time timestamp with time zone,
    check_in_method character varying(50) DEFAULT 'manual'::character varying NOT NULL,
    check_out_method character varying(50),
    checked_in_by uuid
);


--
-- Name: CRM_CONVERSIONS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."CRM_CONVERSIONS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    lead_id uuid NOT NULL,
    member_id uuid NOT NULL,
    membership_id uuid,
    conversion_date timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: CRM_FOLLOW_UPS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."CRM_FOLLOW_UPS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    lead_id uuid NOT NULL,
    outcome text,
    follow_up_date timestamp with time zone NOT NULL,
    due_at timestamp with time zone,
    sla_policy_id uuid,
    sla_status character varying(50) DEFAULT 'pending'::character varying NOT NULL,
    escalated_at timestamp with time zone,
    completed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: CRM_LEADS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."CRM_LEADS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    source_id uuid,
    stage_id uuid,
    first_name character varying(255) NOT NULL,
    last_name character varying(255) NOT NULL,
    phone character varying(255),
    email character varying(255),
    status character varying(50) DEFAULT 'new'::character varying NOT NULL,
    member_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: CRM_LEAD_ACTIVITIES; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."CRM_LEAD_ACTIVITIES" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    lead_id uuid NOT NULL,
    activity_type character varying(50) NOT NULL,
    occurred_at timestamp with time zone DEFAULT now() NOT NULL,
    notes text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: CRM_LEAD_SOURCES; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."CRM_LEAD_SOURCES" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    name character varying(100) NOT NULL,
    description text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: CRM_LEAD_STAGES; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."CRM_LEAD_STAGES" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    name character varying(100) NOT NULL,
    key character varying(50) NOT NULL,
    description text,
    sort_order integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: CRM_SLA_BREACHES; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."CRM_SLA_BREACHES" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    sla_policy_id uuid NOT NULL,
    lead_id uuid NOT NULL,
    follow_up_id uuid,
    breached_at timestamp with time zone NOT NULL,
    breach_type character varying(50) NOT NULL,
    escalated_at timestamp with time zone,
    resolved_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: CRM_SLA_POLICIES; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."CRM_SLA_POLICIES" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    name character varying(100) NOT NULL,
    applies_to character varying(50),
    first_response_hours integer NOT NULL,
    follow_up_interval_hours integer NOT NULL,
    escalation_after_hours integer NOT NULL,
    max_follow_ups_per_period integer,
    cap_period_days integer DEFAULT 30 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: DIET_DIET_PLANS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."DIET_DIET_PLANS" (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    name character varying(255) NOT NULL,
    description text,
    total_calories_per_day integer,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: DIET_DIET_PLAN_ASSIGNMENTS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."DIET_DIET_PLAN_ASSIGNMENTS" (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    member_id uuid NOT NULL,
    diet_plan_id uuid NOT NULL,
    assigned_by character varying(100) NOT NULL,
    assigned_at timestamp with time zone DEFAULT now() NOT NULL,
    start_date date NOT NULL,
    end_date date,
    status character varying(50) DEFAULT 'active'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: DIET_MEAL_TEMPLATES; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."DIET_MEAL_TEMPLATES" (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    diet_plan_id uuid NOT NULL,
    name character varying(255) NOT NULL,
    meal_type character varying(50) NOT NULL,
    description text,
    calories integer NOT NULL,
    protein_g numeric(8,2) NOT NULL,
    carbs_g numeric(8,2) NOT NULL,
    fat_g numeric(8,2) NOT NULL,
    serving_size numeric(8,2) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: DIET_NUTRITION_LOGS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."DIET_NUTRITION_LOGS" (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    member_id uuid NOT NULL,
    assignment_id uuid,
    meal_template_id uuid,
    meal_description text,
    log_date date NOT NULL,
    servings integer NOT NULL,
    logged_at timestamp with time zone DEFAULT now() NOT NULL,
    calories integer,
    protein_g numeric(8,2),
    carbs_g numeric(8,2),
    fat_g numeric(8,2),
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: FINANCE_CREDIT_NOTES; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."FINANCE_CREDIT_NOTES" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    invoice_id uuid NOT NULL,
    reason character varying(500) NOT NULL,
    net_amount numeric(15,2) NOT NULL,
    tax_amount numeric(15,2) NOT NULL,
    gross_amount numeric(15,2) NOT NULL,
    issued_date timestamp with time zone DEFAULT now() NOT NULL,
    status character varying(50) DEFAULT 'issued'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "CHK_finance_credit_notes_amounts_balance" CHECK (((gross_amount = (net_amount + tax_amount)) AND (gross_amount > (0)::numeric)))
);


--
-- Name: FINANCE_DUNNING_ATTEMPTS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."FINANCE_DUNNING_ATTEMPTS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    invoice_id uuid NOT NULL,
    channel character varying(50) NOT NULL,
    attempt_number integer NOT NULL,
    event_type character varying(50) NOT NULL,
    scheduled_at timestamp with time zone NOT NULL,
    sent_at timestamp with time zone,
    outcome character varying(50) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: FINANCE_INVOICES; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."FINANCE_INVOICES" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    branch_id uuid,
    member_id uuid NOT NULL,
    membership_id uuid,
    invoice_number character varying(50) NOT NULL,
    invoice_date timestamp with time zone NOT NULL,
    due_date timestamp with time zone NOT NULL,
    subtotal numeric(15,2) NOT NULL,
    tax_amount numeric(15,2) DEFAULT 0 NOT NULL,
    total_amount numeric(15,2) NOT NULL,
    status character varying(50) DEFAULT 'draft'::character varying NOT NULL,
    paid_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    currency character varying(3),
    CONSTRAINT "CHK_finance_invoices_closed_no_charge" CHECK ((((status)::text <> 'closed_no_charge'::text) OR ((total_amount = (0)::numeric) AND (paid_at IS NULL))))
);


--
-- Name: FINANCE_INVOICE_DISCOUNTS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."FINANCE_INVOICE_DISCOUNTS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    invoice_id uuid NOT NULL,
    organization_id uuid NOT NULL,
    membership_discount_id uuid NOT NULL,
    discount_type character varying(20) NOT NULL,
    amount numeric(15,2) NOT NULL,
    applied_amount numeric(15,2) NOT NULL
);


--
-- Name: FINANCE_INVOICE_ITEMS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."FINANCE_INVOICE_ITEMS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    invoice_id uuid NOT NULL,
    organization_id uuid NOT NULL,
    description character varying(500) NOT NULL,
    quantity numeric(15,2) DEFAULT 1 NOT NULL,
    unit_price numeric(15,2) NOT NULL,
    line_total numeric(15,2) NOT NULL,
    tax_code character varying(50)
);


--
-- Name: FINANCE_INVOICE_NUMBER_COUNTERS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."FINANCE_INVOICE_NUMBER_COUNTERS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    last_invoice_number integer DEFAULT 0 NOT NULL
);


--
-- Name: FINANCE_PAYMENT_DISPATCH_ATTEMPTS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."FINANCE_PAYMENT_DISPATCH_ATTEMPTS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    provider_operation_id uuid NOT NULL,
    ownership_generation integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "FINANCE_PAYMENT_DISPATCH_ATTEMPTS_ownership_generation_check" CHECK ((ownership_generation > 0))
);


--
-- Name: FINANCE_PAYMENT_METHODS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."FINANCE_PAYMENT_METHODS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    member_id uuid NOT NULL,
    stripe_customer_id character varying(255) NOT NULL,
    stripe_payment_method_id character varying(255) NOT NULL,
    is_default boolean DEFAULT false NOT NULL,
    card_brand character varying(50),
    card_last4 character varying(4)
);


--
-- Name: FINANCE_PAYMENT_PROVIDER_OBSERVATIONS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."FINANCE_PAYMENT_PROVIDER_OBSERVATIONS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    provider_operation_id uuid NOT NULL,
    attempt_id uuid,
    observation_kind character varying(32) NOT NULL,
    outcome_class character varying(32) NOT NULL,
    transmission_no integer,
    provider_request_id character varying(255),
    content_sha256 character(64) NOT NULL,
    evidence_conflict boolean DEFAULT false NOT NULL,
    evidence jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "CHK_c1b_transport_identity" CHECK ((((observation_kind)::text <> 'transport'::text) OR ((attempt_id IS NOT NULL) AND (transmission_no IS NOT NULL))))
);


--
-- Name: FINANCE_REFUNDS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."FINANCE_REFUNDS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    payment_id uuid NOT NULL,
    reason character varying(500) NOT NULL,
    amount numeric(15,2) NOT NULL,
    refund_date timestamp with time zone DEFAULT now() NOT NULL,
    status character varying(50) DEFAULT 'pending'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    idempotency_key character varying(255) NOT NULL,
    CONSTRAINT "CHK_finance_refunds_amount_positive" CHECK ((amount > (0)::numeric))
);


--
-- Name: FINANCE_RENEWAL_RECONCILIATION_OBSERVATIONS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."FINANCE_RENEWAL_RECONCILIATION_OBSERVATIONS" (
    organization_id uuid NOT NULL,
    payment_id uuid NOT NULL,
    invoice_id uuid NOT NULL,
    membership_id uuid NOT NULL,
    cancellation_history_id uuid,
    recipient text NOT NULL,
    observed_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL
);


--
-- Name: FINANCE_SETTLEMENT_DISCREPANCIES; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."FINANCE_SETTLEMENT_DISCREPANCIES" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    provider_operation_id uuid NOT NULL,
    status text DEFAULT 'provisional'::text NOT NULL,
    revision integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT "FINANCE_SETTLEMENT_DISCREPANCIES_revision_check" CHECK ((revision >= 0)),
    CONSTRAINT "FINANCE_SETTLEMENT_DISCREPANCIES_status_check" CHECK ((status = ANY (ARRAY['provisional'::text, 'open'::text, 'resolved'::text])))
);


--
-- Name: FINANCE_SETTLEMENT_DISCREPANCY_JOURNAL; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."FINANCE_SETTLEMENT_DISCREPANCY_JOURNAL" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    discrepancy_id uuid NOT NULL,
    kind text NOT NULL,
    entry_key text NOT NULL,
    evidence_id uuid,
    facts jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT "CHK_settlement_journal_reference" CHECK (((kind = 'confirmation'::text) = (evidence_id IS NOT NULL))),
    CONSTRAINT "FINANCE_SETTLEMENT_DISCREPANCY_JOURNAL_entry_key_check" CHECK ((entry_key ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT "FINANCE_SETTLEMENT_DISCREPANCY_JOURNAL_facts_check" CHECK ((jsonb_typeof(facts) = 'object'::text)),
    CONSTRAINT "FINANCE_SETTLEMENT_DISCREPANCY_JOURNAL_kind_check" CHECK ((kind = ANY (ARRAY['evidence'::text, 'confirmation'::text, 'resolution'::text])))
);


--
-- Name: FINANCE_TAX_LINES; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."FINANCE_TAX_LINES" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    invoice_item_id uuid NOT NULL,
    organization_id uuid NOT NULL,
    tax_name character varying(255) NOT NULL,
    tax_rate numeric(5,2) NOT NULL,
    tax_amount numeric(15,2) NOT NULL
);


--
-- Name: FINANCE_TAX_RATES; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."FINANCE_TAX_RATES" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    name character varying(255) NOT NULL,
    code character varying(50) NOT NULL,
    rate numeric(5,2) NOT NULL,
    is_inclusive boolean DEFAULT false NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    effective_from timestamp with time zone DEFAULT now() NOT NULL,
    effective_to timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "CHK_finance_tax_rates_rate_range" CHECK (((rate >= (0)::numeric) AND ((is_inclusive = false) OR (rate < (100)::numeric))))
);


--
-- Name: FINANCE_WEBHOOK_EVENTS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."FINANCE_WEBHOOK_EVENTS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    provider character varying(100) NOT NULL,
    provider_event_id character varying(255) NOT NULL,
    event_type character varying(150) NOT NULL,
    payload jsonb NOT NULL,
    organization_id uuid,
    status character varying(20) DEFAULT 'received'::character varying NOT NULL,
    error_message text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    processed_at timestamp with time zone,
    attempts integer DEFAULT 0 NOT NULL,
    locked_at timestamp with time zone
);


--
-- Name: IDENTITY_AUTH_TOKENS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."IDENTITY_AUTH_TOKENS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    user_id uuid NOT NULL,
    token_type character varying(50) NOT NULL,
    token_value character varying(500) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL
);


--
-- Name: IDENTITY_MFA_SECRETS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."IDENTITY_MFA_SECRETS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    user_id uuid NOT NULL,
    secret character varying(255) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: IDENTITY_PERMISSIONS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."IDENTITY_PERMISSIONS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    name character varying(100) NOT NULL,
    description character varying(255) NOT NULL,
    resource character varying(50) NOT NULL,
    action character varying(50) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_active boolean DEFAULT true NOT NULL
);


--
-- Name: IDENTITY_ROLES; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."IDENTITY_ROLES" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    name character varying(50) NOT NULL,
    description character varying(255) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_active boolean DEFAULT true NOT NULL
);


--
-- Name: IDENTITY_ROLE_PERMISSIONS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."IDENTITY_ROLE_PERMISSIONS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    role_id uuid NOT NULL,
    permission_id uuid NOT NULL
);


--
-- Name: IDENTITY_USERS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."IDENTITY_USERS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    email character varying(255) NOT NULL,
    password_hash character varying(255) NOT NULL,
    first_name character varying(255) NOT NULL,
    last_name character varying(255) NOT NULL,
    phone character varying(255),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    email_verified boolean DEFAULT false NOT NULL,
    is_mfa_enabled boolean DEFAULT false NOT NULL,
    auth_generation integer DEFAULT 1 NOT NULL,
    CONSTRAINT "CHK_IDENTITY_USERS_auth_generation" CHECK ((auth_generation > 0))
);


--
-- Name: IDENTITY_USER_ORGANIZATIONS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."IDENTITY_USER_ORGANIZATIONS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    user_id uuid NOT NULL,
    organization_id uuid NOT NULL,
    role_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_active boolean DEFAULT true NOT NULL
);


--
-- Name: IDENTITY_USER_ROLES; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."IDENTITY_USER_ROLES" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    user_id uuid NOT NULL,
    role_id uuid NOT NULL
);


--
-- Name: INVENTORY_ITEMS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."INVENTORY_ITEMS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    name character varying(255) NOT NULL,
    sku character varying(100) NOT NULL,
    barcode character varying(100),
    unit character varying(50) DEFAULT 'unit'::character varying NOT NULL,
    selling_price numeric(15,2),
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: INVENTORY_LOTS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."INVENTORY_LOTS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    inventory_item_id uuid NOT NULL,
    lot_number character varying(100),
    expiry_date timestamp with time zone,
    quantity numeric(15,4) NOT NULL,
    unit_cost numeric(15,2) NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: INVENTORY_PURCHASE_ORDERS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."INVENTORY_PURCHASE_ORDERS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    supplier_id uuid NOT NULL,
    order_date timestamp with time zone DEFAULT now() NOT NULL,
    expected_delivery timestamp with time zone,
    total_amount numeric(15,2) DEFAULT 0 NOT NULL,
    status character varying(30) DEFAULT 'open'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: INVENTORY_PURCHASE_ORDER_ITEMS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."INVENTORY_PURCHASE_ORDER_ITEMS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    po_id uuid NOT NULL,
    inventory_item_id uuid NOT NULL,
    quantity_ordered numeric(15,4) NOT NULL,
    quantity_received numeric(15,4) DEFAULT 0 NOT NULL,
    unit_cost numeric(15,2) NOT NULL
);


--
-- Name: INVENTORY_SUPPLIERS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."INVENTORY_SUPPLIERS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    name character varying(255) NOT NULL,
    contact_person character varying(255),
    phone character varying(50),
    email character varying(255),
    address character varying(500),
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: INVENTORY_TRANSACTIONS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."INVENTORY_TRANSACTIONS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    inventory_item_id uuid NOT NULL,
    transaction_type character varying(30) NOT NULL,
    quantity numeric(15,4) NOT NULL,
    unit_cost numeric(15,2),
    reference_id uuid,
    reference_type character varying(50),
    notes character varying(500),
    transaction_date timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: LOYALTY_ACCOUNTS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."LOYALTY_ACCOUNTS" (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    member_id uuid NOT NULL,
    balance integer DEFAULT 0 NOT NULL,
    lifetime_points_earned integer DEFAULT 0 NOT NULL,
    lifetime_points_redeemed integer DEFAULT 0 NOT NULL,
    tier character varying(50),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT loyalty_nonnegative_balance CHECK ((balance >= 0))
);


--
-- Name: LOYALTY_ACTIVITY_RECEIPTS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."LOYALTY_ACTIVITY_RECEIPTS" (
    organization_id uuid NOT NULL,
    source_event_id uuid NOT NULL,
    member_id uuid NOT NULL,
    event_kind text NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    outcome text NOT NULL,
    rule_id uuid,
    transaction_id uuid,
    CONSTRAINT "LOYALTY_ACTIVITY_RECEIPTS_check" CHECK (((transaction_id IS NOT NULL) = (outcome = ANY (ARRAY['awarded'::text, 'historical_award'::text])))),
    CONSTRAINT "LOYALTY_ACTIVITY_RECEIPTS_check1" CHECK (((rule_id IS NOT NULL) = (outcome = 'awarded'::text))),
    CONSTRAINT "LOYALTY_ACTIVITY_RECEIPTS_event_kind_check" CHECK ((event_kind = ANY (ARRAY['CHECK_IN'::text, 'CHECK_OUT'::text]))),
    CONSTRAINT "LOYALTY_ACTIVITY_RECEIPTS_outcome_check" CHECK ((outcome = ANY (ARRAY['pending'::text, 'ignored'::text, 'no_rule'::text, 'cap'::text, 'awarded'::text, 'historical_award'::text, 'historical_unknown'::text])))
);


--
-- Name: LOYALTY_DELIVERY_IDENTITIES; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."LOYALTY_DELIVERY_IDENTITIES" (
    organization_id uuid NOT NULL,
    envelope_id uuid NOT NULL,
    source_event_id uuid NOT NULL
);


--
-- Name: LOYALTY_REWARDS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."LOYALTY_REWARDS" (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    name character varying(100) NOT NULL,
    description text,
    points_cost integer NOT NULL,
    reward_type character varying(30) NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    valid_from timestamp with time zone,
    valid_to timestamp with time zone,
    stock integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "LOYALTY_REWARDS_reward_type_check" CHECK (((reward_type)::text = ANY ((ARRAY['discount'::character varying, 'item'::character varying, 'free_session'::character varying])::text[])))
);


--
-- Name: LOYALTY_RULES; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."LOYALTY_RULES" (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    name character varying(100) NOT NULL,
    trigger_event character varying(30) NOT NULL,
    points_per_event integer NOT NULL,
    max_per_day integer DEFAULT 1 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "LOYALTY_RULES_trigger_event_check" CHECK (((trigger_event)::text = ANY ((ARRAY['check_in'::character varying, 'workout_logged'::character varying])::text[])))
);


--
-- Name: LOYALTY_TRANSACTIONS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."LOYALTY_TRANSACTIONS" (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_id uuid NOT NULL,
    transaction_type character varying(20) NOT NULL,
    points integer NOT NULL,
    remaining_points integer NOT NULL,
    reference_type character varying(50),
    reference_id character varying(255),
    description text,
    expires_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    balance_delta integer,
    CONSTRAINT "LOYALTY_TRANSACTIONS_transaction_type_check" CHECK (((transaction_type)::text = ANY ((ARRAY['earn'::character varying, 'adjust'::character varying, 'expire'::character varying, 'redeem'::character varying])::text[]))),
    CONSTRAINT loyalty_bounded_remainder CHECK (((remaining_points >= 0) AND (remaining_points <= points))),
    CONSTRAINT loyalty_signed_delta CHECK (((balance_delta IS NULL) OR ((points > 0) AND (abs((balance_delta)::bigint) = points) AND (((balance_delta > 0) AND ((transaction_type)::text = ANY ((ARRAY['earn'::character varying, 'adjust'::character varying])::text[]))) OR ((balance_delta < 0) AND ((transaction_type)::text = ANY ((ARRAY['expire'::character varying, 'adjust'::character varying, 'redeem'::character varying])::text[])) AND (remaining_points = 0))))))
);


--
-- Name: MEMBERSHIPS_MEMBERSHIPS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MEMBERSHIPS_MEMBERSHIPS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    member_id uuid NOT NULL,
    plan_id uuid,
    branch_id uuid,
    status character varying(50) DEFAULT 'active'::character varying NOT NULL,
    start_date date DEFAULT now() NOT NULL,
    end_date date,
    renewal_date date,
    cancelled_at timestamp with time zone,
    cancellation_reason text,
    paused_at timestamp with time zone,
    pause_end_at timestamp with time zone,
    frozen_at timestamp with time zone,
    price_at_signup numeric(10,2),
    currency_at_signup character varying(3),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: MEMBERSHIPS_MEMBERSHIP_HISTORY; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MEMBERSHIPS_MEMBERSHIP_HISTORY" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    membership_id uuid NOT NULL,
    organization_id uuid NOT NULL,
    member_id uuid NOT NULL,
    from_status character varying(50),
    to_status character varying(50) NOT NULL,
    transition character varying(100),
    reason text,
    changed_by uuid,
    metadata jsonb,
    occurred_at timestamp with time zone DEFAULT now() NOT NULL,
    reference_type character varying(50),
    reference_id character varying(255)
);


--
-- Name: MEMBERSHIPS_MEMBERSHIP_PLANS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MEMBERSHIPS_MEMBERSHIP_PLANS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    name character varying(255) NOT NULL,
    description text,
    price numeric(10,2) NOT NULL,
    currency character varying(3) NOT NULL,
    billing_period character varying(50) NOT NULL,
    duration_days integer NOT NULL,
    trial_days integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    benefits jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: MEMBERSHIP_MEMBERSHIP_DISCOUNTS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MEMBERSHIP_MEMBERSHIP_DISCOUNTS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    membership_id uuid NOT NULL,
    organization_id uuid NOT NULL,
    discount_type character varying(20) NOT NULL,
    amount numeric(15,2) NOT NULL,
    starts_at timestamp with time zone DEFAULT now() NOT NULL,
    ends_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "CHK_membership_discounts_amount" CHECK (((amount > (0)::numeric) AND (((discount_type)::text <> 'percentage'::text) OR (amount <= (100)::numeric)))),
    CONSTRAINT "CHK_membership_discounts_dates" CHECK (((ends_at IS NULL) OR (ends_at > starts_at))),
    CONSTRAINT "CHK_membership_discounts_type" CHECK (((discount_type)::text = ANY ((ARRAY['fixed'::character varying, 'percentage'::character varying])::text[])))
);


--
-- Name: MEMBERS_LOCAL_ID_COUNTERS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MEMBERS_LOCAL_ID_COUNTERS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    last_local_id integer DEFAULT 0 NOT NULL
);


--
-- Name: MEMBERS_MEMBERS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MEMBERS_MEMBERS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    global_uuid uuid NOT NULL,
    local_id integer NOT NULL,
    first_name character varying(255) NOT NULL,
    last_name character varying(255) NOT NULL,
    middle_name character varying(255),
    preferred_name character varying(255),
    date_of_birth date,
    gender character varying(50),
    phone character varying(255),
    email character varying(255),
    address_line1 character varying(500),
    address_line2 character varying(500),
    city character varying(255),
    state character varying(255),
    postal_code character varying(50),
    country character varying(255),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    tax_exempt boolean DEFAULT false NOT NULL,
    tax_exempt_reason character varying(255)
);


--
-- Name: MEMBERS_MEMBER_CONSENTS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MEMBERS_MEMBER_CONSENTS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    member_id uuid NOT NULL,
    consent_type character varying(50) NOT NULL,
    is_given boolean NOT NULL,
    given_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone,
    revocation_reason text,
    expires_at timestamp with time zone,
    document_id uuid,
    version integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: MEMBERS_MEMBER_DOCUMENTS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MEMBERS_MEMBER_DOCUMENTS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    member_id uuid NOT NULL,
    document_type character varying(50) NOT NULL,
    file_name character varying(500) NOT NULL,
    s3_key character varying(2000) NOT NULL,
    mime_type character varying(100),
    file_size_bytes integer,
    uploaded_by uuid NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    uploaded_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: MEMBERS_MEMBER_IDENTIFIERS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MEMBERS_MEMBER_IDENTIFIERS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    member_id uuid NOT NULL,
    identifier_type character varying(50) NOT NULL,
    identifier_value character varying(255) NOT NULL,
    is_primary boolean DEFAULT false NOT NULL,
    "memberId" uuid
);


--
-- Name: MEMBERS_MEMBER_MEASUREMENTS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MEMBERS_MEMBER_MEASUREMENTS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    member_id uuid NOT NULL,
    measurement_type character varying(50) NOT NULL,
    value numeric(8,2) NOT NULL,
    unit character varying(10) NOT NULL,
    measured_at timestamp with time zone NOT NULL,
    measured_by uuid,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: MEMBERS_MEMBER_PROFILES; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."MEMBERS_MEMBER_PROFILES" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    member_id uuid NOT NULL,
    height character varying(20),
    weight character varying(20),
    body_fat character varying(20),
    medical_conditions text,
    allergies text,
    emergency_contact_name character varying(255),
    emergency_contact_phone character varying(255),
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    "memberId" uuid
);


--
-- Name: MV_INVENTORY_STOCK_LEVELS; Type: MATERIALIZED VIEW; Schema: public; Owner: -
--

CREATE MATERIALIZED VIEW public."MV_INVENTORY_STOCK_LEVELS" AS
 SELECT organization_id,
    branch_id,
    inventory_item_id,
    (COALESCE(sum(quantity), (0)::numeric))::numeric(15,4) AS quantity_on_hand,
    (COALESCE(sum((quantity * COALESCE(unit_cost, (0)::numeric))), (0)::numeric))::numeric(15,2) AS transaction_value
   FROM public."INVENTORY_TRANSACTIONS" t
  GROUP BY organization_id, branch_id, inventory_item_id
  WITH NO DATA;


--
-- Name: PT_COMMISSION_PAYOUT_ITEMS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."PT_COMMISSION_PAYOUT_ITEMS" (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    payout_run_id uuid NOT NULL,
    trainer_commission_id uuid NOT NULL,
    trainer_id uuid NOT NULL,
    amount numeric(10,2) NOT NULL,
    currency character varying(3) NOT NULL,
    status character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    paid_at timestamp with time zone,
    paid_amount numeric(10,2)
);


--
-- Name: PT_COMMISSION_PAYOUT_RUNS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."PT_COMMISSION_PAYOUT_RUNS" (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    period_start date NOT NULL,
    period_end date NOT NULL,
    status character varying(30) DEFAULT 'pending'::character varying NOT NULL,
    total_amount numeric(15,2) DEFAULT 0 NOT NULL,
    currency character varying(3) NOT NULL,
    created_by uuid,
    processed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: PT_PACKAGES; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."PT_PACKAGES" (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    name character varying(255) NOT NULL,
    description text,
    session_count integer NOT NULL,
    price numeric(10,2) NOT NULL,
    currency character varying(3) NOT NULL,
    commission_percent numeric(5,2),
    valid_from date,
    valid_to date,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: PT_PT_ENROLLMENTS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."PT_PT_ENROLLMENTS" (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    member_id uuid NOT NULL,
    package_id uuid NOT NULL,
    trainer_id uuid NOT NULL,
    commission_percent numeric(5,2),
    start_date date NOT NULL,
    end_date date,
    sessions_used integer DEFAULT 0 NOT NULL,
    session_count integer NOT NULL,
    status character varying(20) DEFAULT 'active'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "CHK_pt_enrollments_sessions_used_non_negative" CHECK ((sessions_used >= 0))
);


--
-- Name: PT_PT_SESSIONS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."PT_PT_SESSIONS" (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    member_id uuid NOT NULL,
    trainer_id uuid NOT NULL,
    enrollment_id uuid NOT NULL,
    scheduled_start timestamp with time zone NOT NULL,
    scheduled_end timestamp with time zone NOT NULL,
    actual_start timestamp with time zone,
    actual_end timestamp with time zone,
    status character varying(20) DEFAULT 'scheduled'::character varying NOT NULL,
    notes text,
    workout_session_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: PT_TRAINERS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."PT_TRAINERS" (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    branch_id uuid NOT NULL,
    user_id uuid,
    first_name character varying(255) NOT NULL,
    last_name character varying(255) NOT NULL,
    specialty character varying(255),
    certification character varying(255),
    hire_date date,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: PT_TRAINER_COMMISSIONS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."PT_TRAINER_COMMISSIONS" (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    pt_enrollment_id uuid NOT NULL,
    trainer_id uuid NOT NULL,
    amount numeric(10,2) NOT NULL,
    currency character varying(3) NOT NULL,
    status character varying(20) DEFAULT 'earned'::character varying NOT NULL,
    earned_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TENANCY_BRANCHES; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TENANCY_BRANCHES" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    name character varying(255) NOT NULL,
    address character varying(500) NOT NULL,
    phone character varying(50) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_active boolean DEFAULT true NOT NULL
);


--
-- Name: TENANCY_BRANCH_SETTINGS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TENANCY_BRANCH_SETTINGS" (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    branch_id uuid NOT NULL,
    organization_id uuid NOT NULL,
    time_zone character varying(100),
    locale character varying(50),
    currency character varying(3),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TENANCY_BRANCH_SETTINGS_HISTORY; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TENANCY_BRANCH_SETTINGS_HISTORY" (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    branch_id uuid NOT NULL,
    organization_id uuid NOT NULL,
    changed_by uuid,
    changes jsonb,
    occurred_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TENANCY_ORGANIZATIONS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TENANCY_ORGANIZATIONS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    name character varying(255) NOT NULL,
    timezone character varying(50) NOT NULL,
    locale character varying(50) NOT NULL,
    currency character varying(3) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    points_expiry_days integer DEFAULT 365 NOT NULL
);


--
-- Name: TENANCY_TENANT_SETTINGS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TENANCY_TENANT_SETTINGS" (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    organization_id uuid NOT NULL,
    time_zone character varying(100) NOT NULL,
    locale character varying(50) NOT NULL,
    currency character varying(3) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_active boolean DEFAULT true NOT NULL
);


--
-- Name: V_FINANCE_MEMBER_OUTSTANDING; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public."V_FINANCE_MEMBER_OUTSTANDING" AS
 SELECT i.organization_id,
    i.member_id,
    i.currency,
    sum(i.total_amount) AS total_invoiced,
    COALESCE(sum(p.paid_amount), 0.00) AS total_paid,
    GREATEST(((sum(i.total_amount) - COALESCE(sum(p.paid_amount), 0.00)) - COALESCE(sum(c.credited_amount), 0.00)), 0.00) AS outstanding_balance,
    count(*) AS invoice_count,
    min(i.due_date) AS oldest_due_date,
    GREATEST((CURRENT_DATE - (min(i.due_date))::date), 0) AS days_overdue,
    COALESCE(sum(c.credited_amount), 0.00) AS total_credited
   FROM ((public."FINANCE_INVOICES" i
     LEFT JOIN ( SELECT p_1.organization_id,
            p_1.invoice_id,
            sum(p_1.amount) AS paid_amount
           FROM public."FINANCE_PAYMENTS" p_1
          WHERE ((p_1.status)::text = 'succeeded'::text)
          GROUP BY p_1.organization_id, p_1.invoice_id) p ON (((p.invoice_id = i.id) AND (p.organization_id = i.organization_id))))
     LEFT JOIN ( SELECT c_1.organization_id,
            c_1.invoice_id,
            sum(c_1.gross_amount) AS credited_amount
           FROM public."FINANCE_CREDIT_NOTES" c_1
          WHERE ((c_1.status)::text = 'issued'::text)
          GROUP BY c_1.organization_id, c_1.invoice_id) c ON (((c.invoice_id = i.id) AND (c.organization_id = i.organization_id))))
  WHERE ((i.status)::text = ANY ((ARRAY['draft'::character varying, 'sent'::character varying, 'partially_paid'::character varying])::text[]))
  GROUP BY i.organization_id, i.member_id, i.currency;


--
-- Name: V_FINANCE_OUTSTANDING_BY_STATUS; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public."V_FINANCE_OUTSTANDING_BY_STATUS" AS
 SELECT organization_id,
    status,
    ageing_bucket,
    count(*) AS invoice_count,
    sum(total_amount) AS total_invoiced,
    COALESCE(sum(paid_amount), 0.00) AS total_paid,
    GREATEST(((sum(total_amount) - COALESCE(sum(paid_amount), 0.00)) - COALESCE(sum(credited_amount), 0.00)), 0.00) AS outstanding_balance,
    COALESCE(sum(credited_amount), 0.00) AS total_credited,
    currency
   FROM ( SELECT i.organization_id,
            i.status,
            i.total_amount,
            COALESCE(p.paid_amount, 0.00) AS paid_amount,
            COALESCE(c.credited_amount, 0.00) AS credited_amount,
            i.currency,
                CASE
                    WHEN (GREATEST((CURRENT_DATE - (i.due_date)::date), 0) <= 0) THEN 'current'::text
                    WHEN (GREATEST((CURRENT_DATE - (i.due_date)::date), 0) <= 30) THEN '1-30'::text
                    WHEN (GREATEST((CURRENT_DATE - (i.due_date)::date), 0) <= 60) THEN '31-60'::text
                    WHEN (GREATEST((CURRENT_DATE - (i.due_date)::date), 0) <= 90) THEN '61-90'::text
                    ELSE '90+'::text
                END AS ageing_bucket
           FROM ((public."FINANCE_INVOICES" i
             LEFT JOIN ( SELECT p_1.organization_id,
                    p_1.invoice_id,
                    sum(p_1.amount) AS paid_amount
                   FROM public."FINANCE_PAYMENTS" p_1
                  WHERE ((p_1.status)::text = 'succeeded'::text)
                  GROUP BY p_1.organization_id, p_1.invoice_id) p ON (((p.invoice_id = i.id) AND (p.organization_id = i.organization_id))))
             LEFT JOIN ( SELECT c_1.organization_id,
                    c_1.invoice_id,
                    sum(c_1.gross_amount) AS credited_amount
                   FROM public."FINANCE_CREDIT_NOTES" c_1
                  WHERE ((c_1.status)::text = 'issued'::text)
                  GROUP BY c_1.organization_id, c_1.invoice_id) c ON (((c.invoice_id = i.id) AND (c.organization_id = i.organization_id))))
          WHERE ((i.status)::text = ANY ((ARRAY['draft'::character varying, 'sent'::character varying, 'partially_paid'::character varying])::text[]))) b
  GROUP BY organization_id, status, ageing_bucket, currency;


--
-- Name: V_FINANCE_REVENUE_BY_PERIOD; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public."V_FINANCE_REVENUE_BY_PERIOD" AS
 SELECT organization_id,
    branch_id,
    currency,
    period_start,
    sum(
        CASE
            WHEN (entry_type = 'payment'::text) THEN 1
            ELSE 0
        END) AS payment_count,
    sum(signed_amount) AS revenue_amount
   FROM ( SELECT p.organization_id,
            p.branch_id,
            i.currency,
            (p.payment_date)::date AS period_start,
            'payment'::text AS entry_type,
            p.amount AS signed_amount
           FROM (public."FINANCE_PAYMENTS" p
             JOIN public."FINANCE_INVOICES" i ON (((i.id = p.invoice_id) AND (i.organization_id = p.organization_id))))
          WHERE ((p.status)::text = 'succeeded'::text)
        UNION ALL
         SELECT r.organization_id,
            pay.branch_id,
            i.currency,
            (r.refund_date)::date AS period_start,
            'refund'::text AS entry_type,
            (- r.amount) AS signed_amount
           FROM ((public."FINANCE_REFUNDS" r
             JOIN public."FINANCE_PAYMENTS" pay ON (((pay.id = r.payment_id) AND (pay.organization_id = r.organization_id))))
             JOIN public."FINANCE_INVOICES" i ON (((i.id = pay.invoice_id) AND (i.organization_id = pay.organization_id))))
          WHERE ((r.status)::text = 'succeeded'::text)) e
  GROUP BY organization_id, branch_id, currency, period_start;


--
-- Name: WORKOUTS_EXERCISES; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."WORKOUTS_EXERCISES" (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    name character varying(255) NOT NULL,
    description text,
    category character varying(50),
    muscle_group character varying(100),
    equipment_needed character varying(100),
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: WORKOUTS_WORKOUT_PLAN_ASSIGNMENTS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."WORKOUTS_WORKOUT_PLAN_ASSIGNMENTS" (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    member_id uuid NOT NULL,
    template_id uuid NOT NULL,
    assigned_by character varying(100) NOT NULL,
    assigned_at timestamp with time zone DEFAULT now() NOT NULL,
    start_date date NOT NULL,
    end_date date,
    status character varying(20) DEFAULT 'active'::character varying NOT NULL,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: WORKOUTS_WORKOUT_SESSIONS; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."WORKOUTS_WORKOUT_SESSIONS" (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    member_id uuid NOT NULL,
    template_id uuid,
    assignment_id uuid,
    session_date date NOT NULL,
    started_at timestamp with time zone,
    completed_at timestamp with time zone,
    duration_minutes integer,
    notes text,
    mood integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: WORKOUTS_WORKOUT_SESSION_EXERCISES; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."WORKOUTS_WORKOUT_SESSION_EXERCISES" (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    session_id uuid NOT NULL,
    exercise_id uuid NOT NULL,
    sets_completed integer,
    reps_completed integer,
    weight_used numeric(8,2),
    rpe integer,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: WORKOUTS_WORKOUT_TEMPLATES; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."WORKOUTS_WORKOUT_TEMPLATES" (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    name character varying(255) NOT NULL,
    description text,
    difficulty_level character varying(50),
    estimated_duration_minutes integer,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: WORKOUTS_WORKOUT_TEMPLATE_EXERCISES; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."WORKOUTS_WORKOUT_TEMPLATE_EXERCISES" (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    template_id uuid NOT NULL,
    exercise_id uuid NOT NULL,
    sets integer,
    reps integer,
    weight_template numeric(8,2),
    rest_seconds integer,
    sort_order integer NOT NULL,
    day_of_week integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: typeorm_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.typeorm_migrations (
    id integer NOT NULL,
    "timestamp" bigint NOT NULL,
    name character varying NOT NULL
);


--
-- Name: typeorm_migrations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.typeorm_migrations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: typeorm_migrations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.typeorm_migrations_id_seq OWNED BY public.typeorm_migrations.id;


--
-- Name: inbox; Type: TABLE; Schema: shared; Owner: -
--

CREATE TABLE shared.inbox (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "correlationId" character varying(255) NOT NULL,
    "eventType" character varying(100) NOT NULL,
    payload text NOT NULL,
    "receivedAt" timestamp without time zone DEFAULT now() NOT NULL,
    handled boolean DEFAULT false NOT NULL
);


--
-- Name: outbox; Type: TABLE; Schema: shared; Owner: -
--

CREATE TABLE shared.outbox (
    id uuid DEFAULT public.uuid_generate_v4() NOT NULL,
    "eventType" character varying(100) NOT NULL,
    payload text NOT NULL,
    "correlationId" character varying(255) NOT NULL,
    "createdAt" timestamp without time zone DEFAULT now() NOT NULL,
    processed boolean DEFAULT false NOT NULL,
    attempts integer DEFAULT 0 NOT NULL,
    "lockedAt" timestamp without time zone,
    "lockedBy" character varying(100),
    "deadLettered" boolean DEFAULT false NOT NULL
);


--
-- Name: typeorm_migrations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.typeorm_migrations ALTER COLUMN id SET DEFAULT nextval('public.typeorm_migrations_id_seq'::regclass);


--
-- Name: FINANCE_INVOICES CHK_finance_invoices_currency_format; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public."FINANCE_INVOICES"
    ADD CONSTRAINT "CHK_finance_invoices_currency_format" CHECK (((currency IS NULL) OR ((currency)::text ~ '^[A-Z]{3}$'::text))) NOT VALID;


--
-- Name: TENANCY_ORGANIZATIONS CHK_tenancy_organizations_currency_format; Type: CHECK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public."TENANCY_ORGANIZATIONS"
    ADD CONSTRAINT "CHK_tenancy_organizations_currency_format" CHECK (((currency)::text ~ '^[A-Z]{3}$'::text)) NOT VALID;


--
-- Name: DIET_DIET_PLANS DIET_DIET_PLANS_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."DIET_DIET_PLANS"
    ADD CONSTRAINT "DIET_DIET_PLANS_pkey" PRIMARY KEY (id);


--
-- Name: DIET_DIET_PLAN_ASSIGNMENTS DIET_DIET_PLAN_ASSIGNMENTS_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."DIET_DIET_PLAN_ASSIGNMENTS"
    ADD CONSTRAINT "DIET_DIET_PLAN_ASSIGNMENTS_pkey" PRIMARY KEY (id);


--
-- Name: DIET_MEAL_TEMPLATES DIET_MEAL_TEMPLATES_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."DIET_MEAL_TEMPLATES"
    ADD CONSTRAINT "DIET_MEAL_TEMPLATES_pkey" PRIMARY KEY (id);


--
-- Name: DIET_NUTRITION_LOGS DIET_NUTRITION_LOGS_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."DIET_NUTRITION_LOGS"
    ADD CONSTRAINT "DIET_NUTRITION_LOGS_pkey" PRIMARY KEY (id);


--
-- Name: FINANCE_PAYMENT_DISPATCH_ATTEMPTS FINANCE_PAYMENT_DISPATCH_ATTEMPTS_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_PAYMENT_DISPATCH_ATTEMPTS"
    ADD CONSTRAINT "FINANCE_PAYMENT_DISPATCH_ATTEMPTS_pkey" PRIMARY KEY (id);


--
-- Name: FINANCE_PAYMENT_PROVIDER_OBSERVATIONS FINANCE_PAYMENT_PROVIDER_OBSERVATIONS_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_PAYMENT_PROVIDER_OBSERVATIONS"
    ADD CONSTRAINT "FINANCE_PAYMENT_PROVIDER_OBSERVATIONS_pkey" PRIMARY KEY (id);


--
-- Name: FINANCE_PAYMENT_PROVIDER_OPERATIONS FINANCE_PAYMENT_PROVIDER_OPERATIONS_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_PAYMENT_PROVIDER_OPERATIONS"
    ADD CONSTRAINT "FINANCE_PAYMENT_PROVIDER_OPERATIONS_pkey" PRIMARY KEY (id);


--
-- Name: FINANCE_RENEWAL_RECONCILIATION_OBSERVATIONS FINANCE_RENEWAL_RECONCILIATION_OBSERVATIONS_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_RENEWAL_RECONCILIATION_OBSERVATIONS"
    ADD CONSTRAINT "FINANCE_RENEWAL_RECONCILIATION_OBSERVATIONS_pkey" PRIMARY KEY (organization_id, payment_id);


--
-- Name: FINANCE_SETTLEMENT_DISCREPANCIES FINANCE_SETTLEMENT_DISCREPANCIES_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_SETTLEMENT_DISCREPANCIES"
    ADD CONSTRAINT "FINANCE_SETTLEMENT_DISCREPANCIES_pkey" PRIMARY KEY (id);


--
-- Name: FINANCE_SETTLEMENT_DISCREPANCY_JOURNAL FINANCE_SETTLEMENT_DISCREPANCY_JOURNAL_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_SETTLEMENT_DISCREPANCY_JOURNAL"
    ADD CONSTRAINT "FINANCE_SETTLEMENT_DISCREPANCY_JOURNAL_pkey" PRIMARY KEY (id);


--
-- Name: LOYALTY_ACCOUNTS LOYALTY_ACCOUNTS_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LOYALTY_ACCOUNTS"
    ADD CONSTRAINT "LOYALTY_ACCOUNTS_pkey" PRIMARY KEY (id);


--
-- Name: LOYALTY_ACTIVITY_RECEIPTS LOYALTY_ACTIVITY_RECEIPTS_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LOYALTY_ACTIVITY_RECEIPTS"
    ADD CONSTRAINT "LOYALTY_ACTIVITY_RECEIPTS_pkey" PRIMARY KEY (organization_id, source_event_id);


--
-- Name: LOYALTY_ACTIVITY_RECEIPTS LOYALTY_ACTIVITY_RECEIPTS_transaction_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LOYALTY_ACTIVITY_RECEIPTS"
    ADD CONSTRAINT "LOYALTY_ACTIVITY_RECEIPTS_transaction_id_key" UNIQUE (transaction_id);


--
-- Name: LOYALTY_DELIVERY_IDENTITIES LOYALTY_DELIVERY_IDENTITIES_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LOYALTY_DELIVERY_IDENTITIES"
    ADD CONSTRAINT "LOYALTY_DELIVERY_IDENTITIES_pkey" PRIMARY KEY (organization_id, envelope_id);


--
-- Name: LOYALTY_REWARDS LOYALTY_REWARDS_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LOYALTY_REWARDS"
    ADD CONSTRAINT "LOYALTY_REWARDS_pkey" PRIMARY KEY (id);


--
-- Name: LOYALTY_RULES LOYALTY_RULES_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LOYALTY_RULES"
    ADD CONSTRAINT "LOYALTY_RULES_pkey" PRIMARY KEY (id);


--
-- Name: LOYALTY_TRANSACTIONS LOYALTY_TRANSACTIONS_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LOYALTY_TRANSACTIONS"
    ADD CONSTRAINT "LOYALTY_TRANSACTIONS_pkey" PRIMARY KEY (id);


--
-- Name: MEMBERS_MEMBER_PROFILES PK_26d64b542400c24dd0ed148c961; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MEMBERS_MEMBER_PROFILES"
    ADD CONSTRAINT "PK_26d64b542400c24dd0ed148c961" PRIMARY KEY (id);


--
-- Name: MEMBERS_MEMBERS PK_3eba9d5cc17b939f2f7a2d861f7; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MEMBERS_MEMBERS"
    ADD CONSTRAINT "PK_3eba9d5cc17b939f2f7a2d861f7" PRIMARY KEY (id);


--
-- Name: MEMBERS_LOCAL_ID_COUNTERS PK_59fc910df78fedd3e3b96fb5f25; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MEMBERS_LOCAL_ID_COUNTERS"
    ADD CONSTRAINT "PK_59fc910df78fedd3e3b96fb5f25" PRIMARY KEY (id);


--
-- Name: IDENTITY_USERS PK_5b0db5ab78aca60c44a8e7eb93a; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."IDENTITY_USERS"
    ADD CONSTRAINT "PK_5b0db5ab78aca60c44a8e7eb93a" PRIMARY KEY (id);


--
-- Name: IDENTITY_ROLE_PERMISSIONS PK_85e0de9810d6a7003fb5787ff88; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."IDENTITY_ROLE_PERMISSIONS"
    ADD CONSTRAINT "PK_85e0de9810d6a7003fb5787ff88" PRIMARY KEY (id);


--
-- Name: IDENTITY_USER_ORGANIZATIONS PK_90df1a7476ae1a885749256dddf; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."IDENTITY_USER_ORGANIZATIONS"
    ADD CONSTRAINT "PK_90df1a7476ae1a885749256dddf" PRIMARY KEY (id);


--
-- Name: IDENTITY_AUTH_TOKENS PK_965c6538f5e92e63f0ad5eef462; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."IDENTITY_AUTH_TOKENS"
    ADD CONSTRAINT "PK_965c6538f5e92e63f0ad5eef462" PRIMARY KEY (id);


--
-- Name: MEMBERS_MEMBER_IDENTIFIERS PK_98edc4428b41278bd33dbe4fbbf; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MEMBERS_MEMBER_IDENTIFIERS"
    ADD CONSTRAINT "PK_98edc4428b41278bd33dbe4fbbf" PRIMARY KEY (id);


--
-- Name: AI_AUDIT_EVENTS PK_ai_audit_events; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AI_AUDIT_EVENTS"
    ADD CONSTRAINT "PK_ai_audit_events" PRIMARY KEY (id);


--
-- Name: AI_USAGE PK_ai_usage; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AI_USAGE"
    ADD CONSTRAINT "PK_ai_usage" PRIMARY KEY (id);


--
-- Name: ATTENDANCE_ACCESS_DECISIONS PK_attendance_access_decisions; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ATTENDANCE_ACCESS_DECISIONS"
    ADD CONSTRAINT "PK_attendance_access_decisions" PRIMARY KEY (id);


--
-- Name: ATTENDANCE_ATTENDANCE_EVENTS PK_attendance_events; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ATTENDANCE_ATTENDANCE_EVENTS"
    ADD CONSTRAINT "PK_attendance_events" PRIMARY KEY (id);


--
-- Name: ATTENDANCE_ATTENDANCE_RECORDS PK_attendance_records; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ATTENDANCE_ATTENDANCE_RECORDS"
    ADD CONSTRAINT "PK_attendance_records" PRIMARY KEY (id);


--
-- Name: TENANCY_ORGANIZATIONS PK_b18bd4ff22abe14915f842b2336; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TENANCY_ORGANIZATIONS"
    ADD CONSTRAINT "PK_b18bd4ff22abe14915f842b2336" PRIMARY KEY (id);


--
-- Name: IDENTITY_USER_ROLES PK_b599f9dc0993c0844531181a634; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."IDENTITY_USER_ROLES"
    ADD CONSTRAINT "PK_b599f9dc0993c0844531181a634" PRIMARY KEY (id);


--
-- Name: typeorm_migrations PK_bb2f075707dd300ba86d0208923; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.typeorm_migrations
    ADD CONSTRAINT "PK_bb2f075707dd300ba86d0208923" PRIMARY KEY (id);


--
-- Name: IDENTITY_PERMISSIONS PK_bc71d8701d432bdafc47c3c86c0; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."IDENTITY_PERMISSIONS"
    ADD CONSTRAINT "PK_bc71d8701d432bdafc47c3c86c0" PRIMARY KEY (id);


--
-- Name: TENANCY_BRANCHES PK_bdafdfad343652e34285188c42c; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TENANCY_BRANCHES"
    ADD CONSTRAINT "PK_bdafdfad343652e34285188c42c" PRIMARY KEY (id);


--
-- Name: TENANCY_BRANCH_SETTINGS PK_branch_settings; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TENANCY_BRANCH_SETTINGS"
    ADD CONSTRAINT "PK_branch_settings" PRIMARY KEY (id);


--
-- Name: TENANCY_BRANCH_SETTINGS_HISTORY PK_branch_settings_history; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TENANCY_BRANCH_SETTINGS_HISTORY"
    ADD CONSTRAINT "PK_branch_settings_history" PRIMARY KEY (id);


--
-- Name: CRM_LEAD_ACTIVITIES PK_crm_activities; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CRM_LEAD_ACTIVITIES"
    ADD CONSTRAINT "PK_crm_activities" PRIMARY KEY (id);


--
-- Name: CRM_CONVERSIONS PK_crm_conversions; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CRM_CONVERSIONS"
    ADD CONSTRAINT "PK_crm_conversions" PRIMARY KEY (id);


--
-- Name: CRM_FOLLOW_UPS PK_crm_follow_ups; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CRM_FOLLOW_UPS"
    ADD CONSTRAINT "PK_crm_follow_ups" PRIMARY KEY (id);


--
-- Name: CRM_LEADS PK_crm_leads; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CRM_LEADS"
    ADD CONSTRAINT "PK_crm_leads" PRIMARY KEY (id);


--
-- Name: CRM_SLA_BREACHES PK_crm_sla_breaches; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CRM_SLA_BREACHES"
    ADD CONSTRAINT "PK_crm_sla_breaches" PRIMARY KEY (id);


--
-- Name: CRM_SLA_POLICIES PK_crm_sla_policies; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CRM_SLA_POLICIES"
    ADD CONSTRAINT "PK_crm_sla_policies" PRIMARY KEY (id);


--
-- Name: CRM_LEAD_SOURCES PK_crm_sources; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CRM_LEAD_SOURCES"
    ADD CONSTRAINT "PK_crm_sources" PRIMARY KEY (id);


--
-- Name: CRM_LEAD_STAGES PK_crm_stages; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CRM_LEAD_STAGES"
    ADD CONSTRAINT "PK_crm_stages" PRIMARY KEY (id);


--
-- Name: IDENTITY_ROLES PK_e11f7908134aee7c55ae987ea54; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."IDENTITY_ROLES"
    ADD CONSTRAINT "PK_e11f7908134aee7c55ae987ea54" PRIMARY KEY (id);


--
-- Name: IDENTITY_MFA_SECRETS PK_e62210940608210d29a58151736; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."IDENTITY_MFA_SECRETS"
    ADD CONSTRAINT "PK_e62210940608210d29a58151736" PRIMARY KEY (id);


--
-- Name: TENANCY_TENANT_SETTINGS PK_ef189a96772fbcb01ce9f524689; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TENANCY_TENANT_SETTINGS"
    ADD CONSTRAINT "PK_ef189a96772fbcb01ce9f524689" PRIMARY KEY (id);


--
-- Name: FINANCE_CREDIT_NOTES PK_finance_credit_notes; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_CREDIT_NOTES"
    ADD CONSTRAINT "PK_finance_credit_notes" PRIMARY KEY (id);


--
-- Name: FINANCE_DUNNING_ATTEMPTS PK_finance_dunning_attempts; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_DUNNING_ATTEMPTS"
    ADD CONSTRAINT "PK_finance_dunning_attempts" PRIMARY KEY (id);


--
-- Name: FINANCE_INVOICE_DISCOUNTS PK_finance_invoice_discounts; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_INVOICE_DISCOUNTS"
    ADD CONSTRAINT "PK_finance_invoice_discounts" PRIMARY KEY (id);


--
-- Name: FINANCE_INVOICE_ITEMS PK_finance_invoice_items; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_INVOICE_ITEMS"
    ADD CONSTRAINT "PK_finance_invoice_items" PRIMARY KEY (id);


--
-- Name: FINANCE_INVOICE_NUMBER_COUNTERS PK_finance_invoice_number_counters; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_INVOICE_NUMBER_COUNTERS"
    ADD CONSTRAINT "PK_finance_invoice_number_counters" PRIMARY KEY (id);


--
-- Name: FINANCE_INVOICES PK_finance_invoices; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_INVOICES"
    ADD CONSTRAINT "PK_finance_invoices" PRIMARY KEY (id);


--
-- Name: FINANCE_PAYMENT_METHODS PK_finance_payment_methods; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_PAYMENT_METHODS"
    ADD CONSTRAINT "PK_finance_payment_methods" PRIMARY KEY (id);


--
-- Name: FINANCE_PAYMENTS PK_finance_payments; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_PAYMENTS"
    ADD CONSTRAINT "PK_finance_payments" PRIMARY KEY (id);


--
-- Name: FINANCE_REFUNDS PK_finance_refunds; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_REFUNDS"
    ADD CONSTRAINT "PK_finance_refunds" PRIMARY KEY (id);


--
-- Name: FINANCE_TAX_LINES PK_finance_tax_lines; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_TAX_LINES"
    ADD CONSTRAINT "PK_finance_tax_lines" PRIMARY KEY (id);


--
-- Name: FINANCE_TAX_RATES PK_finance_tax_rates; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_TAX_RATES"
    ADD CONSTRAINT "PK_finance_tax_rates" PRIMARY KEY (id);


--
-- Name: FINANCE_WEBHOOK_EVENTS PK_finance_webhook_events; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_WEBHOOK_EVENTS"
    ADD CONSTRAINT "PK_finance_webhook_events" PRIMARY KEY (id);


--
-- Name: INVENTORY_ITEMS PK_inventory_items; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."INVENTORY_ITEMS"
    ADD CONSTRAINT "PK_inventory_items" PRIMARY KEY (id);


--
-- Name: INVENTORY_LOTS PK_inventory_lots; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."INVENTORY_LOTS"
    ADD CONSTRAINT "PK_inventory_lots" PRIMARY KEY (id);


--
-- Name: INVENTORY_PURCHASE_ORDER_ITEMS PK_inventory_po_items; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."INVENTORY_PURCHASE_ORDER_ITEMS"
    ADD CONSTRAINT "PK_inventory_po_items" PRIMARY KEY (id);


--
-- Name: INVENTORY_PURCHASE_ORDERS PK_inventory_pos; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."INVENTORY_PURCHASE_ORDERS"
    ADD CONSTRAINT "PK_inventory_pos" PRIMARY KEY (id);


--
-- Name: INVENTORY_SUPPLIERS PK_inventory_suppliers; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."INVENTORY_SUPPLIERS"
    ADD CONSTRAINT "PK_inventory_suppliers" PRIMARY KEY (id);


--
-- Name: INVENTORY_TRANSACTIONS PK_inventory_transactions; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."INVENTORY_TRANSACTIONS"
    ADD CONSTRAINT "PK_inventory_transactions" PRIMARY KEY (id);


--
-- Name: MEMBERS_MEMBER_CONSENTS PK_member_consents; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MEMBERS_MEMBER_CONSENTS"
    ADD CONSTRAINT "PK_member_consents" PRIMARY KEY (id);


--
-- Name: MEMBERS_MEMBER_DOCUMENTS PK_member_documents; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MEMBERS_MEMBER_DOCUMENTS"
    ADD CONSTRAINT "PK_member_documents" PRIMARY KEY (id);


--
-- Name: MEMBERS_MEMBER_MEASUREMENTS PK_member_measurements; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MEMBERS_MEMBER_MEASUREMENTS"
    ADD CONSTRAINT "PK_member_measurements" PRIMARY KEY (id);


--
-- Name: MEMBERSHIP_MEMBERSHIP_DISCOUNTS PK_membership_discounts; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MEMBERSHIP_MEMBERSHIP_DISCOUNTS"
    ADD CONSTRAINT "PK_membership_discounts" PRIMARY KEY (id);


--
-- Name: MEMBERSHIPS_MEMBERSHIP_HISTORY PK_membership_history; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MEMBERSHIPS_MEMBERSHIP_HISTORY"
    ADD CONSTRAINT "PK_membership_history" PRIMARY KEY (id);


--
-- Name: MEMBERSHIPS_MEMBERSHIP_PLANS PK_membership_plans; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MEMBERSHIPS_MEMBERSHIP_PLANS"
    ADD CONSTRAINT "PK_membership_plans" PRIMARY KEY (id);


--
-- Name: MEMBERSHIPS_MEMBERSHIPS PK_memberships; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MEMBERSHIPS_MEMBERSHIPS"
    ADD CONSTRAINT "PK_memberships" PRIMARY KEY (id);


--
-- Name: PT_COMMISSION_PAYOUT_ITEMS PK_pt_commission_payout_items; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PT_COMMISSION_PAYOUT_ITEMS"
    ADD CONSTRAINT "PK_pt_commission_payout_items" PRIMARY KEY (id);


--
-- Name: PT_COMMISSION_PAYOUT_RUNS PK_pt_commission_payout_runs; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PT_COMMISSION_PAYOUT_RUNS"
    ADD CONSTRAINT "PK_pt_commission_payout_runs" PRIMARY KEY (id);


--
-- Name: PT_PT_ENROLLMENTS PK_pt_enrollments; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PT_PT_ENROLLMENTS"
    ADD CONSTRAINT "PK_pt_enrollments" PRIMARY KEY (id);


--
-- Name: PT_PACKAGES PK_pt_packages; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PT_PACKAGES"
    ADD CONSTRAINT "PK_pt_packages" PRIMARY KEY (id);


--
-- Name: PT_PT_SESSIONS PK_pt_sessions; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PT_PT_SESSIONS"
    ADD CONSTRAINT "PK_pt_sessions" PRIMARY KEY (id);


--
-- Name: PT_TRAINER_COMMISSIONS PK_pt_trainer_commissions; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PT_TRAINER_COMMISSIONS"
    ADD CONSTRAINT "PK_pt_trainer_commissions" PRIMARY KEY (id);


--
-- Name: PT_TRAINERS PK_pt_trainers; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PT_TRAINERS"
    ADD CONSTRAINT "PK_pt_trainers" PRIMARY KEY (id);


--
-- Name: IDENTITY_USER_ORGANIZATIONS UQ_0b49357136163bbe37c68015512; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."IDENTITY_USER_ORGANIZATIONS"
    ADD CONSTRAINT "UQ_0b49357136163bbe37c68015512" UNIQUE (user_id, organization_id);


--
-- Name: FINANCE_PAYMENT_DISPATCH_ATTEMPTS UQ_c1b_attempt_generation; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_PAYMENT_DISPATCH_ATTEMPTS"
    ADD CONSTRAINT "UQ_c1b_attempt_generation" UNIQUE (organization_id, provider_operation_id, ownership_generation);


--
-- Name: FINANCE_PAYMENT_DISPATCH_ATTEMPTS UQ_c1b_attempt_org_operation; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_PAYMENT_DISPATCH_ATTEMPTS"
    ADD CONSTRAINT "UQ_c1b_attempt_org_operation" UNIQUE (organization_id, provider_operation_id, id);


--
-- Name: FINANCE_PAYMENT_PROVIDER_OPERATIONS UQ_c1b_operation_org; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_PAYMENT_PROVIDER_OPERATIONS"
    ADD CONSTRAINT "UQ_c1b_operation_org" UNIQUE (organization_id, id);


--
-- Name: FINANCE_PAYMENT_PROVIDER_OPERATIONS UQ_c1b_operation_payment; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_PAYMENT_PROVIDER_OPERATIONS"
    ADD CONSTRAINT "UQ_c1b_operation_payment" UNIQUE (organization_id, payment_id);


--
-- Name: FINANCE_PAYMENT_PROVIDER_OPERATIONS UQ_c1b_provider_operation; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_PAYMENT_PROVIDER_OPERATIONS"
    ADD CONSTRAINT "UQ_c1b_provider_operation" UNIQUE (provider_account_id, provider_environment, provider_key);


--
-- Name: FINANCE_PAYMENTS UQ_finance_payments_org_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_PAYMENTS"
    ADD CONSTRAINT "UQ_finance_payments_org_id" UNIQUE (organization_id, id);


--
-- Name: INVENTORY_ITEMS UQ_inventory_items_org_branch_sku; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."INVENTORY_ITEMS"
    ADD CONSTRAINT "UQ_inventory_items_org_branch_sku" UNIQUE (organization_id, branch_id, sku);


--
-- Name: INVENTORY_PURCHASE_ORDER_ITEMS UQ_inventory_po_item; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."INVENTORY_PURCHASE_ORDER_ITEMS"
    ADD CONSTRAINT "UQ_inventory_po_item" UNIQUE (po_id, inventory_item_id);


--
-- Name: FINANCE_SETTLEMENT_DISCREPANCIES UQ_settlement_discrepancy_operation; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_SETTLEMENT_DISCREPANCIES"
    ADD CONSTRAINT "UQ_settlement_discrepancy_operation" UNIQUE (organization_id, provider_operation_id);


--
-- Name: FINANCE_SETTLEMENT_DISCREPANCIES UQ_settlement_discrepancy_scope; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_SETTLEMENT_DISCREPANCIES"
    ADD CONSTRAINT "UQ_settlement_discrepancy_scope" UNIQUE (organization_id, id);


--
-- Name: FINANCE_SETTLEMENT_DISCREPANCY_JOURNAL UQ_settlement_journal_entry; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_SETTLEMENT_DISCREPANCY_JOURNAL"
    ADD CONSTRAINT "UQ_settlement_journal_entry" UNIQUE (organization_id, discrepancy_id, kind, entry_key);


--
-- Name: FINANCE_SETTLEMENT_DISCREPANCY_JOURNAL UQ_settlement_journal_scope; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_SETTLEMENT_DISCREPANCY_JOURNAL"
    ADD CONSTRAINT "UQ_settlement_journal_scope" UNIQUE (organization_id, discrepancy_id, id);


--
-- Name: WORKOUTS_EXERCISES WORKOUTS_EXERCISES_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WORKOUTS_EXERCISES"
    ADD CONSTRAINT "WORKOUTS_EXERCISES_pkey" PRIMARY KEY (id);


--
-- Name: WORKOUTS_WORKOUT_PLAN_ASSIGNMENTS WORKOUTS_WORKOUT_PLAN_ASSIGNMENTS_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WORKOUTS_WORKOUT_PLAN_ASSIGNMENTS"
    ADD CONSTRAINT "WORKOUTS_WORKOUT_PLAN_ASSIGNMENTS_pkey" PRIMARY KEY (id);


--
-- Name: WORKOUTS_WORKOUT_SESSIONS WORKOUTS_WORKOUT_SESSIONS_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WORKOUTS_WORKOUT_SESSIONS"
    ADD CONSTRAINT "WORKOUTS_WORKOUT_SESSIONS_pkey" PRIMARY KEY (id);


--
-- Name: WORKOUTS_WORKOUT_SESSION_EXERCISES WORKOUTS_WORKOUT_SESSION_EXERCISES_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WORKOUTS_WORKOUT_SESSION_EXERCISES"
    ADD CONSTRAINT "WORKOUTS_WORKOUT_SESSION_EXERCISES_pkey" PRIMARY KEY (id);


--
-- Name: WORKOUTS_WORKOUT_TEMPLATES WORKOUTS_WORKOUT_TEMPLATES_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WORKOUTS_WORKOUT_TEMPLATES"
    ADD CONSTRAINT "WORKOUTS_WORKOUT_TEMPLATES_pkey" PRIMARY KEY (id);


--
-- Name: WORKOUTS_WORKOUT_TEMPLATE_EXERCISES WORKOUTS_WORKOUT_TEMPLATE_EXERCISES_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WORKOUTS_WORKOUT_TEMPLATE_EXERCISES"
    ADD CONSTRAINT "WORKOUTS_WORKOUT_TEMPLATE_EXERCISES_pkey" PRIMARY KEY (id);


--
-- Name: outbox PK_340ab539f309f03bdaa14aa7649; Type: CONSTRAINT; Schema: shared; Owner: -
--

ALTER TABLE ONLY shared.outbox
    ADD CONSTRAINT "PK_340ab539f309f03bdaa14aa7649" PRIMARY KEY (id);


--
-- Name: inbox PK_ab7abc299fab4bb4f965549c819; Type: CONSTRAINT; Schema: shared; Owner: -
--

ALTER TABLE ONLY shared.inbox
    ADD CONSTRAINT "PK_ab7abc299fab4bb4f965549c819" PRIMARY KEY (id);


--
-- Name: inbox UQ_16c738a86c71b31fab5aa367ae7; Type: CONSTRAINT; Schema: shared; Owner: -
--

ALTER TABLE ONLY shared.inbox
    ADD CONSTRAINT "UQ_16c738a86c71b31fab5aa367ae7" UNIQUE ("correlationId");


--
-- Name: IDX_09d17ce95903c09550d4f6c9d8; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_09d17ce95903c09550d4f6c9d8" ON public."TENANCY_BRANCHES" USING btree (is_active);


--
-- Name: IDX_63fc5ffffaa664a193e4be8242; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_63fc5ffffaa664a193e4be8242" ON public."MEMBERS_MEMBERS" USING btree (organization_id, local_id);


--
-- Name: IDX_6ced60bd3a15e0b0d9a0c1d251; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_6ced60bd3a15e0b0d9a0c1d251" ON public."IDENTITY_USER_ORGANIZATIONS" USING btree (organization_id);


--
-- Name: IDX_71287c17503bd4e319dd185198; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_71287c17503bd4e319dd185198" ON public."TENANCY_ORGANIZATIONS" USING btree (name);


--
-- Name: IDX_734d2bbcba20b82f66b159c38b; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_734d2bbcba20b82f66b159c38b" ON public."TENANCY_ORGANIZATIONS" USING btree (is_active);


--
-- Name: IDX_8ca9bb13ada839c1f4355f82b6; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_8ca9bb13ada839c1f4355f82b6" ON public."IDENTITY_USER_ORGANIZATIONS" USING btree (user_id);


--
-- Name: IDX_8e0acdbba389a6c10fcadd4a1f; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_8e0acdbba389a6c10fcadd4a1f" ON public."TENANCY_BRANCHES" USING btree (name);


--
-- Name: IDX_DIET_ASSIGNMENTS_ORG_MEMBER_STATUS; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_DIET_ASSIGNMENTS_ORG_MEMBER_STATUS" ON public."DIET_DIET_PLAN_ASSIGNMENTS" USING btree (organization_id, member_id, status);


--
-- Name: IDX_DIET_ASSIGNMENTS_ORG_PLAN; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_DIET_ASSIGNMENTS_ORG_PLAN" ON public."DIET_DIET_PLAN_ASSIGNMENTS" USING btree (organization_id, diet_plan_id);


--
-- Name: IDX_DIET_MEAL_TEMPLATES_ORG_NAME; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_DIET_MEAL_TEMPLATES_ORG_NAME" ON public."DIET_MEAL_TEMPLATES" USING btree (organization_id, name);


--
-- Name: IDX_DIET_MEAL_TEMPLATES_PLAN; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_DIET_MEAL_TEMPLATES_PLAN" ON public."DIET_MEAL_TEMPLATES" USING btree (diet_plan_id);


--
-- Name: IDX_DIET_NUTRITION_LOGS_ORG_MEMBER_DATE; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_DIET_NUTRITION_LOGS_ORG_MEMBER_DATE" ON public."DIET_NUTRITION_LOGS" USING btree (organization_id, member_id, log_date);


--
-- Name: IDX_DIET_NUTRITION_LOGS_TEMPLATE; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_DIET_NUTRITION_LOGS_TEMPLATE" ON public."DIET_NUTRITION_LOGS" USING btree (meal_template_id);


--
-- Name: IDX_DIET_PLANS_ORG_NAME; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_DIET_PLANS_ORG_NAME" ON public."DIET_DIET_PLANS" USING btree (organization_id, name);


--
-- Name: IDX_LOYALTY_ACCOUNTS_MEMBER; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_LOYALTY_ACCOUNTS_MEMBER" ON public."LOYALTY_ACCOUNTS" USING btree (member_id);


--
-- Name: IDX_LOYALTY_ACCOUNTS_ORG; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_LOYALTY_ACCOUNTS_ORG" ON public."LOYALTY_ACCOUNTS" USING btree (organization_id);


--
-- Name: IDX_LOYALTY_ACCOUNTS_ORG_MEMBER; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_LOYALTY_ACCOUNTS_ORG_MEMBER" ON public."LOYALTY_ACCOUNTS" USING btree (organization_id, member_id);


--
-- Name: IDX_LOYALTY_REWARDS_ORG_ACTIVE; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_LOYALTY_REWARDS_ORG_ACTIVE" ON public."LOYALTY_REWARDS" USING btree (organization_id, is_active);


--
-- Name: IDX_LOYALTY_RULES_ORG_TRIGGER; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_LOYALTY_RULES_ORG_TRIGGER" ON public."LOYALTY_RULES" USING btree (organization_id, trigger_event, is_active);


--
-- Name: IDX_LOYALTY_TRANSACTIONS_ACCOUNT_CREATED; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_LOYALTY_TRANSACTIONS_ACCOUNT_CREATED" ON public."LOYALTY_TRANSACTIONS" USING btree (account_id, created_at);


--
-- Name: IDX_LOYALTY_TRANSACTIONS_ACCOUNT_EXPIRES; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_LOYALTY_TRANSACTIONS_ACCOUNT_EXPIRES" ON public."LOYALTY_TRANSACTIONS" USING btree (account_id, expires_at);


--
-- Name: IDX_LOYALTY_TRANSACTIONS_EXPIRES_REMAINING; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_LOYALTY_TRANSACTIONS_EXPIRES_REMAINING" ON public."LOYALTY_TRANSACTIONS" USING btree (expires_at, remaining_points);


--
-- Name: IDX_WORKOUTS_ASSIGNMENTS_ORG_MEMBER_STATUS; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_WORKOUTS_ASSIGNMENTS_ORG_MEMBER_STATUS" ON public."WORKOUTS_WORKOUT_PLAN_ASSIGNMENTS" USING btree (organization_id, member_id, status);


--
-- Name: IDX_WORKOUTS_ASSIGNMENTS_ORG_TEMPLATE; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_WORKOUTS_ASSIGNMENTS_ORG_TEMPLATE" ON public."WORKOUTS_WORKOUT_PLAN_ASSIGNMENTS" USING btree (organization_id, template_id);


--
-- Name: IDX_WORKOUTS_EXERCISES_ORG_NAME; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_WORKOUTS_EXERCISES_ORG_NAME" ON public."WORKOUTS_EXERCISES" USING btree (organization_id, name);


--
-- Name: IDX_WORKOUTS_SESSIONS_ASSIGNMENT; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_WORKOUTS_SESSIONS_ASSIGNMENT" ON public."WORKOUTS_WORKOUT_SESSIONS" USING btree (assignment_id);


--
-- Name: IDX_WORKOUTS_SESSIONS_ORG_MEMBER_DATE; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_WORKOUTS_SESSIONS_ORG_MEMBER_DATE" ON public."WORKOUTS_WORKOUT_SESSIONS" USING btree (organization_id, member_id, session_date);


--
-- Name: IDX_WORKOUTS_SESSION_EXERCISES_SESSION; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_WORKOUTS_SESSION_EXERCISES_SESSION" ON public."WORKOUTS_WORKOUT_SESSION_EXERCISES" USING btree (session_id);


--
-- Name: IDX_WORKOUTS_TEMPLATES_ORG_NAME; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_WORKOUTS_TEMPLATES_ORG_NAME" ON public."WORKOUTS_WORKOUT_TEMPLATES" USING btree (organization_id, name);


--
-- Name: IDX_ai_audit_org_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_ai_audit_org_created_at" ON public."AI_AUDIT_EVENTS" USING btree (organization_id, created_at);


--
-- Name: IDX_ai_audit_organization_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_ai_audit_organization_id" ON public."AI_AUDIT_EVENTS" USING btree (organization_id);


--
-- Name: IDX_ai_audit_request_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_ai_audit_request_type" ON public."AI_AUDIT_EVENTS" USING btree (request_type);


--
-- Name: IDX_ai_audit_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_ai_audit_user_id" ON public."AI_AUDIT_EVENTS" USING btree (user_id);


--
-- Name: IDX_ai_usage_org_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_ai_usage_org_created_at" ON public."AI_USAGE" USING btree (organization_id, created_at);


--
-- Name: IDX_ai_usage_organization_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_ai_usage_organization_id" ON public."AI_USAGE" USING btree (organization_id);


--
-- Name: IDX_ai_usage_request_type_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_ai_usage_request_type_created_at" ON public."AI_USAGE" USING btree (request_type, created_at);


--
-- Name: IDX_ai_usage_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_ai_usage_user_id" ON public."AI_USAGE" USING btree (user_id);


--
-- Name: IDX_attendance_decisions_event; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_attendance_decisions_event" ON public."ATTENDANCE_ACCESS_DECISIONS" USING btree (attendance_event_id);


--
-- Name: IDX_attendance_decisions_granted_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_attendance_decisions_granted_at" ON public."ATTENDANCE_ACCESS_DECISIONS" USING btree (is_granted, decided_at);


--
-- Name: IDX_attendance_events_member_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_attendance_events_member_id" ON public."ATTENDANCE_ATTENDANCE_EVENTS" USING btree (member_id);


--
-- Name: IDX_attendance_events_member_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_attendance_events_member_time" ON public."ATTENDANCE_ATTENDANCE_EVENTS" USING btree (member_id, event_time);


--
-- Name: IDX_attendance_events_org_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_attendance_events_org_time" ON public."ATTENDANCE_ATTENDANCE_EVENTS" USING btree (organization_id, event_time);


--
-- Name: IDX_attendance_events_organization_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_attendance_events_organization_id" ON public."ATTENDANCE_ATTENDANCE_EVENTS" USING btree (organization_id);


--
-- Name: IDX_attendance_member_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_attendance_member_time" ON public."ATTENDANCE_ATTENDANCE_RECORDS" USING btree (member_id, check_in_time);


--
-- Name: IDX_attendance_records_branch_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_attendance_records_branch_time" ON public."ATTENDANCE_ATTENDANCE_RECORDS" USING btree (branch_id, check_in_time);


--
-- Name: IDX_attendance_records_member_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_attendance_records_member_id" ON public."ATTENDANCE_ATTENDANCE_RECORDS" USING btree (member_id);


--
-- Name: IDX_attendance_records_org_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_attendance_records_org_time" ON public."ATTENDANCE_ATTENDANCE_RECORDS" USING btree (organization_id, check_in_time);


--
-- Name: IDX_attendance_records_organization_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_attendance_records_organization_id" ON public."ATTENDANCE_ATTENDANCE_RECORDS" USING btree (organization_id);


--
-- Name: IDX_bdea480a79fb6d23787d354bc5; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_bdea480a79fb6d23787d354bc5" ON public."MEMBERS_MEMBERS" USING btree (global_uuid);


--
-- Name: IDX_branch_settings_branch_org; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_branch_settings_branch_org" ON public."TENANCY_BRANCH_SETTINGS" USING btree (branch_id, organization_id);


--
-- Name: IDX_branch_settings_history_branch_org; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_branch_settings_history_branch_org" ON public."TENANCY_BRANCH_SETTINGS_HISTORY" USING btree (branch_id, organization_id);


--
-- Name: IDX_c1b_observation_operation; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_c1b_observation_operation" ON public."FINANCE_PAYMENT_PROVIDER_OBSERVATIONS" USING btree (organization_id, provider_operation_id);


--
-- Name: IDX_c1b_operation_payment_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_c1b_operation_payment_id" ON public."FINANCE_PAYMENT_PROVIDER_OPERATIONS" USING btree (payment_id);


--
-- Name: IDX_consents_member_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_consents_member_id" ON public."MEMBERS_MEMBER_CONSENTS" USING btree (member_id);


--
-- Name: IDX_consents_org_member_type_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_consents_org_member_type_created" ON public."MEMBERS_MEMBER_CONSENTS" USING btree (organization_id, member_id, consent_type, created_at);


--
-- Name: IDX_crm_activities_org_lead; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_crm_activities_org_lead" ON public."CRM_LEAD_ACTIVITIES" USING btree (organization_id, lead_id, occurred_at);


--
-- Name: IDX_crm_follow_ups_org; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_crm_follow_ups_org" ON public."CRM_FOLLOW_UPS" USING btree (organization_id);


--
-- Name: IDX_crm_follow_ups_org_lead; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_crm_follow_ups_org_lead" ON public."CRM_FOLLOW_UPS" USING btree (organization_id, lead_id);


--
-- Name: IDX_crm_follow_ups_org_sla_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_crm_follow_ups_org_sla_status" ON public."CRM_FOLLOW_UPS" USING btree (organization_id, sla_status);


--
-- Name: IDX_crm_leads_org_branch_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_crm_leads_org_branch_status" ON public."CRM_LEADS" USING btree (organization_id, branch_id, status);


--
-- Name: IDX_crm_sla_breaches_org; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_crm_sla_breaches_org" ON public."CRM_SLA_BREACHES" USING btree (organization_id);


--
-- Name: IDX_crm_sla_breaches_org_lead; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_crm_sla_breaches_org_lead" ON public."CRM_SLA_BREACHES" USING btree (organization_id, lead_id);


--
-- Name: IDX_crm_sla_breaches_subject; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_crm_sla_breaches_subject" ON public."CRM_SLA_BREACHES" USING btree (sla_policy_id, follow_up_id, breach_type);


--
-- Name: IDX_crm_sla_policies_org; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_crm_sla_policies_org" ON public."CRM_SLA_POLICIES" USING btree (organization_id);


--
-- Name: IDX_crm_sla_policies_org_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_crm_sla_policies_org_active" ON public."CRM_SLA_POLICIES" USING btree (organization_id, is_active);


--
-- Name: IDX_crm_sources_org; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_crm_sources_org" ON public."CRM_LEAD_SOURCES" USING btree (organization_id);


--
-- Name: IDX_crm_stages_org_sort; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_crm_stages_org_sort" ON public."CRM_LEAD_STAGES" USING btree (organization_id, sort_order);


--
-- Name: IDX_df4350fcf4ad78e1a23d9e386e; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_df4350fcf4ad78e1a23d9e386e" ON public."MEMBERS_LOCAL_ID_COUNTERS" USING btree (organization_id);


--
-- Name: IDX_documents_member_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_documents_member_id" ON public."MEMBERS_MEMBER_DOCUMENTS" USING btree (member_id);


--
-- Name: IDX_documents_org_member; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_documents_org_member" ON public."MEMBERS_MEMBER_DOCUMENTS" USING btree (organization_id, member_id);


--
-- Name: IDX_finance_credit_notes_invoice_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_credit_notes_invoice_id" ON public."FINANCE_CREDIT_NOTES" USING btree (invoice_id);


--
-- Name: IDX_finance_credit_notes_org_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_credit_notes_org_date" ON public."FINANCE_CREDIT_NOTES" USING btree (organization_id, issued_date);


--
-- Name: IDX_finance_credit_notes_org_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_credit_notes_org_status" ON public."FINANCE_CREDIT_NOTES" USING btree (organization_id, status);


--
-- Name: IDX_finance_credit_notes_organization_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_credit_notes_organization_id" ON public."FINANCE_CREDIT_NOTES" USING btree (organization_id);


--
-- Name: IDX_finance_dunning_org_invoice_event; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_dunning_org_invoice_event" ON public."FINANCE_DUNNING_ATTEMPTS" USING btree (organization_id, invoice_id, event_type);


--
-- Name: IDX_finance_invoice_discounts_invoice_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_invoice_discounts_invoice_id" ON public."FINANCE_INVOICE_DISCOUNTS" USING btree (invoice_id);


--
-- Name: IDX_finance_invoice_discounts_organization_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_invoice_discounts_organization_id" ON public."FINANCE_INVOICE_DISCOUNTS" USING btree (organization_id);


--
-- Name: IDX_finance_invoice_items_organization_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_invoice_items_organization_id" ON public."FINANCE_INVOICE_ITEMS" USING btree (organization_id);


--
-- Name: IDX_finance_invoices_member_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_invoices_member_date" ON public."FINANCE_INVOICES" USING btree (member_id, invoice_date);


--
-- Name: IDX_finance_invoices_member_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_invoices_member_id" ON public."FINANCE_INVOICES" USING btree (member_id);


--
-- Name: IDX_finance_invoices_membership_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_invoices_membership_id" ON public."FINANCE_INVOICES" USING btree (membership_id);


--
-- Name: IDX_finance_invoices_org_member_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_invoices_org_member_status" ON public."FINANCE_INVOICES" USING btree (organization_id, member_id, status);


--
-- Name: IDX_finance_invoices_org_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_invoices_org_status" ON public."FINANCE_INVOICES" USING btree (organization_id, status);


--
-- Name: IDX_finance_invoices_organization_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_invoices_organization_id" ON public."FINANCE_INVOICES" USING btree (organization_id);


--
-- Name: IDX_finance_payment_methods_org_member_default; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_payment_methods_org_member_default" ON public."FINANCE_PAYMENT_METHODS" USING btree (organization_id, member_id, is_default);


--
-- Name: IDX_finance_payments_invoice_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_payments_invoice_id" ON public."FINANCE_PAYMENTS" USING btree (invoice_id);


--
-- Name: IDX_finance_payments_kind_invoice; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_payments_kind_invoice" ON public."FINANCE_PAYMENTS" USING btree (operation_kind, invoice_id);


--
-- Name: IDX_finance_payments_member_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_payments_member_id" ON public."FINANCE_PAYMENTS" USING btree (member_id);


--
-- Name: IDX_finance_payments_org_idempotency; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_payments_org_idempotency" ON public."FINANCE_PAYMENTS" USING btree (organization_id, idempotency_key);


--
-- Name: IDX_finance_payments_org_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_payments_org_status" ON public."FINANCE_PAYMENTS" USING btree (organization_id, status);


--
-- Name: IDX_finance_payments_organization_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_payments_organization_id" ON public."FINANCE_PAYMENTS" USING btree (organization_id);


--
-- Name: IDX_finance_payments_status_retry; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_payments_status_retry" ON public."FINANCE_PAYMENTS" USING btree (status, next_retry_at);


--
-- Name: IDX_finance_refunds_org_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_refunds_org_date" ON public."FINANCE_REFUNDS" USING btree (organization_id, refund_date);


--
-- Name: IDX_finance_refunds_org_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_refunds_org_status" ON public."FINANCE_REFUNDS" USING btree (organization_id, status);


--
-- Name: IDX_finance_refunds_organization_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_refunds_organization_id" ON public."FINANCE_REFUNDS" USING btree (organization_id);


--
-- Name: IDX_finance_refunds_payment_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_refunds_payment_id" ON public."FINANCE_REFUNDS" USING btree (payment_id);


--
-- Name: IDX_finance_tax_lines_invoice_item_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_tax_lines_invoice_item_id" ON public."FINANCE_TAX_LINES" USING btree (invoice_item_id);


--
-- Name: IDX_finance_tax_lines_organization_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_tax_lines_organization_id" ON public."FINANCE_TAX_LINES" USING btree (organization_id);


--
-- Name: IDX_finance_tax_rates_org_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_tax_rates_org_active" ON public."FINANCE_TAX_RATES" USING btree (organization_id, is_active);


--
-- Name: IDX_finance_tax_rates_organization_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_tax_rates_organization_id" ON public."FINANCE_TAX_RATES" USING btree (organization_id);


--
-- Name: IDX_finance_webhook_events_status_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_finance_webhook_events_status_created" ON public."FINANCE_WEBHOOK_EVENTS" USING btree (status, created_at);


--
-- Name: IDX_inventory_lots_fifo; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_inventory_lots_fifo" ON public."INVENTORY_LOTS" USING btree (organization_id, inventory_item_id, received_at);


--
-- Name: IDX_inventory_tx_stock; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_inventory_tx_stock" ON public."INVENTORY_TRANSACTIONS" USING btree (organization_id, branch_id, inventory_item_id);


--
-- Name: IDX_invoice_items_invoice_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_invoice_items_invoice_id" ON public."FINANCE_INVOICE_ITEMS" USING btree (invoice_id);


--
-- Name: IDX_measurements_member_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_measurements_member_id" ON public."MEMBERS_MEMBER_MEASUREMENTS" USING btree (member_id);


--
-- Name: IDX_measurements_org_member_type_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_measurements_org_member_type_date" ON public."MEMBERS_MEMBER_MEASUREMENTS" USING btree (organization_id, member_id, measurement_type, measured_at);


--
-- Name: IDX_members_members_organization_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_members_members_organization_id" ON public."MEMBERS_MEMBERS" USING btree (organization_id);


--
-- Name: IDX_members_members_organization_id_email; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_members_members_organization_id_email" ON public."MEMBERS_MEMBERS" USING btree (organization_id, email);


--
-- Name: IDX_members_members_organization_id_phone; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_members_members_organization_id_phone" ON public."MEMBERS_MEMBERS" USING btree (organization_id, phone);


--
-- Name: IDX_membership_discounts_membership_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_membership_discounts_membership_id" ON public."MEMBERSHIP_MEMBERSHIP_DISCOUNTS" USING btree (membership_id);


--
-- Name: IDX_membership_discounts_organization_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_membership_discounts_organization_id" ON public."MEMBERSHIP_MEMBERSHIP_DISCOUNTS" USING btree (organization_id);


--
-- Name: IDX_membership_history_membership_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_membership_history_membership_id" ON public."MEMBERSHIPS_MEMBERSHIP_HISTORY" USING btree (membership_id);


--
-- Name: IDX_membership_history_occurred_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_membership_history_occurred_at" ON public."MEMBERSHIPS_MEMBERSHIP_HISTORY" USING btree (occurred_at);


--
-- Name: IDX_membership_history_organization_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_membership_history_organization_id" ON public."MEMBERSHIPS_MEMBERSHIP_HISTORY" USING btree (organization_id);


--
-- Name: IDX_membership_plans_org_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_membership_plans_org_active" ON public."MEMBERSHIPS_MEMBERSHIP_PLANS" USING btree (organization_id, is_active);


--
-- Name: IDX_membership_plans_organization_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_membership_plans_organization_id" ON public."MEMBERSHIPS_MEMBERSHIP_PLANS" USING btree (organization_id);


--
-- Name: IDX_memberships_member_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_memberships_member_id" ON public."MEMBERSHIPS_MEMBERSHIPS" USING btree (member_id);


--
-- Name: IDX_memberships_org_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_memberships_org_status" ON public."MEMBERSHIPS_MEMBERSHIPS" USING btree (organization_id, status);


--
-- Name: IDX_memberships_organization_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_memberships_organization_id" ON public."MEMBERSHIPS_MEMBERSHIPS" USING btree (organization_id);


--
-- Name: IDX_memberships_plan_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_memberships_plan_id" ON public."MEMBERSHIPS_MEMBERSHIPS" USING btree (plan_id);


--
-- Name: IDX_payments_member_time; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_payments_member_time" ON public."FINANCE_PAYMENTS" USING btree (member_id, payment_date);


--
-- Name: IDX_pt_commissions_org_trainer_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_pt_commissions_org_trainer_status" ON public."PT_TRAINER_COMMISSIONS" USING btree (organization_id, trainer_id, status);


--
-- Name: IDX_pt_enrollments_org_member_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_pt_enrollments_org_member_status" ON public."PT_PT_ENROLLMENTS" USING btree (organization_id, member_id, status);


--
-- Name: IDX_pt_enrollments_org_trainer; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_pt_enrollments_org_trainer" ON public."PT_PT_ENROLLMENTS" USING btree (organization_id, trainer_id);


--
-- Name: IDX_pt_packages_org_name; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_pt_packages_org_name" ON public."PT_PACKAGES" USING btree (organization_id, name);


--
-- Name: IDX_pt_payout_items_org_run; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_pt_payout_items_org_run" ON public."PT_COMMISSION_PAYOUT_ITEMS" USING btree (organization_id, payout_run_id);


--
-- Name: IDX_pt_payout_runs_org_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_pt_payout_runs_org_created" ON public."PT_COMMISSION_PAYOUT_RUNS" USING btree (organization_id, created_at);


--
-- Name: IDX_pt_sessions_org_enrollment; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_pt_sessions_org_enrollment" ON public."PT_PT_SESSIONS" USING btree (organization_id, enrollment_id);


--
-- Name: IDX_pt_sessions_org_member_start; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_pt_sessions_org_member_start" ON public."PT_PT_SESSIONS" USING btree (organization_id, member_id, scheduled_start);


--
-- Name: IDX_pt_sessions_org_trainer_start; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_pt_sessions_org_trainer_start" ON public."PT_PT_SESSIONS" USING btree (organization_id, trainer_id, scheduled_start);


--
-- Name: IDX_pt_trainers_org_last_name; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_pt_trainers_org_last_name" ON public."PT_TRAINERS" USING btree (organization_id, last_name);


--
-- Name: IDX_pt_trainers_org_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_pt_trainers_org_user" ON public."PT_TRAINERS" USING btree (organization_id, user_id);


--
-- Name: IDX_settlement_discrepancy_list; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_settlement_discrepancy_list" ON public."FINANCE_SETTLEMENT_DISCREPANCIES" USING btree (organization_id, created_at DESC, id DESC) WHERE (status <> 'provisional'::text);


--
-- Name: UQ_attendance_open_record; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_attendance_open_record" ON public."ATTENDANCE_ATTENDANCE_RECORDS" USING btree (member_id) WHERE (check_out_time IS NULL);


--
-- Name: UQ_c1b_observation_no_request; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_c1b_observation_no_request" ON public."FINANCE_PAYMENT_PROVIDER_OBSERVATIONS" USING btree (attempt_id, observation_kind, content_sha256) WHERE ((attempt_id IS NOT NULL) AND (provider_request_id IS NULL) AND ((observation_kind)::text <> 'transport'::text));


--
-- Name: UQ_c1b_observation_response; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_c1b_observation_response" ON public."FINANCE_PAYMENT_PROVIDER_OBSERVATIONS" USING btree (attempt_id, provider_request_id, content_sha256) WHERE (((observation_kind)::text = 'response'::text) AND (provider_request_id IS NOT NULL));


--
-- Name: UQ_c1b_observation_transport; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_c1b_observation_transport" ON public."FINANCE_PAYMENT_PROVIDER_OBSERVATIONS" USING btree (attempt_id, transmission_no) WHERE ((observation_kind)::text = 'transport'::text);


--
-- Name: UQ_c1b_observation_unresolved; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_c1b_observation_unresolved" ON public."FINANCE_PAYMENT_PROVIDER_OBSERVATIONS" USING btree (organization_id, provider_operation_id, observation_kind, content_sha256) WHERE (attempt_id IS NULL);


--
-- Name: UQ_crm_conversions_org_lead; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_crm_conversions_org_lead" ON public."CRM_CONVERSIONS" USING btree (organization_id, lead_id);


--
-- Name: UQ_crm_sources_org_name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_crm_sources_org_name" ON public."CRM_LEAD_SOURCES" USING btree (organization_id, name);


--
-- Name: UQ_diet_active_assignment; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_diet_active_assignment" ON public."DIET_DIET_PLAN_ASSIGNMENTS" USING btree (member_id, diet_plan_id) WHERE ((status)::text = 'active'::text);


--
-- Name: UQ_finance_dunning_org_invoice_attempt; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_finance_dunning_org_invoice_attempt" ON public."FINANCE_DUNNING_ATTEMPTS" USING btree (organization_id, invoice_id, attempt_number);


--
-- Name: UQ_finance_invoice_number_counters_org; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_finance_invoice_number_counters_org" ON public."FINANCE_INVOICE_NUMBER_COUNTERS" USING btree (organization_id);


--
-- Name: UQ_finance_invoices_org_number; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_finance_invoices_org_number" ON public."FINANCE_INVOICES" USING btree (organization_id, invoice_number);


--
-- Name: UQ_finance_payment_methods_org_member_provider; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_finance_payment_methods_org_member_provider" ON public."FINANCE_PAYMENT_METHODS" USING btree (organization_id, member_id, stripe_payment_method_id);


--
-- Name: UQ_finance_payments_idempotency_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_finance_payments_idempotency_key" ON public."FINANCE_PAYMENTS" USING btree (idempotency_key);


--
-- Name: UQ_finance_refunds_org_idempotency; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_finance_refunds_org_idempotency" ON public."FINANCE_REFUNDS" USING btree (organization_id, idempotency_key);


--
-- Name: UQ_finance_tax_rates_org_code; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_finance_tax_rates_org_code" ON public."FINANCE_TAX_RATES" USING btree (organization_id, code);


--
-- Name: UQ_finance_webhook_events_provider_event; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_finance_webhook_events_provider_event" ON public."FINANCE_WEBHOOK_EVENTS" USING btree (provider_event_id);


--
-- Name: UQ_inventory_stock_levels; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_inventory_stock_levels" ON public."MV_INVENTORY_STOCK_LEVELS" USING btree (organization_id, branch_id, inventory_item_id);


--
-- Name: UQ_loyalty_admin_adjust_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_loyalty_admin_adjust_key" ON public."LOYALTY_TRANSACTIONS" USING btree (account_id, reference_type, reference_id) WHERE ((reference_type)::text = 'admin_adjust'::text);


--
-- Name: UQ_membership_discounts_one_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_membership_discounts_one_active" ON public."MEMBERSHIP_MEMBERSHIP_DISCOUNTS" USING btree (membership_id) WHERE (ends_at IS NULL);


--
-- Name: UQ_membership_history_extend_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_membership_history_extend_key" ON public."MEMBERSHIPS_MEMBERSHIP_HISTORY" USING btree (membership_id, reference_type, reference_id) WHERE ((reference_type)::text = 'extend'::text);


--
-- Name: UQ_membership_history_no_charge_cycle; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_membership_history_no_charge_cycle" ON public."MEMBERSHIPS_MEMBERSHIP_HISTORY" USING btree (organization_id, membership_id, reference_id) WHERE ((reference_type)::text = 'renew_no_charge'::text);


--
-- Name: UQ_memberships_org_member_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_memberships_org_member_active" ON public."MEMBERSHIPS_MEMBERSHIPS" USING btree (organization_id, member_id) WHERE ((status)::text = 'active'::text);


--
-- Name: UQ_pt_commission_enrollment; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_pt_commission_enrollment" ON public."PT_TRAINER_COMMISSIONS" USING btree (pt_enrollment_id);


--
-- Name: UQ_pt_payout_items_org_commission; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_pt_payout_items_org_commission" ON public."PT_COMMISSION_PAYOUT_ITEMS" USING btree (organization_id, trainer_commission_id);


--
-- Name: UQ_workouts_active_assignment; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "UQ_workouts_active_assignment" ON public."WORKOUTS_WORKOUT_PLAN_ASSIGNMENTS" USING btree (member_id, template_id) WHERE ((status)::text = 'active'::text);


--
-- Name: loyalty_award_occurrence_day; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX loyalty_award_occurrence_day ON public."LOYALTY_ACTIVITY_RECEIPTS" USING btree (organization_id, member_id, occurred_at) WHERE (outcome = 'awarded'::text);


--
-- Name: loyalty_expiry_once; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX loyalty_expiry_once ON public."LOYALTY_TRANSACTIONS" USING btree (account_id, reference_id) WHERE (((transaction_type)::text = 'expire'::text) AND ((reference_type)::text = 'expiry_sweep'::text));


--
-- Name: loyalty_legacy_check_ins; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX loyalty_legacy_check_ins ON public."LOYALTY_TRANSACTIONS" USING btree (account_id, reference_id) WHERE (((transaction_type)::text = 'earn'::text) AND ((reference_type)::text = 'check_in'::text) AND (balance_delta IS NULL));


--
-- Name: loyalty_open_credits; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX loyalty_open_credits ON public."LOYALTY_TRANSACTIONS" USING btree (account_id, created_at, id) WHERE (remaining_points > 0);


--
-- Name: FINANCE_INVOICES TRG_finance_invoices_currency_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "TRG_finance_invoices_currency_immutable" BEFORE UPDATE ON public."FINANCE_INVOICES" FOR EACH ROW EXECUTE FUNCTION public.finance_invoice_currency_immutable();


--
-- Name: FINANCE_INVOICES TRG_finance_invoices_org_share; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "TRG_finance_invoices_org_share" BEFORE INSERT ON public."FINANCE_INVOICES" FOR EACH ROW EXECUTE FUNCTION public.finance_organization_history_share_lock();


--
-- Name: INVENTORY_LOTS TRG_inventory_lots_org_share; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "TRG_inventory_lots_org_share" BEFORE INSERT ON public."INVENTORY_LOTS" FOR EACH ROW EXECUTE FUNCTION public.finance_organization_history_share_lock();


--
-- Name: INVENTORY_PURCHASE_ORDERS TRG_inventory_purchase_orders_org_share; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "TRG_inventory_purchase_orders_org_share" BEFORE INSERT ON public."INVENTORY_PURCHASE_ORDERS" FOR EACH ROW EXECUTE FUNCTION public.finance_organization_history_share_lock();


--
-- Name: INVENTORY_TRANSACTIONS TRG_inventory_transactions_org_share; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "TRG_inventory_transactions_org_share" BEFORE INSERT ON public."INVENTORY_TRANSACTIONS" FOR EACH ROW EXECUTE FUNCTION public.inventory_transaction_org_share_lock();


--
-- Name: PT_PACKAGES TRG_pt_packages_org_share; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "TRG_pt_packages_org_share" BEFORE INSERT ON public."PT_PACKAGES" FOR EACH ROW EXECUTE FUNCTION public.finance_organization_history_share_lock();


--
-- Name: TENANCY_ORGANIZATIONS TRG_tenancy_organizations_currency_frozen; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "TRG_tenancy_organizations_currency_frozen" BEFORE UPDATE ON public."TENANCY_ORGANIZATIONS" FOR EACH ROW EXECUTE FUNCTION public.tenancy_organization_currency_frozen();


--
-- Name: FINANCE_PAYMENT_DISPATCH_ATTEMPTS TR_c1b_attempt_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "TR_c1b_attempt_append_only" BEFORE DELETE OR UPDATE ON public."FINANCE_PAYMENT_DISPATCH_ATTEMPTS" FOR EACH ROW EXECUTE FUNCTION public.c1b_guard_interaction_evidence();


--
-- Name: FINANCE_PAYMENT_PROVIDER_OBSERVATIONS TR_c1b_observation_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "TR_c1b_observation_append_only" BEFORE DELETE OR UPDATE ON public."FINANCE_PAYMENT_PROVIDER_OBSERVATIONS" FOR EACH ROW EXECUTE FUNCTION public.c1b_guard_interaction_evidence();


--
-- Name: FINANCE_PAYMENT_PROVIDER_OPERATIONS TR_c1b_operation_immutable; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "TR_c1b_operation_immutable" BEFORE DELETE OR UPDATE ON public."FINANCE_PAYMENT_PROVIDER_OPERATIONS" FOR EACH ROW EXECUTE FUNCTION public.c1b_guard_operation();


--
-- Name: FINANCE_PAYMENTS TR_c1b_payment_insert; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "TR_c1b_payment_insert" BEFORE INSERT ON public."FINANCE_PAYMENTS" FOR EACH ROW EXECUTE FUNCTION public.c1b_guard_payment();


--
-- Name: FINANCE_PAYMENTS TR_c1b_payment_update; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "TR_c1b_payment_update" BEFORE UPDATE ON public."FINANCE_PAYMENTS" FOR EACH ROW EXECUTE FUNCTION public.c1b_guard_payment();


--
-- Name: FINANCE_SETTLEMENT_DISCREPANCY_JOURNAL TR_settlement_journal_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER "TR_settlement_journal_append_only" BEFORE DELETE OR UPDATE ON public."FINANCE_SETTLEMENT_DISCREPANCY_JOURNAL" FOR EACH ROW EXECUTE FUNCTION public.settlement_journal_append_only();


--
-- Name: IDENTITY_USERS identity_auth_generation_on_update; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER identity_auth_generation_on_update BEFORE UPDATE OF is_active, auth_generation ON public."IDENTITY_USERS" FOR EACH ROW EXECUTE FUNCTION public.enforce_identity_auth_generation();


--
-- Name: DIET_DIET_PLAN_ASSIGNMENTS DIET_DIET_PLAN_ASSIGNMENTS_diet_plan_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."DIET_DIET_PLAN_ASSIGNMENTS"
    ADD CONSTRAINT "DIET_DIET_PLAN_ASSIGNMENTS_diet_plan_id_fkey" FOREIGN KEY (diet_plan_id) REFERENCES public."DIET_DIET_PLANS"(id) ON DELETE CASCADE;


--
-- Name: DIET_MEAL_TEMPLATES DIET_MEAL_TEMPLATES_diet_plan_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."DIET_MEAL_TEMPLATES"
    ADD CONSTRAINT "DIET_MEAL_TEMPLATES_diet_plan_id_fkey" FOREIGN KEY (diet_plan_id) REFERENCES public."DIET_DIET_PLANS"(id) ON DELETE CASCADE;


--
-- Name: DIET_NUTRITION_LOGS DIET_NUTRITION_LOGS_assignment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."DIET_NUTRITION_LOGS"
    ADD CONSTRAINT "DIET_NUTRITION_LOGS_assignment_id_fkey" FOREIGN KEY (assignment_id) REFERENCES public."DIET_DIET_PLAN_ASSIGNMENTS"(id) ON DELETE SET NULL;


--
-- Name: DIET_NUTRITION_LOGS DIET_NUTRITION_LOGS_meal_template_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."DIET_NUTRITION_LOGS"
    ADD CONSTRAINT "DIET_NUTRITION_LOGS_meal_template_id_fkey" FOREIGN KEY (meal_template_id) REFERENCES public."DIET_MEAL_TEMPLATES"(id) ON DELETE SET NULL;


--
-- Name: FINANCE_RENEWAL_RECONCILIATION_OBSERVATIONS FINANCE_RENEWAL_RECONCILIATION_OBSERVATIONS_invoice_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_RENEWAL_RECONCILIATION_OBSERVATIONS"
    ADD CONSTRAINT "FINANCE_RENEWAL_RECONCILIATION_OBSERVATIONS_invoice_id_fkey" FOREIGN KEY (invoice_id) REFERENCES public."FINANCE_INVOICES"(id);


--
-- Name: FINANCE_RENEWAL_RECONCILIATION_OBSERVATIONS FINANCE_RENEWAL_RECONCILIATION_OBS_cancellation_history_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_RENEWAL_RECONCILIATION_OBSERVATIONS"
    ADD CONSTRAINT "FINANCE_RENEWAL_RECONCILIATION_OBS_cancellation_history_id_fkey" FOREIGN KEY (cancellation_history_id) REFERENCES public."MEMBERSHIPS_MEMBERSHIP_HISTORY"(id);


--
-- Name: MEMBERS_MEMBER_IDENTIFIERS FK_63fc8930f4b231a5fc31d599f83; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MEMBERS_MEMBER_IDENTIFIERS"
    ADD CONSTRAINT "FK_63fc8930f4b231a5fc31d599f83" FOREIGN KEY ("memberId") REFERENCES public."MEMBERS_MEMBERS"(id);


--
-- Name: IDENTITY_USER_ORGANIZATIONS FK_6ced60bd3a15e0b0d9a0c1d2515; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."IDENTITY_USER_ORGANIZATIONS"
    ADD CONSTRAINT "FK_6ced60bd3a15e0b0d9a0c1d2515" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: IDENTITY_USER_ROLES FK_88b31f5f5f09bed7cee0ea85658; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."IDENTITY_USER_ROLES"
    ADD CONSTRAINT "FK_88b31f5f5f09bed7cee0ea85658" FOREIGN KEY (role_id) REFERENCES public."IDENTITY_ROLES"(id);


--
-- Name: MEMBERS_MEMBER_PROFILES FK_8c8bd26bdfffac9b44cbd1e56d6; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MEMBERS_MEMBER_PROFILES"
    ADD CONSTRAINT "FK_8c8bd26bdfffac9b44cbd1e56d6" FOREIGN KEY ("memberId") REFERENCES public."MEMBERS_MEMBERS"(id);


--
-- Name: IDENTITY_USER_ORGANIZATIONS FK_8ca9bb13ada839c1f4355f82b67; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."IDENTITY_USER_ORGANIZATIONS"
    ADD CONSTRAINT "FK_8ca9bb13ada839c1f4355f82b67" FOREIGN KEY (user_id) REFERENCES public."IDENTITY_USERS"(id);


--
-- Name: CRM_CONVERSIONS FK_CRM_CONVERSIONS_lead_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CRM_CONVERSIONS"
    ADD CONSTRAINT "FK_CRM_CONVERSIONS_lead_id" FOREIGN KEY (lead_id) REFERENCES public."CRM_LEADS"(id);


--
-- Name: CRM_CONVERSIONS FK_CRM_CONVERSIONS_organization_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CRM_CONVERSIONS"
    ADD CONSTRAINT "FK_CRM_CONVERSIONS_organization_id" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: CRM_FOLLOW_UPS FK_CRM_FOLLOW_UPS_lead_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CRM_FOLLOW_UPS"
    ADD CONSTRAINT "FK_CRM_FOLLOW_UPS_lead_id" FOREIGN KEY (lead_id) REFERENCES public."CRM_LEADS"(id);


--
-- Name: CRM_FOLLOW_UPS FK_CRM_FOLLOW_UPS_organization_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CRM_FOLLOW_UPS"
    ADD CONSTRAINT "FK_CRM_FOLLOW_UPS_organization_id" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: CRM_FOLLOW_UPS FK_CRM_FOLLOW_UPS_sla_policy_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CRM_FOLLOW_UPS"
    ADD CONSTRAINT "FK_CRM_FOLLOW_UPS_sla_policy_id" FOREIGN KEY (sla_policy_id) REFERENCES public."CRM_SLA_POLICIES"(id);


--
-- Name: CRM_LEADS FK_CRM_LEADS_branch_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CRM_LEADS"
    ADD CONSTRAINT "FK_CRM_LEADS_branch_id" FOREIGN KEY (branch_id) REFERENCES public."TENANCY_BRANCHES"(id);


--
-- Name: CRM_LEADS FK_CRM_LEADS_organization_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CRM_LEADS"
    ADD CONSTRAINT "FK_CRM_LEADS_organization_id" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: CRM_LEAD_ACTIVITIES FK_CRM_LEAD_ACTIVITIES_lead_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CRM_LEAD_ACTIVITIES"
    ADD CONSTRAINT "FK_CRM_LEAD_ACTIVITIES_lead_id" FOREIGN KEY (lead_id) REFERENCES public."CRM_LEADS"(id);


--
-- Name: CRM_LEAD_ACTIVITIES FK_CRM_LEAD_ACTIVITIES_organization_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CRM_LEAD_ACTIVITIES"
    ADD CONSTRAINT "FK_CRM_LEAD_ACTIVITIES_organization_id" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: CRM_LEAD_SOURCES FK_CRM_LEAD_SOURCES_organization_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CRM_LEAD_SOURCES"
    ADD CONSTRAINT "FK_CRM_LEAD_SOURCES_organization_id" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: CRM_LEAD_STAGES FK_CRM_LEAD_STAGES_organization_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CRM_LEAD_STAGES"
    ADD CONSTRAINT "FK_CRM_LEAD_STAGES_organization_id" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: CRM_SLA_BREACHES FK_CRM_SLA_BREACHES_follow_up_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CRM_SLA_BREACHES"
    ADD CONSTRAINT "FK_CRM_SLA_BREACHES_follow_up_id" FOREIGN KEY (follow_up_id) REFERENCES public."CRM_FOLLOW_UPS"(id);


--
-- Name: CRM_SLA_BREACHES FK_CRM_SLA_BREACHES_lead_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CRM_SLA_BREACHES"
    ADD CONSTRAINT "FK_CRM_SLA_BREACHES_lead_id" FOREIGN KEY (lead_id) REFERENCES public."CRM_LEADS"(id);


--
-- Name: CRM_SLA_BREACHES FK_CRM_SLA_BREACHES_organization_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CRM_SLA_BREACHES"
    ADD CONSTRAINT "FK_CRM_SLA_BREACHES_organization_id" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: CRM_SLA_BREACHES FK_CRM_SLA_BREACHES_sla_policy_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CRM_SLA_BREACHES"
    ADD CONSTRAINT "FK_CRM_SLA_BREACHES_sla_policy_id" FOREIGN KEY (sla_policy_id) REFERENCES public."CRM_SLA_POLICIES"(id);


--
-- Name: CRM_SLA_POLICIES FK_CRM_SLA_POLICIES_organization_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CRM_SLA_POLICIES"
    ADD CONSTRAINT "FK_CRM_SLA_POLICIES_organization_id" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: IDENTITY_ROLE_PERMISSIONS FK_a39adbe0cc1e4b8cb066df2fc87; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."IDENTITY_ROLE_PERMISSIONS"
    ADD CONSTRAINT "FK_a39adbe0cc1e4b8cb066df2fc87" FOREIGN KEY (role_id) REFERENCES public."IDENTITY_ROLES"(id);


--
-- Name: AI_AUDIT_EVENTS FK_ai_audit_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AI_AUDIT_EVENTS"
    ADD CONSTRAINT "FK_ai_audit_organization" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: AI_AUDIT_EVENTS FK_ai_audit_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AI_AUDIT_EVENTS"
    ADD CONSTRAINT "FK_ai_audit_user" FOREIGN KEY (user_id) REFERENCES public."IDENTITY_USERS"(id);


--
-- Name: AI_USAGE FK_ai_usage_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AI_USAGE"
    ADD CONSTRAINT "FK_ai_usage_organization" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: AI_USAGE FK_ai_usage_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AI_USAGE"
    ADD CONSTRAINT "FK_ai_usage_user" FOREIGN KEY (user_id) REFERENCES public."IDENTITY_USERS"(id);


--
-- Name: ATTENDANCE_ACCESS_DECISIONS FK_attendance_decisions_event; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ATTENDANCE_ACCESS_DECISIONS"
    ADD CONSTRAINT "FK_attendance_decisions_event" FOREIGN KEY (attendance_event_id) REFERENCES public."ATTENDANCE_ATTENDANCE_EVENTS"(id);


--
-- Name: ATTENDANCE_ATTENDANCE_EVENTS FK_attendance_events_branch; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ATTENDANCE_ATTENDANCE_EVENTS"
    ADD CONSTRAINT "FK_attendance_events_branch" FOREIGN KEY (branch_id) REFERENCES public."TENANCY_BRANCHES"(id);


--
-- Name: ATTENDANCE_ATTENDANCE_EVENTS FK_attendance_events_member; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ATTENDANCE_ATTENDANCE_EVENTS"
    ADD CONSTRAINT "FK_attendance_events_member" FOREIGN KEY (member_id) REFERENCES public."MEMBERS_MEMBERS"(id);


--
-- Name: ATTENDANCE_ATTENDANCE_EVENTS FK_attendance_events_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ATTENDANCE_ATTENDANCE_EVENTS"
    ADD CONSTRAINT "FK_attendance_events_organization" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: ATTENDANCE_ATTENDANCE_RECORDS FK_attendance_records_branch; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ATTENDANCE_ATTENDANCE_RECORDS"
    ADD CONSTRAINT "FK_attendance_records_branch" FOREIGN KEY (branch_id) REFERENCES public."TENANCY_BRANCHES"(id);


--
-- Name: ATTENDANCE_ATTENDANCE_RECORDS FK_attendance_records_member; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ATTENDANCE_ATTENDANCE_RECORDS"
    ADD CONSTRAINT "FK_attendance_records_member" FOREIGN KEY (member_id) REFERENCES public."MEMBERS_MEMBERS"(id);


--
-- Name: ATTENDANCE_ATTENDANCE_RECORDS FK_attendance_records_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ATTENDANCE_ATTENDANCE_RECORDS"
    ADD CONSTRAINT "FK_attendance_records_organization" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: FINANCE_PAYMENT_DISPATCH_ATTEMPTS FK_c1b_attempt_operation; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_PAYMENT_DISPATCH_ATTEMPTS"
    ADD CONSTRAINT "FK_c1b_attempt_operation" FOREIGN KEY (organization_id, provider_operation_id) REFERENCES public."FINANCE_PAYMENT_PROVIDER_OPERATIONS"(organization_id, id) DEFERRABLE;


--
-- Name: FINANCE_PAYMENT_PROVIDER_OBSERVATIONS FK_c1b_observation_attempt; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_PAYMENT_PROVIDER_OBSERVATIONS"
    ADD CONSTRAINT "FK_c1b_observation_attempt" FOREIGN KEY (organization_id, provider_operation_id, attempt_id) REFERENCES public."FINANCE_PAYMENT_DISPATCH_ATTEMPTS"(organization_id, provider_operation_id, id) DEFERRABLE;


--
-- Name: FINANCE_PAYMENT_PROVIDER_OBSERVATIONS FK_c1b_observation_operation; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_PAYMENT_PROVIDER_OBSERVATIONS"
    ADD CONSTRAINT "FK_c1b_observation_operation" FOREIGN KEY (organization_id, provider_operation_id) REFERENCES public."FINANCE_PAYMENT_PROVIDER_OPERATIONS"(organization_id, id) DEFERRABLE;


--
-- Name: FINANCE_PAYMENT_PROVIDER_OPERATIONS FK_c1b_operation_payment; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_PAYMENT_PROVIDER_OPERATIONS"
    ADD CONSTRAINT "FK_c1b_operation_payment" FOREIGN KEY (organization_id, payment_id) REFERENCES public."FINANCE_PAYMENTS"(organization_id, id) DEFERRABLE;


--
-- Name: IDENTITY_USER_ORGANIZATIONS FK_c950a5d1c1cbce432d0f1dba2ff; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."IDENTITY_USER_ORGANIZATIONS"
    ADD CONSTRAINT "FK_c950a5d1c1cbce432d0f1dba2ff" FOREIGN KEY (role_id) REFERENCES public."IDENTITY_ROLES"(id);


--
-- Name: MEMBERS_MEMBER_CONSENTS FK_consents_document_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MEMBERS_MEMBER_CONSENTS"
    ADD CONSTRAINT "FK_consents_document_id" FOREIGN KEY (document_id) REFERENCES public."MEMBERS_MEMBER_DOCUMENTS"(id) ON DELETE SET NULL;


--
-- Name: MEMBERS_MEMBER_CONSENTS FK_consents_member_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MEMBERS_MEMBER_CONSENTS"
    ADD CONSTRAINT "FK_consents_member_id" FOREIGN KEY (member_id) REFERENCES public."MEMBERS_MEMBERS"(id) ON DELETE CASCADE;


--
-- Name: CRM_LEADS FK_crm_leads_source; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CRM_LEADS"
    ADD CONSTRAINT "FK_crm_leads_source" FOREIGN KEY (source_id) REFERENCES public."CRM_LEAD_SOURCES"(id);


--
-- Name: CRM_LEADS FK_crm_leads_stage; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CRM_LEADS"
    ADD CONSTRAINT "FK_crm_leads_stage" FOREIGN KEY (stage_id) REFERENCES public."CRM_LEAD_STAGES"(id);


--
-- Name: MEMBERS_MEMBER_DOCUMENTS FK_documents_member_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MEMBERS_MEMBER_DOCUMENTS"
    ADD CONSTRAINT "FK_documents_member_id" FOREIGN KEY (member_id) REFERENCES public."MEMBERS_MEMBERS"(id) ON DELETE CASCADE;


--
-- Name: IDENTITY_ROLE_PERMISSIONS FK_ed77b99b7e1a0e9e545c00fe800; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."IDENTITY_ROLE_PERMISSIONS"
    ADD CONSTRAINT "FK_ed77b99b7e1a0e9e545c00fe800" FOREIGN KEY (permission_id) REFERENCES public."IDENTITY_PERMISSIONS"(id);


--
-- Name: FINANCE_CREDIT_NOTES FK_finance_credit_notes_invoice; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_CREDIT_NOTES"
    ADD CONSTRAINT "FK_finance_credit_notes_invoice" FOREIGN KEY (invoice_id) REFERENCES public."FINANCE_INVOICES"(id);


--
-- Name: FINANCE_CREDIT_NOTES FK_finance_credit_notes_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_CREDIT_NOTES"
    ADD CONSTRAINT "FK_finance_credit_notes_organization" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: FINANCE_DUNNING_ATTEMPTS FK_finance_dunning_invoice; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_DUNNING_ATTEMPTS"
    ADD CONSTRAINT "FK_finance_dunning_invoice" FOREIGN KEY (invoice_id) REFERENCES public."FINANCE_INVOICES"(id);


--
-- Name: FINANCE_DUNNING_ATTEMPTS FK_finance_dunning_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_DUNNING_ATTEMPTS"
    ADD CONSTRAINT "FK_finance_dunning_organization" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: FINANCE_INVOICE_DISCOUNTS FK_finance_invoice_discounts_invoice; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_INVOICE_DISCOUNTS"
    ADD CONSTRAINT "FK_finance_invoice_discounts_invoice" FOREIGN KEY (invoice_id) REFERENCES public."FINANCE_INVOICES"(id) ON DELETE CASCADE;


--
-- Name: FINANCE_INVOICE_ITEMS FK_finance_invoice_items_invoice; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_INVOICE_ITEMS"
    ADD CONSTRAINT "FK_finance_invoice_items_invoice" FOREIGN KEY (invoice_id) REFERENCES public."FINANCE_INVOICES"(id) ON DELETE CASCADE;


--
-- Name: FINANCE_INVOICE_NUMBER_COUNTERS FK_finance_invoice_number_counters_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_INVOICE_NUMBER_COUNTERS"
    ADD CONSTRAINT "FK_finance_invoice_number_counters_organization" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: FINANCE_INVOICES FK_finance_invoices_branch; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_INVOICES"
    ADD CONSTRAINT "FK_finance_invoices_branch" FOREIGN KEY (branch_id) REFERENCES public."TENANCY_BRANCHES"(id);


--
-- Name: FINANCE_INVOICES FK_finance_invoices_member; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_INVOICES"
    ADD CONSTRAINT "FK_finance_invoices_member" FOREIGN KEY (member_id) REFERENCES public."MEMBERS_MEMBERS"(id);


--
-- Name: FINANCE_INVOICES FK_finance_invoices_membership; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_INVOICES"
    ADD CONSTRAINT "FK_finance_invoices_membership" FOREIGN KEY (membership_id) REFERENCES public."MEMBERSHIPS_MEMBERSHIPS"(id);


--
-- Name: FINANCE_INVOICES FK_finance_invoices_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_INVOICES"
    ADD CONSTRAINT "FK_finance_invoices_organization" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: FINANCE_PAYMENT_METHODS FK_finance_payment_methods_member; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_PAYMENT_METHODS"
    ADD CONSTRAINT "FK_finance_payment_methods_member" FOREIGN KEY (member_id) REFERENCES public."MEMBERS_MEMBERS"(id);


--
-- Name: FINANCE_PAYMENT_METHODS FK_finance_payment_methods_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_PAYMENT_METHODS"
    ADD CONSTRAINT "FK_finance_payment_methods_organization" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: FINANCE_PAYMENTS FK_finance_payments_branch; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_PAYMENTS"
    ADD CONSTRAINT "FK_finance_payments_branch" FOREIGN KEY (branch_id) REFERENCES public."TENANCY_BRANCHES"(id);


--
-- Name: FINANCE_PAYMENTS FK_finance_payments_invoice; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_PAYMENTS"
    ADD CONSTRAINT "FK_finance_payments_invoice" FOREIGN KEY (invoice_id) REFERENCES public."FINANCE_INVOICES"(id);


--
-- Name: FINANCE_PAYMENTS FK_finance_payments_member; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_PAYMENTS"
    ADD CONSTRAINT "FK_finance_payments_member" FOREIGN KEY (member_id) REFERENCES public."MEMBERS_MEMBERS"(id);


--
-- Name: FINANCE_PAYMENTS FK_finance_payments_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_PAYMENTS"
    ADD CONSTRAINT "FK_finance_payments_organization" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: FINANCE_REFUNDS FK_finance_refunds_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_REFUNDS"
    ADD CONSTRAINT "FK_finance_refunds_organization" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: FINANCE_REFUNDS FK_finance_refunds_payment; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_REFUNDS"
    ADD CONSTRAINT "FK_finance_refunds_payment" FOREIGN KEY (payment_id) REFERENCES public."FINANCE_PAYMENTS"(id);


--
-- Name: FINANCE_TAX_LINES FK_finance_tax_lines_invoice_item; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_TAX_LINES"
    ADD CONSTRAINT "FK_finance_tax_lines_invoice_item" FOREIGN KEY (invoice_item_id) REFERENCES public."FINANCE_INVOICE_ITEMS"(id) ON DELETE CASCADE;


--
-- Name: FINANCE_TAX_LINES FK_finance_tax_lines_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_TAX_LINES"
    ADD CONSTRAINT "FK_finance_tax_lines_organization" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: FINANCE_TAX_RATES FK_finance_tax_rates_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_TAX_RATES"
    ADD CONSTRAINT "FK_finance_tax_rates_organization" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: INVENTORY_ITEMS FK_inventory_items_branch; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."INVENTORY_ITEMS"
    ADD CONSTRAINT "FK_inventory_items_branch" FOREIGN KEY (branch_id) REFERENCES public."TENANCY_BRANCHES"(id);


--
-- Name: INVENTORY_ITEMS FK_inventory_items_org; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."INVENTORY_ITEMS"
    ADD CONSTRAINT "FK_inventory_items_org" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: INVENTORY_LOTS FK_inventory_lots_item; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."INVENTORY_LOTS"
    ADD CONSTRAINT "FK_inventory_lots_item" FOREIGN KEY (inventory_item_id) REFERENCES public."INVENTORY_ITEMS"(id);


--
-- Name: INVENTORY_LOTS FK_inventory_lots_org; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."INVENTORY_LOTS"
    ADD CONSTRAINT "FK_inventory_lots_org" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: INVENTORY_PURCHASE_ORDER_ITEMS FK_inventory_poi_item; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."INVENTORY_PURCHASE_ORDER_ITEMS"
    ADD CONSTRAINT "FK_inventory_poi_item" FOREIGN KEY (inventory_item_id) REFERENCES public."INVENTORY_ITEMS"(id);


--
-- Name: INVENTORY_PURCHASE_ORDER_ITEMS FK_inventory_poi_po; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."INVENTORY_PURCHASE_ORDER_ITEMS"
    ADD CONSTRAINT "FK_inventory_poi_po" FOREIGN KEY (po_id) REFERENCES public."INVENTORY_PURCHASE_ORDERS"(id) ON DELETE CASCADE;


--
-- Name: INVENTORY_PURCHASE_ORDERS FK_inventory_pos_branch; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."INVENTORY_PURCHASE_ORDERS"
    ADD CONSTRAINT "FK_inventory_pos_branch" FOREIGN KEY (branch_id) REFERENCES public."TENANCY_BRANCHES"(id);


--
-- Name: INVENTORY_PURCHASE_ORDERS FK_inventory_pos_org; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."INVENTORY_PURCHASE_ORDERS"
    ADD CONSTRAINT "FK_inventory_pos_org" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: INVENTORY_PURCHASE_ORDERS FK_inventory_pos_supplier; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."INVENTORY_PURCHASE_ORDERS"
    ADD CONSTRAINT "FK_inventory_pos_supplier" FOREIGN KEY (supplier_id) REFERENCES public."INVENTORY_SUPPLIERS"(id);


--
-- Name: INVENTORY_SUPPLIERS FK_inventory_suppliers_org; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."INVENTORY_SUPPLIERS"
    ADD CONSTRAINT "FK_inventory_suppliers_org" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: INVENTORY_TRANSACTIONS FK_inventory_tx_branch; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."INVENTORY_TRANSACTIONS"
    ADD CONSTRAINT "FK_inventory_tx_branch" FOREIGN KEY (branch_id) REFERENCES public."TENANCY_BRANCHES"(id);


--
-- Name: INVENTORY_TRANSACTIONS FK_inventory_tx_item; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."INVENTORY_TRANSACTIONS"
    ADD CONSTRAINT "FK_inventory_tx_item" FOREIGN KEY (inventory_item_id) REFERENCES public."INVENTORY_ITEMS"(id);


--
-- Name: INVENTORY_TRANSACTIONS FK_inventory_tx_org; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."INVENTORY_TRANSACTIONS"
    ADD CONSTRAINT "FK_inventory_tx_org" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: MEMBERS_MEMBER_MEASUREMENTS FK_measurements_member_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MEMBERS_MEMBER_MEASUREMENTS"
    ADD CONSTRAINT "FK_measurements_member_id" FOREIGN KEY (member_id) REFERENCES public."MEMBERS_MEMBERS"(id) ON DELETE CASCADE;


--
-- Name: MEMBERSHIP_MEMBERSHIP_DISCOUNTS FK_membership_discounts_membership; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MEMBERSHIP_MEMBERSHIP_DISCOUNTS"
    ADD CONSTRAINT "FK_membership_discounts_membership" FOREIGN KEY (membership_id) REFERENCES public."MEMBERSHIPS_MEMBERSHIPS"(id) ON DELETE CASCADE;


--
-- Name: MEMBERSHIP_MEMBERSHIP_DISCOUNTS FK_membership_discounts_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MEMBERSHIP_MEMBERSHIP_DISCOUNTS"
    ADD CONSTRAINT "FK_membership_discounts_organization" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: MEMBERSHIPS_MEMBERSHIP_HISTORY FK_membership_history_changed_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MEMBERSHIPS_MEMBERSHIP_HISTORY"
    ADD CONSTRAINT "FK_membership_history_changed_by" FOREIGN KEY (changed_by) REFERENCES public."IDENTITY_USERS"(id);


--
-- Name: MEMBERSHIPS_MEMBERSHIP_HISTORY FK_membership_history_member; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MEMBERSHIPS_MEMBERSHIP_HISTORY"
    ADD CONSTRAINT "FK_membership_history_member" FOREIGN KEY (member_id) REFERENCES public."MEMBERS_MEMBERS"(id);


--
-- Name: MEMBERSHIPS_MEMBERSHIP_HISTORY FK_membership_history_membership; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MEMBERSHIPS_MEMBERSHIP_HISTORY"
    ADD CONSTRAINT "FK_membership_history_membership" FOREIGN KEY (membership_id) REFERENCES public."MEMBERSHIPS_MEMBERSHIPS"(id);


--
-- Name: MEMBERSHIPS_MEMBERSHIP_HISTORY FK_membership_history_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MEMBERSHIPS_MEMBERSHIP_HISTORY"
    ADD CONSTRAINT "FK_membership_history_organization" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: MEMBERSHIPS_MEMBERSHIP_PLANS FK_membership_plans_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MEMBERSHIPS_MEMBERSHIP_PLANS"
    ADD CONSTRAINT "FK_membership_plans_organization" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: MEMBERSHIPS_MEMBERSHIPS FK_memberships_branch; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MEMBERSHIPS_MEMBERSHIPS"
    ADD CONSTRAINT "FK_memberships_branch" FOREIGN KEY (branch_id) REFERENCES public."TENANCY_BRANCHES"(id);


--
-- Name: MEMBERSHIPS_MEMBERSHIPS FK_memberships_member; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MEMBERSHIPS_MEMBERSHIPS"
    ADD CONSTRAINT "FK_memberships_member" FOREIGN KEY (member_id) REFERENCES public."MEMBERS_MEMBERS"(id);


--
-- Name: MEMBERSHIPS_MEMBERSHIPS FK_memberships_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MEMBERSHIPS_MEMBERSHIPS"
    ADD CONSTRAINT "FK_memberships_organization" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: MEMBERSHIPS_MEMBERSHIPS FK_memberships_plan; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."MEMBERSHIPS_MEMBERSHIPS"
    ADD CONSTRAINT "FK_memberships_plan" FOREIGN KEY (plan_id) REFERENCES public."MEMBERSHIPS_MEMBERSHIP_PLANS"(id);


--
-- Name: PT_TRAINER_COMMISSIONS FK_pt_commissions_enrollment; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PT_TRAINER_COMMISSIONS"
    ADD CONSTRAINT "FK_pt_commissions_enrollment" FOREIGN KEY (pt_enrollment_id) REFERENCES public."PT_PT_ENROLLMENTS"(id);


--
-- Name: PT_TRAINER_COMMISSIONS FK_pt_commissions_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PT_TRAINER_COMMISSIONS"
    ADD CONSTRAINT "FK_pt_commissions_organization" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: PT_TRAINER_COMMISSIONS FK_pt_commissions_trainer; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PT_TRAINER_COMMISSIONS"
    ADD CONSTRAINT "FK_pt_commissions_trainer" FOREIGN KEY (trainer_id) REFERENCES public."PT_TRAINERS"(id);


--
-- Name: PT_PT_ENROLLMENTS FK_pt_enrollments_member; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PT_PT_ENROLLMENTS"
    ADD CONSTRAINT "FK_pt_enrollments_member" FOREIGN KEY (member_id) REFERENCES public."MEMBERS_MEMBERS"(id);


--
-- Name: PT_PT_ENROLLMENTS FK_pt_enrollments_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PT_PT_ENROLLMENTS"
    ADD CONSTRAINT "FK_pt_enrollments_organization" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: PT_PT_ENROLLMENTS FK_pt_enrollments_package; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PT_PT_ENROLLMENTS"
    ADD CONSTRAINT "FK_pt_enrollments_package" FOREIGN KEY (package_id) REFERENCES public."PT_PACKAGES"(id);


--
-- Name: PT_PT_ENROLLMENTS FK_pt_enrollments_trainer; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PT_PT_ENROLLMENTS"
    ADD CONSTRAINT "FK_pt_enrollments_trainer" FOREIGN KEY (trainer_id) REFERENCES public."PT_TRAINERS"(id);


--
-- Name: PT_PACKAGES FK_pt_packages_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PT_PACKAGES"
    ADD CONSTRAINT "FK_pt_packages_organization" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: PT_COMMISSION_PAYOUT_ITEMS FK_pt_payout_items_commission; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PT_COMMISSION_PAYOUT_ITEMS"
    ADD CONSTRAINT "FK_pt_payout_items_commission" FOREIGN KEY (trainer_commission_id) REFERENCES public."PT_TRAINER_COMMISSIONS"(id);


--
-- Name: PT_COMMISSION_PAYOUT_ITEMS FK_pt_payout_items_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PT_COMMISSION_PAYOUT_ITEMS"
    ADD CONSTRAINT "FK_pt_payout_items_organization" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: PT_COMMISSION_PAYOUT_ITEMS FK_pt_payout_items_run; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PT_COMMISSION_PAYOUT_ITEMS"
    ADD CONSTRAINT "FK_pt_payout_items_run" FOREIGN KEY (payout_run_id) REFERENCES public."PT_COMMISSION_PAYOUT_RUNS"(id);


--
-- Name: PT_COMMISSION_PAYOUT_RUNS FK_pt_payout_runs_created_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PT_COMMISSION_PAYOUT_RUNS"
    ADD CONSTRAINT "FK_pt_payout_runs_created_by" FOREIGN KEY (created_by) REFERENCES public."IDENTITY_USERS"(id);


--
-- Name: PT_COMMISSION_PAYOUT_RUNS FK_pt_payout_runs_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PT_COMMISSION_PAYOUT_RUNS"
    ADD CONSTRAINT "FK_pt_payout_runs_organization" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: PT_PT_SESSIONS FK_pt_sessions_branch; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PT_PT_SESSIONS"
    ADD CONSTRAINT "FK_pt_sessions_branch" FOREIGN KEY (branch_id) REFERENCES public."TENANCY_BRANCHES"(id);


--
-- Name: PT_PT_SESSIONS FK_pt_sessions_enrollment; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PT_PT_SESSIONS"
    ADD CONSTRAINT "FK_pt_sessions_enrollment" FOREIGN KEY (enrollment_id) REFERENCES public."PT_PT_ENROLLMENTS"(id);


--
-- Name: PT_PT_SESSIONS FK_pt_sessions_member; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PT_PT_SESSIONS"
    ADD CONSTRAINT "FK_pt_sessions_member" FOREIGN KEY (member_id) REFERENCES public."MEMBERS_MEMBERS"(id);


--
-- Name: PT_PT_SESSIONS FK_pt_sessions_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PT_PT_SESSIONS"
    ADD CONSTRAINT "FK_pt_sessions_organization" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: PT_PT_SESSIONS FK_pt_sessions_trainer; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PT_PT_SESSIONS"
    ADD CONSTRAINT "FK_pt_sessions_trainer" FOREIGN KEY (trainer_id) REFERENCES public."PT_TRAINERS"(id);


--
-- Name: PT_PT_SESSIONS FK_pt_sessions_workout_session; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PT_PT_SESSIONS"
    ADD CONSTRAINT "FK_pt_sessions_workout_session" FOREIGN KEY (workout_session_id) REFERENCES public."WORKOUTS_WORKOUT_SESSIONS"(id) ON DELETE SET NULL;


--
-- Name: PT_TRAINERS FK_pt_trainers_branch; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PT_TRAINERS"
    ADD CONSTRAINT "FK_pt_trainers_branch" FOREIGN KEY (branch_id) REFERENCES public."TENANCY_BRANCHES"(id);


--
-- Name: PT_TRAINERS FK_pt_trainers_organization; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PT_TRAINERS"
    ADD CONSTRAINT "FK_pt_trainers_organization" FOREIGN KEY (organization_id) REFERENCES public."TENANCY_ORGANIZATIONS"(id);


--
-- Name: PT_TRAINERS FK_pt_trainers_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."PT_TRAINERS"
    ADD CONSTRAINT "FK_pt_trainers_user" FOREIGN KEY (user_id) REFERENCES public."IDENTITY_USERS"(id) ON DELETE SET NULL;


--
-- Name: FINANCE_RENEWAL_RECONCILIATION_OBSERVATIONS FK_renewal_reconciliation_payment; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_RENEWAL_RECONCILIATION_OBSERVATIONS"
    ADD CONSTRAINT "FK_renewal_reconciliation_payment" FOREIGN KEY (organization_id, payment_id) REFERENCES public."FINANCE_PAYMENTS"(organization_id, id);


--
-- Name: FINANCE_SETTLEMENT_DISCREPANCIES FK_settlement_discrepancy_operation; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_SETTLEMENT_DISCREPANCIES"
    ADD CONSTRAINT "FK_settlement_discrepancy_operation" FOREIGN KEY (organization_id, provider_operation_id) REFERENCES public."FINANCE_PAYMENT_PROVIDER_OPERATIONS"(organization_id, id);


--
-- Name: FINANCE_SETTLEMENT_DISCREPANCY_JOURNAL FK_settlement_journal_case; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_SETTLEMENT_DISCREPANCY_JOURNAL"
    ADD CONSTRAINT "FK_settlement_journal_case" FOREIGN KEY (organization_id, discrepancy_id) REFERENCES public."FINANCE_SETTLEMENT_DISCREPANCIES"(organization_id, id);


--
-- Name: FINANCE_SETTLEMENT_DISCREPANCY_JOURNAL FK_settlement_journal_evidence; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."FINANCE_SETTLEMENT_DISCREPANCY_JOURNAL"
    ADD CONSTRAINT "FK_settlement_journal_evidence" FOREIGN KEY (organization_id, discrepancy_id, evidence_id) REFERENCES public."FINANCE_SETTLEMENT_DISCREPANCY_JOURNAL"(organization_id, discrepancy_id, id);


--
-- Name: LOYALTY_DELIVERY_IDENTITIES LOYALTY_DELIVERY_IDENTITIES_organization_id_source_event_i_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LOYALTY_DELIVERY_IDENTITIES"
    ADD CONSTRAINT "LOYALTY_DELIVERY_IDENTITIES_organization_id_source_event_i_fkey" FOREIGN KEY (organization_id, source_event_id) REFERENCES public."LOYALTY_ACTIVITY_RECEIPTS"(organization_id, source_event_id);


--
-- Name: LOYALTY_TRANSACTIONS LOYALTY_TRANSACTIONS_account_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."LOYALTY_TRANSACTIONS"
    ADD CONSTRAINT "LOYALTY_TRANSACTIONS_account_id_fkey" FOREIGN KEY (account_id) REFERENCES public."LOYALTY_ACCOUNTS"(id) ON DELETE CASCADE;


--
-- Name: WORKOUTS_WORKOUT_SESSIONS WORKOUTS_WORKOUT_SESSIONS_assignment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WORKOUTS_WORKOUT_SESSIONS"
    ADD CONSTRAINT "WORKOUTS_WORKOUT_SESSIONS_assignment_id_fkey" FOREIGN KEY (assignment_id) REFERENCES public."WORKOUTS_WORKOUT_PLAN_ASSIGNMENTS"(id) ON DELETE SET NULL;


--
-- Name: WORKOUTS_WORKOUT_SESSIONS WORKOUTS_WORKOUT_SESSIONS_template_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WORKOUTS_WORKOUT_SESSIONS"
    ADD CONSTRAINT "WORKOUTS_WORKOUT_SESSIONS_template_id_fkey" FOREIGN KEY (template_id) REFERENCES public."WORKOUTS_WORKOUT_TEMPLATES"(id) ON DELETE SET NULL;


--
-- Name: WORKOUTS_WORKOUT_SESSION_EXERCISES WORKOUTS_WORKOUT_SESSION_EXERCISES_exercise_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WORKOUTS_WORKOUT_SESSION_EXERCISES"
    ADD CONSTRAINT "WORKOUTS_WORKOUT_SESSION_EXERCISES_exercise_id_fkey" FOREIGN KEY (exercise_id) REFERENCES public."WORKOUTS_EXERCISES"(id) ON DELETE RESTRICT;


--
-- Name: WORKOUTS_WORKOUT_SESSION_EXERCISES WORKOUTS_WORKOUT_SESSION_EXERCISES_session_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WORKOUTS_WORKOUT_SESSION_EXERCISES"
    ADD CONSTRAINT "WORKOUTS_WORKOUT_SESSION_EXERCISES_session_id_fkey" FOREIGN KEY (session_id) REFERENCES public."WORKOUTS_WORKOUT_SESSIONS"(id) ON DELETE CASCADE;


--
-- Name: WORKOUTS_WORKOUT_TEMPLATE_EXERCISES WORKOUTS_WORKOUT_TEMPLATE_EXERCISES_exercise_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WORKOUTS_WORKOUT_TEMPLATE_EXERCISES"
    ADD CONSTRAINT "WORKOUTS_WORKOUT_TEMPLATE_EXERCISES_exercise_id_fkey" FOREIGN KEY (exercise_id) REFERENCES public."WORKOUTS_EXERCISES"(id) ON DELETE RESTRICT;


--
-- Name: WORKOUTS_WORKOUT_TEMPLATE_EXERCISES WORKOUTS_WORKOUT_TEMPLATE_EXERCISES_template_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."WORKOUTS_WORKOUT_TEMPLATE_EXERCISES"
    ADD CONSTRAINT "WORKOUTS_WORKOUT_TEMPLATE_EXERCISES_template_id_fkey" FOREIGN KEY (template_id) REFERENCES public."WORKOUTS_WORKOUT_TEMPLATES"(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--


