import { Injectable, forwardRef } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Organization } from '../entities/organization.entity';
import { CreateOrganizationDto } from '../dto/create-organization.dto';
import { UpdateOrganizationDto } from '../dto/update-organization.dto';
import { TenantContextService } from '../../shared/tenant/tenant-context.service';
import {
  assertOrganizationCurrencyChangeAllowed,
  lockOrganizationBillingCurrencyForChange,
} from '../../shared/currency/organization-currency';

@Injectable()
export class OrganizationsService {
  constructor(
    @InjectRepository(Organization)
    private readonly organizationRepository: Repository<Organization>,
    private readonly tenantContextService: TenantContextService,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async findAll(): Promise<Organization[]> {
    return this.organizationRepository.find({
      where: { is_active: true },
      order: { name: 'ASC' },
    });
  }

  async findOne(id: string): Promise<Organization | null> {
    return this.organizationRepository.findOne({
      where: { id, is_active: true },
    });
  }

  async create(dto: CreateOrganizationDto): Promise<Organization> {
    const organization = this.organizationRepository.create({
      ...dto,
      is_active: dto.is_active ?? true,
    });
    const saved = await this.organizationRepository.save(organization);
    return Array.isArray(saved) ? saved[0] : saved;
  }

  /**
   * Update an organization (WP-04C2-P3).
   *
   * A change to the authoritative billing currency (`currency`) is coordinated
   * with every applicable monetary writer (CUR-03, D-1..D-5): the organization
   * row is locked FOR UPDATE, applicable financial history is counted under that
   * lock, and the change is refused once any exists. Non-currency edits (and a
   * same-currency submission) keep the original, unguarded path.
   */
  async update(id: string, dto: UpdateOrganizationDto): Promise<Organization | null> {
    if (dto.currency === undefined) {
      await this.organizationRepository.update(id, dto);
      return this.findOne(id);
    }
    return this.dataSource.transaction(async (manager) => {
      // Lock BEFORE reading history so the count sees writers that committed
      // while this transaction was waiting (READ COMMITTED, per-statement snapshot).
      const currentCurrency = await lockOrganizationBillingCurrencyForChange(manager, id);
      await assertOrganizationCurrencyChangeAllowed(manager, id, currentCurrency, dto.currency);
      await manager.getRepository(Organization).update(id, dto);
      return this.findOne(id);
    });
  }

  async remove(id: string): Promise<void> {
    await this.organizationRepository.update(id, { is_active: false });
  }

  async getCurrent(): Promise<Organization | null> {
    const orgId = await this.tenantContextService.getCurrentOrganizationId();
    if (!orgId) {
      return null;
    }
    return this.findOne(orgId);
  }
}