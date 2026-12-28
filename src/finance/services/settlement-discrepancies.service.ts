import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { TenantContextService } from '../../shared/tenant/tenant-context.service';
import { QuerySettlementDiscrepancyDto, ResolveSettlementDiscrepancyDto } from '../dto/settlement-discrepancy.dto';
import { DISCREPANCIES, DISCREPANCY_JOURNAL, settlementEntryKey } from '../settlement-discrepancy';

export interface Discrepancy {
  id: string;
  providerOperationId: string;
  status: 'open' | 'resolved';
  revision: number;
  createdAt: Date;
}

export interface Resolution {
  actorId: string;
  reason: string;
  evidenceIds: string[];
  expectedRevision: number;
  status: 'resolved';
  revision: number;
}

const summary = 'id, provider_operation_id AS "providerOperationId", status, revision, created_at AS "createdAt"';

@Injectable()
export class SettlementDiscrepanciesService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource, private readonly tenant: TenantContextService) {}

  private async organization(): Promise<string> {
    await this.tenant.assertAuthenticated();
    const current = await this.tenant.getCurrentOrganizationId();
    if (current) return current;
    const requested = await this.tenant.getRequestedOrganizationId();
    if (!requested) throw new ForbiddenException('Organization context required');
    return this.tenant.requireOrganizationAccess(requested);
  }

  async findAll({ page, limit }: QuerySettlementDiscrepancyDto) {
    const org = await this.organization();
    return this.dataSource.query<Discrepancy[]>(`
      SELECT ${summary} FROM ${DISCREPANCIES}
      WHERE organization_id = $1 AND status <> 'provisional'
      ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3
    `, [org, limit, (page - 1) * limit]);
  }

  private async findCase(manager: EntityManager, org: string, id: string, lock = false): Promise<Discrepancy> {
    const [item] = await manager.query<Discrepancy[]>(`
      SELECT ${summary} FROM ${DISCREPANCIES}
      WHERE organization_id = $1 AND id = $2 AND status <> 'provisional' ${lock ? 'FOR UPDATE' : ''}
    `, [org, id]);
    if (!item) throw new NotFoundException('Settlement discrepancy not found');
    return item;
  }

  async findOne(id: string) {
    const org = await this.organization();
    return this.dataSource.transaction('REPEATABLE READ', async manager => {
      const item = await this.findCase(manager, org, id);
      const journal = await manager.query(`
        SELECT e.id, e.kind, e.facts - 'fingerprint' AS facts, e.created_at AS "createdAt" FROM ${DISCREPANCY_JOURNAL} e
        WHERE e.organization_id = $1 AND e.discrepancy_id = $2 AND (e.kind = 'resolution' OR
          (e.kind = 'evidence' AND EXISTS (SELECT 1 FROM ${DISCREPANCY_JOURNAL} c
            WHERE c.organization_id = e.organization_id AND c.discrepancy_id = e.discrepancy_id
              AND c.kind = 'confirmation' AND c.evidence_id = e.id)))
        ORDER BY e.created_at, e.id
      `, [org, id]);
      return { ...item, journal };
    });
  }

  async resolve(id: string, key: string | undefined, dto: ResolveSettlementDiscrepancyDto) {
    if (!key || !/^[A-Za-z0-9._:-]{1,128}$/.test(key)) throw new BadRequestException('Invalid Idempotency-Key');
    const org = await this.organization();
    const actorId = await this.tenant.assertAuthenticated();
    const evidenceIds = Array.from(new Set(dto.evidenceIds.map(ref => ref.toLowerCase()))).sort();
    const input = { actorId, reason: dto.reason, evidenceIds, expectedRevision: dto.expectedRevision };
    const fingerprint = settlementEntryKey(actorId, dto.reason, dto.expectedRevision, ...evidenceIds);
    return this.dataSource.transaction(async manager => {
      const item = await this.findCase(manager, org, id, true);
      const entryKey = settlementEntryKey(key);
      const [previous] = await manager.query<{ facts: Resolution & { fingerprint: string } }[]>(`
        SELECT facts FROM ${DISCREPANCY_JOURNAL}
        WHERE organization_id = $1 AND discrepancy_id = $2 AND kind = 'resolution' AND entry_key = $3
      `, [org, id, entryKey]);
      if (previous) {
        if (previous.facts.fingerprint !== fingerprint) throw new ConflictException('Idempotency-Key already used');
        const { fingerprint: _fingerprint, ...replay } = previous.facts;
        return replay;
      }
      if (item.status !== 'open' || item.revision !== dto.expectedRevision) {
        throw new ConflictException('Settlement discrepancy changed');
      }
      const confirmed = await manager.query<{ evidence_id: string }[]>(`
        SELECT evidence_id FROM ${DISCREPANCY_JOURNAL}
        WHERE organization_id = $1 AND discrepancy_id = $2 AND kind = 'confirmation' AND evidence_id = ANY($3::uuid[])
      `, [org, id, evidenceIds]);
      if (confirmed.length !== evidenceIds.length) throw new BadRequestException('Invalid discrepancy evidence reference');
      const resolution: Resolution = { ...input, status: 'resolved', revision: item.revision + 1 };
      await manager.query(`
        INSERT INTO ${DISCREPANCY_JOURNAL} (organization_id, discrepancy_id, kind, entry_key, facts)
        VALUES ($1,$2,'resolution',$3,$4::jsonb)
      `, [org, id, entryKey, { ...resolution, fingerprint }]);
      await manager.query(`UPDATE ${DISCREPANCIES} SET status = 'resolved', revision = $3
        WHERE organization_id = $1 AND id = $2`, [org, id, resolution.revision]);
      return resolution;
    });
  }
}
