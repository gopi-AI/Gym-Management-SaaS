import { ExecutionContext } from '@nestjs/common';
import { defer, lastValueFrom } from 'rxjs';
import { TenantContextInterceptor } from './tenant-context.interceptor';
import { TenantContextService } from './tenant-context.service';
import { tenantAsyncLocal } from './tenant-context.store';

describe('TenantContextInterceptor', () => {
  const interceptor = new TenantContextInterceptor({
    runWithContext: tenantAsyncLocal.run.bind(tenantAsyncLocal),
  } as TenantContextService);

  function read(request: object) {
    const context = { switchToHttp: () => ({ getRequest: () => request }) } as ExecutionContext;
    return lastValueFrom(interceptor.intercept(context, {
      handle: () => defer(async () => {
        await Promise.resolve();
        return tenantAsyncLocal.getStore();
      }),
    }));
  }

  it('keeps independently authenticated requests separate through delayed subscription', async () => {
    const [a, b] = await Promise.all([
      read({ user: { userId: 'actor-a' }, headers: { authorization: 'bEaReR synthetic', 'x-organization-id': ' org-a ' } }),
      read({ user: { userId: 'actor-b' }, headers: { authorization: 'Bearer synthetic' }, params: { orgId: 'org-b' } }),
    ]);
    expect(a).toEqual({ userId: 'actor-a', requestedOrganizationId: 'org-a' });
    expect(b).toEqual({ userId: 'actor-b', requestedOrganizationId: 'org-b' });
    expect(tenantAsyncLocal.getStore()).toBeUndefined();
  });

  it('does not treat caller-provided identity or an Authorization header as guard identity', async () => {
    await expect(read({ headers: { authorization: 'Bearer unverified', 'x-organization-id': 'org-a' },
      body: { userId: 'actor-a' },
    })).resolves.toBeUndefined();
  });
});
