import { Injectable, NestInterceptor, ExecutionContext, CallHandler } from '@nestjs/common';
import { Observable } from 'rxjs';
import { AuthenticatedUser } from '../auth/current-user.decorator';
import { TenantContextService } from './tenant-context.service';

/** Carry the identity authenticated by the guard into request-scoped services. */
@Injectable()
export class TenantContextInterceptor implements NestInterceptor {
  constructor(private readonly tenantContextService: TenantContextService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<{
      user?: AuthenticatedUser;
      headers?: Record<string, string | string[] | undefined>;
      params?: { orgId?: string };
    }>();
    const userId = request.user?.userId;
    if (!userId) return next.handle();

    const headerOrgId = request.headers?.['x-organization-id'];
    const requestedOrganizationId = request.params?.orgId?.trim() ||
      (typeof headerOrgId === 'string' ? headerOrgId.trim() || undefined : undefined);

    // Nest defers downstream work until subscription. Establish the scope
    // around subscription so it covers both synchronous and async handlers.
    return new Observable((subscriber) =>
      this.tenantContextService.runWithContext(
        { userId, requestedOrganizationId },
        () => next.handle().subscribe(subscriber),
      ),
    );
  }
}
