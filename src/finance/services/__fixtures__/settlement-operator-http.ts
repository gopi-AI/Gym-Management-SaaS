import { KeyvAdapter, createCache } from 'cache-manager';
import Keyv from 'keyv';
import { redisStore } from 'cache-manager-redis-yet';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { IdentityPermission } from '../../../identity/entities/identity-permissions.entity';
import { IdentityRolePermission } from '../../../identity/entities/identity-role-permissions.entity';
import { IdentityRole } from '../../../identity/entities/identity-roles.entity';
import { IdentityUserOrganization } from '../../../identity/entities/identity-user-organizations.entity';
import { IdentityUserRole } from '../../../identity/entities/identity-user-roles.entity';
import { IdentityUser } from '../../../identity/entities/identity-users.entity';
import { IdentityService } from '../../../identity/services/identity.service';
import { JwtAuthGuard } from '../../../shared/auth/jwt-auth.guard';
import { PermissionsGuard } from '../../../shared/auth/permissions.guard';
import { TenantContextInterceptor } from '../../../shared/tenant/tenant-context.interceptor';
import { TenantContextService } from '../../../shared/tenant/tenant-context.service';
import { Branch } from '../../../tenancy/entities/branch.entity';
import { SettlementDiscrepanciesController } from '../../controllers/settlement-discrepancies.controller';
import { SettlementDiscrepanciesService } from '../settlement-discrepancies.service';

export async function operatorHttp(source: DataSource) {
  const port = Number(process.env.C3_RECON_REDIS_PORT);
  if (!Number.isInteger(port) || port < 1024 || port === 6379 || port > 65535) {
    throw new Error('Operator HTTP verification requires a separately mapped disposable Redis port');
  }
  const repo = source.getRepository.bind(source) as DataSource['getRepository'];
  const identities = new IdentityService(repo(IdentityUser), repo(IdentityRole), repo(IdentityPermission),
    repo(IdentityUserRole), repo(IdentityRolePermission), repo(IdentityUserOrganization));
  const tenant = new TenantContextService(identities, repo(Branch));
  const jwt = new JwtService({ secret: 'synthetic-c3-operator-test-secret' });
  const config = new ConfigService({ JWT_SECRET: 'synthetic-c3-operator-test-secret', CACHE_CALL_TIMEOUT_MS: 5000 });
  const store = await redisStore({ url: 'redis://127.0.0.1:' + port, database: 0 });
  const cache = createCache({ stores: [new Keyv({ store: new KeyvAdapter(store) })] });
  const module = await Test.createTestingModule({
    controllers: [SettlementDiscrepanciesController],
    providers: [{ provide: SettlementDiscrepanciesService, useValue: new SettlementDiscrepanciesService(source, tenant) }],
  }).compile();
  const app = module.createNestApplication({ logger: false });
  const reflector = app.get(Reflector);
  app.useGlobalGuards(new JwtAuthGuard(reflector, jwt, config, cache, identities),
    new PermissionsGuard(reflector, identities));
  app.useGlobalInterceptors(new TenantContextInterceptor(tenant));
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  await app.listen(0, '127.0.0.1');

  const permissions = await Promise.all(['reconciliation-read', 'reconciliation-resolve'].map(action =>
    repo(IdentityPermission).save({ resource: 'finance', action, name: action, description: 'Synthetic settlement grant' })));
  const read = await repo(IdentityRole).save({ name: 'read-' + randomUUID(), description: 'Synthetic local reader' });
  const resolve = await repo(IdentityRole).save({ name: 'resolve-' + randomUUID(), description: 'Synthetic local resolver' });
  await repo(IdentityRolePermission).save([
    { role_id: read.id, permission_id: permissions[0].id }, { role_id: resolve.id, permission_id: permissions[1].id },
  ]);

  async function login(user: string, org: string, role: 'none' | 'read' | 'resolve' | 'global' | 'nonmember') {
    if (role !== 'nonmember') {
      await identities.assignUserToOrganization(user, org, role === 'read' ? read.id : role === 'resolve' ? resolve.id : undefined);
    }
    if (role === 'global' || role === 'nonmember') {
      await repo(IdentityUserRole).save([
        { user_id: user, role_id: read.id }, { user_id: user, role_id: resolve.id },
      ]);
    }
    const identity = await identities.findActiveAuthenticationIdentity(user);
    if (!identity) throw new Error('Synthetic authentication fixture is unavailable');
    return jwt.sign({ sub: user, tokenType: 'access', authGeneration: identity.auth_generation }, { expiresIn: 120 });
  }

  const base = await app.getUrl() + '/v1/finance/settlement-discrepancies';
  const request = async (org: string, token?: string, path = '', body?: object, key = 'local-disposition') => {
    const response = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'x-organization-id': org, ...(token ? { authorization: 'Bearer ' + token } : {}),
        ...(body ? { 'content-type': 'application/json', 'idempotency-key': key } : {}) },
      body: body && JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  };
  return { login, request, close: async () => {
    try { await app.close(); }
    finally { await store.client.quit(); }
  } };
}
