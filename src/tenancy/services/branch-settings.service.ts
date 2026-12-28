import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Branch } from '../entities/branch.entity';
import { TenantSettings } from '../entities/tenant-settings.entity';
import { BranchSettings } from '../entities/branch-settings.entity';
import { BranchSettingsHistory } from '../entities/branch-settings-history.entity';
import { UpdateBranchSettingsDto } from '../dto/update-branch-settings.dto';
export { UpdateBranchSettingsDto } from '../dto/update-branch-settings.dto';

export interface EffectiveSettings {
  time_zone: string | null;
  locale: string | null;
  currency: string | null;
}

export interface MergedBranchSettings {
  effective: EffectiveSettings;
  overrides: {
    time_zone: boolean;
    locale: boolean;
    currency: boolean;
  };
}

@Injectable()
export class BranchSettingsService {
  private readonly logger = new Logger(BranchSettingsService.name);

  constructor(
    @InjectRepository(Branch)
    private readonly branchRepository: Repository<Branch>,
    @InjectRepository(BranchSettings)
    private readonly branchSettingsRepository: Repository<BranchSettings>,
    @InjectRepository(TenantSettings)
    private readonly tenantSettingsRepository: Repository<TenantSettings>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Resolve the authorized org, confirm the branch exists and belongs to it,
   * then merge: branch override wins, else org TenantSettings, else null.
   * Returns both the effective values and a per-field override flag so the
   * consumer can render "override" vs "inherited" in a settings UI.
   *
   * `branchId === null` is the org-wide path (AI reports pass null to mean
   * "no single branch"): there is no branch to own, so no branch check runs.
   */
  async getEffective(
    authorizedOrgId: string,
    branchId: string | null,
  ): Promise<MergedBranchSettings> {
    // Ownership, with the same predicate and the same answer as update() below:
    // the branch must exist, be active, and belong to the AUTHORIZED
    // organization. Before this check the org fallback answered 200 for a
    // branch belonging to another tenant, and for a branch that does not exist,
    // so GET and PATCH disagreed about which branches a caller may address.
    if (branchId) {
      const branch = await this.branchRepository.findOne({
        where: {
          id: branchId,
          organization_id: authorizedOrgId,
          is_active: true,
        },
      });
      if (!branch) {
        throw new NotFoundException(
          'Branch not found or not owned by organization',
        );
      }
    }

    // Fallback to the org-wide tenant settings when there is no authorized
    // context (legacy or unauthenticated callers). Strictly org-scoped and
    // never trusts the client-supplied branch/org ids for authorization.
    const orgSettings = await this.tenantSettingsRepository.findOne({
      where: { organization_id: authorizedOrgId },
    });

    // When branchId is null (org-wide report), no branch override exists, so
    // fall through entirely to org settings.
    const branchRow = branchId
      ? await this.branchSettingsRepository.findOne({
          where: { branch_id: branchId, organization_id: authorizedOrgId },
        })
      : null;

    const effective: EffectiveSettings = {
      time_zone: branchRow?.time_zone ?? orgSettings?.time_zone ?? null,
      locale: branchRow?.locale ?? orgSettings?.locale ?? null,
      currency: branchRow?.currency ?? orgSettings?.currency ?? null,
    };

    const overrides = {
      time_zone: branchRow?.time_zone != null,
      locale: branchRow?.locale != null,
      currency: branchRow?.currency != null,
    };

    return { effective, overrides };
  }

  async update(
    authorizedOrgId: string,
    branchId: string,
    dto: UpdateBranchSettingsDto,
    changedBy?: string | null,
  ): Promise<MergedBranchSettings> {
    // Ownership + authorization, verbatim from BranchesService.update():
    //   1. resolveAuthorizedOrg() (tenant-context, already established by the
    //      controller's requireOrganizationAccess guard)
    //   2. look up the branch scoped to that org; 404 if not found/owned.
    //
    // The settings row and its audit row commit in ONE transaction. Locking the
    // scoped branch row FOR UPDATE serializes every PATCH for this branch — it
    // exists even before the first settings row, so concurrent first-time
    // creation is serialized too rather than racing two INSERTs. Without this
    // lock a transaction alone still lets two PATCHes read the same previous
    // row and write stale full-row values and stale history deltas.
    const orgId = authorizedOrgId;
    await this.dataSource.transaction(async (manager) => {
      const branch = await manager.getRepository(Branch).findOne({
        where: { id: branchId, organization_id: orgId, is_active: true },
        lock: { mode: 'pessimistic_write' },
      });
      if (!branch) {
        throw new NotFoundException(
          'Branch not found or not owned by organization',
        );
      }

      const settingsRepository = manager.getRepository(BranchSettings);
      const previous = await settingsRepository.findOne({
        where: { branch_id: branchId, organization_id: orgId },
      });

      // Omitted fields keep the previous stored value (PATCH semantics, not
      // PUT). Explicit null is a value: it clears the override.
      const nextValues = {
        time_zone:
          dto.time_zone !== undefined
            ? dto.time_zone
            : (previous?.time_zone ?? null),
        locale:
          dto.locale !== undefined ? dto.locale : (previous?.locale ?? null),
        currency:
          dto.currency !== undefined
            ? dto.currency
            : (previous?.currency ?? null),
      };

      await settingsRepository.save({
        // Carry the previous row's id so TypeORM updates instead of inserting.
        ...(previous ? { id: previous.id } : {}),
        branch_id: branchId,
        organization_id: orgId,
        ...nextValues,
      });

      // Diff only the fields PRESENT in this PATCH whose value changed. The
      // delta is derived from the loaded previous row and the request, never
      // from save()'s return object (which omits untouched columns and would
      // fabricate `to: null` entries).
      const delta = this.computeDelta(previous, dto);
      if (Object.keys(delta).length > 0) {
        await manager.getRepository(BranchSettingsHistory).save({
          branch_id: branchId,
          organization_id: orgId,
          changed_by: changedBy ?? null,
          changes: delta,
        });
      }
    });

    return this.getEffective(orgId, branchId);
  }

  private computeDelta(
    previous: BranchSettings | null,
    dto: UpdateBranchSettingsDto,
  ): Record<string, { from: unknown; to: unknown }> {
    const delta: Record<string, { from: unknown; to: unknown }> = {};
    const fields: Array<'time_zone' | 'locale' | 'currency'> = [
      'time_zone',
      'locale',
      'currency',
    ];
    for (const field of fields) {
      if (dto[field] === undefined) continue;
      const prev = previous?.[field] ?? null;
      const next = dto[field] ?? null;
      if (!Object.is(prev, next)) {
        delta[field] = { from: prev, to: next };
      }
    }
    return delta;
  }
}
