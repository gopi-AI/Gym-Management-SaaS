import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

type CommonFinding = { organization_id: string };
type ScanFinding =
  | CommonFinding & { payment_id: string; finding_code: 'invalid_version' | 'missing_evidence' |
      'inconsistent_provenance' | 'terminal_without_definitive_observation' }
  | CommonFinding & { observation_id: string; finding_code: 'missing_operation_link' };

@Injectable()
export class ProviderInvariantDetectorService {
  private readonly logger = new Logger(ProviderInvariantDetectorService.name);

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** Caller supplies either an already authorized tenant or the scheduled maintenance scope. */
  async scan(scope: { organizationId: string } | { fleetMaintenance: true }): Promise<ScanFinding[]> {
    const organizationId = 'organizationId' in scope ? scope.organizationId : null;
    const rows: (ScanFinding & { payment_id: string | null; observation_id: string | null })[] = await this.dataSource.query(`
      WITH payment_bindings AS (
        SELECT p.id, p.organization_id, p.interaction_evidence_version AS version, p.operation_kind AS kind,
          p.status, binding.total, binding.consistent, binding.terminal_evidence
        FROM "FINANCE_PAYMENTS" p
        CROSS JOIN LATERAL (
          SELECT count(*) AS total, count(*) FILTER (WHERE c1b_binding_matches(b, p)) AS consistent,
            coalesce(bool_or(c1b_binding_matches(b, p) AND c1b_has_definitive_observation(
              b, CASE p.status WHEN 'succeeded' THEN 'terminal_success' WHEN 'failed' THEN 'terminal_decline' END
            )), false) AS terminal_evidence
          FROM "FINANCE_PAYMENT_PROVIDER_OPERATIONS" b WHERE b.payment_id = p.id
        ) binding
        WHERE ($1::uuid IS NULL OR p.organization_id = $1)
      )
      SELECT organization_id, id AS payment_id, NULL::uuid AS observation_id, finding_code
      FROM payment_bindings
      CROSS JOIN LATERAL (VALUES
        ('invalid_version', kind <> 'manual' AND version IS NOT NULL AND version <> 1),
        ('missing_evidence', kind <> 'manual' AND version = 1 AND total = 0),
        ('inconsistent_provenance', ((kind = 'manual' OR version IS NULL) AND total > 0)
          OR (kind <> 'manual' AND version = 1 AND total > 0 AND (total <> 1 OR consistent <> 1))),
        ('terminal_without_definitive_observation', kind <> 'manual' AND version IS NOT NULL
          AND status IN ('succeeded', 'failed') AND (total <> 1 OR NOT terminal_evidence))
      ) findings(finding_code, applies) WHERE applies
      UNION ALL
      SELECT d.organization_id, NULL::uuid, d.id, 'missing_operation_link'
      FROM "FINANCE_PAYMENT_PROVIDER_OBSERVATIONS" d
      WHERE d.organization_id IS NOT NULL AND ($1::uuid IS NULL OR d.organization_id = $1)
        AND NOT EXISTS (SELECT 1 FROM "FINANCE_PAYMENT_PROVIDER_OPERATIONS" b
          WHERE b.id = d.provider_operation_id AND b.organization_id = d.organization_id)
      ORDER BY organization_id, payment_id, observation_id, finding_code
    `, [organizationId]);
    return rows.map((row) => {
      const finding = row.finding_code === 'missing_operation_link'
        ? { organization_id: row.organization_id, observation_id: row.observation_id!, finding_code: row.finding_code }
        : { organization_id: row.organization_id, payment_id: row.payment_id!, finding_code: row.finding_code };
      this.logger.warn(finding);
      return finding;
    });
  }
}
