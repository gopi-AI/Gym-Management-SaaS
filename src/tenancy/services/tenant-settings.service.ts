import { ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TenantSettings } from '../entities/tenant-settings.entity';
import { isUniqueViolation } from '../../shared/utils/unique-violation';

const TENANT_SETTINGS_ORGANIZATION_UNIQUE =
  'UQ_tenancy_tenant_settings_organization_id';
export const TENANT_SETTINGS_ALREADY_EXISTS =
  'Tenant settings already exist for this organization';

function isOrganizationUniquenessViolation(error: unknown): boolean {
  if (!isUniqueViolation(error)) return false;
  const failure = error as {
    constraint?: string;
    driverError?: { constraint?: string };
  };
  return (
    (failure?.driverError?.constraint ?? failure?.constraint) ===
    TENANT_SETTINGS_ORGANIZATION_UNIQUE
  );
}

@Injectable()
export class TenantSettingsService {
  constructor(
    @InjectRepository(TenantSettings)
    private readonly tenantSettingsRepository: Repository<TenantSettings>,
  ) {}

  async findOne(organizationId: string): Promise<TenantSettings | null> {
    return this.tenantSettingsRepository.findOne({
      where: { organization_id: organizationId },
    });
  }

  async create(organizationId: string, dto: {
    time_zone: string;
    locale: string;
    currency: string;
  }): Promise<TenantSettings> {
    const settings = this.tenantSettingsRepository.create({
      organization_id: organizationId,
      ...dto,
      is_active: true,
    });
    try {
      return await this.tenantSettingsRepository.save(settings);
    } catch (error) {
      if (isOrganizationUniquenessViolation(error)) {
        throw new ConflictException(TENANT_SETTINGS_ALREADY_EXISTS);
      }
      throw error;
    }
  }

  async update(organizationId: string, dto: {
    time_zone?: string;
    locale?: string;
    currency?: string;
  }): Promise<TenantSettings | null> {
    await this.tenantSettingsRepository.update(
      { organization_id: organizationId },
      dto,
    );
    return this.findOne(organizationId);
  }
}