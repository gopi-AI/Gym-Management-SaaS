import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, IsNull, Repository } from 'typeorm';
import { TenantContextService } from '../../shared/tenant/tenant-context.service';
import { OutboxService } from '../../shared/outbox/outbox.service';
import { MembersService } from '../../members/services/members.service';
import { Lead } from '../entities/lead.entity';
import { LeadSource } from '../entities/lead-source.entity';
import { LeadStage } from '../entities/lead-stage.entity';
import { LeadActivity } from '../entities/lead-activity.entity';
import { Conversion } from '../entities/conversion.entity';
import { CreateActivityDto, CreateLeadDto, ListLeadsDto, UpdateLeadDto } from '../dto/lead.dto';
import { CRM_EVENT_TYPES, CRM_EVENT_VERSION, CRM_LEAD_STATUS } from '../crm.constants';
import { isUniqueViolation } from '../../shared/utils/unique-violation';

const CONVERSION_CONFLICT = 'Lead has already been converted';
const CONVERSION_INDEX = 'UQ_crm_conversions_org_lead';

function rethrowConversionError(error: unknown): never {
  const failure = error as { constraint?: string; driverError?: { constraint?: string } };
  if (isUniqueViolation(error) && (failure?.driverError?.constraint ?? failure?.constraint) === CONVERSION_INDEX) {
    throw new ConflictException(CONVERSION_CONFLICT);
  }
  throw error;
}

@Injectable()
export class CrmService {
  constructor(
    @InjectRepository(Lead) private readonly leads: Repository<Lead>,
    @InjectRepository(LeadSource) private readonly sources: Repository<LeadSource>,
    @InjectRepository(LeadStage) private readonly stages: Repository<LeadStage>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tenant: TenantContextService,
    private readonly outbox: OutboxService,
    private readonly members: MembersService,
  ) {}

  /**
   * Authorized organization for the current request — the same shape every other
   * tenant module uses. `TenantContextInterceptor` records only the *requested*
   * organization; the authorized `organizationId` is set by
   * `requireOrganizationAccess`, so the fallback below is what authorizes the
   * request rather than a redundant check.
   */
  private async org(): Promise<string> {
    const currentOrgId = await this.tenant.getCurrentOrganizationId();
    if (currentOrgId) return currentOrgId;
    const requestedOrgId = await this.tenant.getRequestedOrganizationId();
    if (!requestedOrgId) throw new ForbiddenException('Organization context required');
    return this.tenant.requireOrganizationAccess(requestedOrgId);
  }
  private async branch(org: string, id: string) { await this.tenant.requireBranchAccess(org, id); }
  private async lead(id: string, organizationId: string, repository = this.leads, lock?: 'pessimistic_write' | 'for_no_key_update'): Promise<Lead> {
    const lead = await repository.findOne({
      where: { id, organization_id: organizationId },
      ...(lock ? { lock: { mode: lock } } : {}),
    });
    if (!lead) throw new NotFoundException('Lead not found');
    return lead;
  }

  async list(dto: ListLeadsDto) { const org = await this.org(); if (dto.branch_id) await this.branch(org, dto.branch_id); const [data,total] = await this.leads.findAndCount({ where: { organization_id: org, ...(dto.branch_id ? { branch_id: dto.branch_id } : {}), ...(dto.status ? { status: dto.status } : {}) }, order: { created_at: 'DESC' }, take: dto.limit, skip: (dto.page - 1) * dto.limit }); return { data, total, page: dto.page, limit: dto.limit }; }
  async findOne(id: string) { return this.lead(id, await this.org()); }
  async create(dto: CreateLeadDto): Promise<Lead> {
    const org = await this.org();
    await this.branch(org, dto.branch_id);
    await this.validateRefs(org, dto.source_id, dto.stage_id);
    return this.dataSource.transaction(async manager => {
      const leads = manager.getRepository(Lead);
      const lead = await leads.save(leads.create({ ...dto, organization_id: org, status: CRM_LEAD_STATUS.NEW }));
      await this.outbox.saveEventEnvelope(
        CRM_EVENT_TYPES.LEAD_CREATED, CRM_EVENT_VERSION, org,
        { leadId: lead.id, organizationId: org, branchId: lead.branch_id, sourceId: lead.source_id, status: lead.status },
        undefined, undefined, manager,
      );
      return lead;
    });
  }

  async update(id: string, dto: UpdateLeadDto): Promise<Lead> {
    const org = await this.org();
    return this.dataSource.transaction(async manager => {
      const leads = manager.getRepository(Lead);
      const lead = await this.lead(id, org, leads, 'pessimistic_write');
      await this.validateRefs(org, dto.source_id, dto.stage_id, manager);
      const previous = lead.status;
      if (dto.status !== undefined && dto.status !== previous &&
          (dto.status === CRM_LEAD_STATUS.CONVERTED || await this.hasConversion(lead, manager))) {
        throw new ConflictException('Only lead conversion may change converted status');
      }
      Object.assign(lead, dto);
      const saved = await leads.save(lead);
      if (previous !== saved.status && saved.status === CRM_LEAD_STATUS.QUALIFIED) {
        await this.outbox.saveEventEnvelope(
          CRM_EVENT_TYPES.LEAD_QUALIFIED, CRM_EVENT_VERSION, org,
          { leadId: saved.id, organizationId: org, stage: saved.status, qualifiedAt: new Date().toISOString() },
          undefined, undefined, manager,
        );
      }
      return saved;
    });
  }

  async pipeline() { const org = await this.org(); return this.stages.find({ where: { organization_id: org }, order: { sort_order: 'ASC' } }); }

  async addActivity(id: string, dto: CreateActivityDto): Promise<LeadActivity> {
    const org = await this.org();
    const actor = await this.tenant.getCurrentUserId();
    return this.dataSource.transaction(async manager => {
      await this.lead(id, org, manager.getRepository(Lead));
      const activities = manager.getRepository(LeadActivity);
      const activity = await activities.save(activities.create({
        ...dto, lead_id: id, organization_id: org, created_by: actor,
      }));
      await this.outbox.saveEventEnvelope(
        CRM_EVENT_TYPES.LEAD_CONTACTED, CRM_EVENT_VERSION, org,
        { leadId: id, organizationId: org, activityId: activity.id, activityType: activity.activity_type, occurredAt: activity.occurred_at.toISOString() },
        undefined, undefined, manager,
      );
      return activity;
    });
  }

  async convert(id: string) {
    const organizationId = await this.org();
    return this.dataSource.transaction(async manager => {
      const leads = manager.getRepository(Lead);
      const conversions = manager.getRepository(Conversion);
      // Serialize with ordinary PATCH while allowing lead-child FK key-share locks.
      const lead = await this.lead(id, organizationId, leads, 'for_no_key_update');
      if (await this.hasConversion(lead, manager)) {
        throw new ConflictException(CONVERSION_CONFLICT);
      }

      const member = await this.members.create({
        first_name: lead.first_name,
        last_name: lead.last_name,
        phone: lead.phone || undefined,
        email: lead.email || undefined,
        branch_id: lead.branch_id,
      }, manager);

      const conversion = await conversions.save(conversions.create({
        organization_id: organizationId,
        lead_id: lead.id,
        member_id: member.id,
        membership_id: null,
      }));
      const updated = await leads.update(
        { id, organization_id: organizationId, status: lead.status, member_id: IsNull() },
        { member_id: member.id, status: CRM_LEAD_STATUS.CONVERTED },
      );
      if (updated.affected !== 1) throw new ConflictException(CONVERSION_CONFLICT);
      const savedLead = await this.lead(id, organizationId, leads);

      await this.outbox.saveEventEnvelope(
        CRM_EVENT_TYPES.MEMBER_CONVERTED, CRM_EVENT_VERSION, organizationId,
        { lead_id: savedLead.id, member_id: member.id, organization_id: organizationId },
        conversion.id, undefined, manager,
      );

      return { lead: savedLead, member, conversion };
    }).catch(rethrowConversionError);
  }

  private async hasConversion(lead: Lead, manager: EntityManager): Promise<boolean> {
    return lead.status === CRM_LEAD_STATUS.CONVERTED || Boolean(lead.member_id) ||
      manager.getRepository(Conversion).existsBy({ organization_id: lead.organization_id, lead_id: lead.id });
  }

  private async validateRefs(org: string, sourceId?: string, stageId?: string, manager?: EntityManager): Promise<void> {
    const sources = manager?.getRepository(LeadSource) ?? this.sources;
    const stages = manager?.getRepository(LeadStage) ?? this.stages;
    if (sourceId && !(await sources.findOne({ where: { id: sourceId, organization_id: org } }))) {
      throw new ForbiddenException('Lead source is not in the authorized organization');
    }
    if (stageId && !(await stages.findOne({ where: { id: stageId, organization_id: org } }))) {
      throw new ForbiddenException('Lead stage is not in the authorized organization');
    }
  }
}
