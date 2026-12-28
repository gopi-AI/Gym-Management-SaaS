import { Reflector } from '@nestjs/core';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { TenantSettingsController } from './tenant-settings.controller';
import { TenantSettingsService, TENANT_SETTINGS_ALREADY_EXISTS } from '../services/tenant-settings.service';
import { TenantContextService } from '../../shared/tenant/tenant-context.service';
import { PERMISSIONS_KEY, RequiredPermission } from '../../shared/auth/permissions.guard';
import { TenantSettings } from '../entities/tenant-settings.entity';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ORG_ID = '22222222-2222-4222-8222-222222222222';

const SETTINGS = {
  id: 'settings-1',
  organization_id: ORG_ID,
  time_zone: 'UTC',
  locale: 'en-US',
  currency: 'USD',
  is_active: true,
} as TenantSettings;

function build() {
  const tenantSettingsService = {
    create: jest.fn().mockResolvedValue(SETTINGS),
    findOne: jest.fn().mockResolvedValue(SETTINGS),
    update: jest.fn().mockResolvedValue(SETTINGS),
  } as unknown as TenantSettingsService;
  const tenantContextService = {
    requireOrganizationAccess: jest.fn(async (orgId: string) => {
      if (orgId !== ORG_ID) {
        throw new ForbiddenException('Access to this organization is not allowed');
      }
      return ORG_ID;
    }),
  } as unknown as TenantContextService;
  return {
    controller: new TenantSettingsController(tenantSettingsService, tenantContextService),
    tenantSettingsService,
    tenantContextService,
  };
}

describe('TenantSettingsController authorization metadata', () => {
  const reflector = new Reflector();
  const required = (handler: keyof TenantSettingsController): RequiredPermission[] | undefined =>
    reflector.getAllAndOverride<RequiredPermission[]>(PERMISSIONS_KEY, [
      TenantSettingsController.prototype[handler],
      TenantSettingsController,
    ]);

  it('preserves the three tenant-settings permissions', () => {
    expect(required('createTenantSettings')).toEqual([
      { resource: 'tenant-settings', action: 'create' },
    ]);
    expect(required('getTenantSettings')).toEqual([
      { resource: 'tenant-settings', action: 'read' },
    ]);
    expect(required('updateTenantSettings')).toEqual([
      { resource: 'tenant-settings', action: 'update' },
    ]);
  });
});

describe('TenantSettingsController organization scoping', () => {
  it('creates settings for the authorized route organization after access validation', async () => {
    const { controller, tenantSettingsService, tenantContextService } = build();

    const result = await controller.createTenantSettings(ORG_ID, {
      organization_id: ORG_ID,
      time_zone: 'UTC',
      locale: 'en-US',
      currency: 'USD',
    });

    expect(result).toBe(SETTINGS);
    expect(tenantContextService.requireOrganizationAccess).toHaveBeenCalledWith(ORG_ID);
    expect(tenantSettingsService.create).toHaveBeenCalledWith(ORG_ID, {
      time_zone: 'UTC',
      locale: 'en-US',
      currency: 'USD',
    });
  });

  it('refuses creation before the service when route access is denied', async () => {
    const { controller, tenantSettingsService } = build();

    await expect(
      controller.createTenantSettings(OTHER_ORG_ID, {
        organization_id: OTHER_ORG_ID,
        time_zone: 'UTC',
        locale: 'en-US',
        currency: 'USD',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(tenantSettingsService.create).not.toHaveBeenCalled();
  });

  it('refuses a body organization_id that differs from the authorized organization', async () => {
    const { controller, tenantSettingsService } = build();

    await expect(
      controller.createTenantSettings(ORG_ID, {
        organization_id: OTHER_ORG_ID,
        time_zone: 'UTC',
        locale: 'en-US',
        currency: 'USD',
      }),
    ).rejects.toThrow(new BadRequestException('Organization ID mismatch'));

    expect(tenantSettingsService.create).not.toHaveBeenCalled();
  });

  it('propagates the deterministic 409 conflict from duplicate creation', async () => {
    const { controller, tenantSettingsService } = build();
    (tenantSettingsService.create as jest.Mock).mockRejectedValue(
      new ConflictException(TENANT_SETTINGS_ALREADY_EXISTS),
    );

    const rejection = (await controller
      .createTenantSettings(ORG_ID, {
        organization_id: ORG_ID,
        time_zone: 'UTC',
        locale: 'en-US',
        currency: 'USD',
      })
      .catch((error) => error)) as ConflictException;

    expect(rejection).toBeInstanceOf(ConflictException);
    expect(rejection.getStatus()).toBe(409);
    expect(rejection.message).toBe(TENANT_SETTINGS_ALREADY_EXISTS);
  });

  it('reads settings only after authorizing the route organization', async () => {
    const { controller, tenantSettingsService, tenantContextService } = build();

    const result = await controller.getTenantSettings(ORG_ID);

    expect(result).toBe(SETTINGS);
    expect(tenantContextService.requireOrganizationAccess).toHaveBeenCalledWith(ORG_ID);
    expect(tenantSettingsService.findOne).toHaveBeenCalledWith(ORG_ID);
  });

  it('updates the authorized organization and preserves the body mismatch guard', async () => {
    const { controller, tenantSettingsService } = build();

    await controller.updateTenantSettings(ORG_ID, { locale: 'de-DE' });

    expect(tenantSettingsService.update).toHaveBeenCalledWith(ORG_ID, {
      time_zone: undefined,
      locale: 'de-DE',
      currency: undefined,
    });

    await expect(
      controller.updateTenantSettings(ORG_ID, { organization_id: OTHER_ORG_ID, locale: 'de-DE' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tenantSettingsService.update).toHaveBeenCalledTimes(1);
  });

  it('refuses reads before the service when route access is denied', async () => {
    const { controller, tenantSettingsService, tenantContextService } = build();

    await expect(controller.getTenantSettings(OTHER_ORG_ID)).rejects.toBeInstanceOf(ForbiddenException);

    expect(tenantContextService.requireOrganizationAccess).toHaveBeenCalledWith(OTHER_ORG_ID);
    expect(tenantSettingsService.findOne).not.toHaveBeenCalled();
  });
});
