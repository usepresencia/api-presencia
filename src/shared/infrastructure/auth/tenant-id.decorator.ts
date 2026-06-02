import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { ResolvedTenantCtx } from './auth-user.types';

/**
 * Extrai apenas o tenantId do contexto de autenticação resolvido.
 * Requer que TenantIsolationGuard tenha rodado antes.
 */
export const TenantId = createParamDecorator((_data: unknown, ctx: ExecutionContext): string => {
    const request = ctx.switchToHttp().getRequest();
    const tenantCtx = request.tenantCtx as ResolvedTenantCtx;

    return tenantCtx.tenantId;
});
