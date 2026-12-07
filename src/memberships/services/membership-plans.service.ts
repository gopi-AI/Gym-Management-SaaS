import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { DataSource, Repository, IsNull } from 'typeorm';
import { MembershipPlan } from '../entities/membership-plan.entity';
import { CreateMembershipPlanDto } from '../dto/create-membership-plan.dto';
import { UpdateMembershipPlanDto } from '../dto/update-membership-plan.dto';
import { QueryMembershipPlanDto } from '../dto/query-membership-plan.dto';
import { TenantContextService } from '../../shared/tenant/tenant-context.service';
import {
  lockOrganizationBillingCurrencyForWrite,
  ORGANIZATION_CURRENCY_MISMATCH_MESSAGE,
} from '../../shared/currency/organization-currency';

@Injectable()
export class MembershipPlansService {
  constructor(
    @InjectRepository(MembershipPlan)
    private readonly planRepository: Repository<MembershipPlan>,
    private readonly tenantContextService: TenantContextService,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Resolve the authorized organization ID from the tenant context.
   * Follows the same pattern as BranchesService.resolveAuthorizedOrg().
   */
  private async resolveAuthorizedOrg(): Promise<string> {
    const currentOrgId = await this.tenantContextService.getCurrentOrganizationId();
    if (currentOrgId) {
      return currentOrgId;
    }
    const requestedOrgId =
      await this.tenantContextService.getRequestedOrganizationId();
    if (!requestedOrgId) {
      throw new ForbiddenException('Organization context required');
    }
    return this.tenantContextService.requireOrganizationAccess(requestedOrgId);
  }

  async findAll(
    query: QueryMembershipPlanDto,
  ): Promise<{ data: MembershipPlan[]; total: number; page: number; limit: number }> {
    const organizationId = await this.resolveAuthorizedOrg();
    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const where: any = {
      organization_id: organizationId,
      deleted_at: IsNull(),
    };
    if (query.is_active !== undefined) {
      where.is_active = query.is_active;
    }

    const [data, total] = await this.planRepository.findAndCount({
      where,
      order: { name: 'ASC' },
      take: limit,
      skip,
    });

    return { data, total, page, limit };
  }

  async findOne(id: string): Promise<MembershipPlan> {
    const organizationId = await this.resolveAuthorizedOrg();
    const plan = await this.planRepository.findOne({
      where: { id, organization_id: organizationId, deleted_at: IsNull() } as any,
    });
    if (!plan) {
      throw new NotFoundException('Membership plan not found');
    }
    return plan;
  }

  async create(dto: CreateMembershipPlanDto): Promise<MembershipPlan> {
    const organizationId = await this.resolveAuthorizedOrg();
    // WP-04C2-P3 (D-3): a NEW plan must be priced in the authoritative billing
    // currency. Resolved under the organization lock so it cannot be a stale read.
    return this.dataSource.transaction(async (manager) => {
      const billingCurrency = await lockOrganizationBillingCurrencyForWrite(manager, organizationId);
      if (billingCurrency != null && dto.currency != null && dto.currency !== billingCurrency) {
        throw new BadRequestException(ORGANIZATION_CURRENCY_MISMATCH_MESSAGE);
      }
      const repository = manager.getRepository(MembershipPlan);
      const plan = repository.create({
        ...dto,
        organization_id: organizationId,
        is_active: true,
      } as any);
      const saved = await repository.save(plan);
      return Array.isArray(saved) ? saved[0] : saved;
    });
  }

  async update(id: string, dto: UpdateMembershipPlanDto): Promise<MembershipPlan> {
    const organizationId = await this.resolveAuthorizedOrg();
    const plan = await this.planRepository.findOne({
      where: { id, organization_id: organizationId, deleted_at: IsNull() } as any,
    });
    if (!plan) {
      throw new NotFoundException('Membership plan not found');
    }

    // WP-04C2-P3 (D-3): an existing plan's currency must not be relabelled — that
    // would relabel its stored price without a redenomination. Other edits
    // (including on a legacy-incompatible plan) are untouched and remain allowed.
    if (dto.currency !== undefined && dto.currency !== plan.currency) {
      throw new BadRequestException(ORGANIZATION_CURRENCY_MISMATCH_MESSAGE);
    }

    await this.planRepository.update(
      { id, organization_id: organizationId },
      dto as any,
    );

    return this.findOne(id);
  }
}