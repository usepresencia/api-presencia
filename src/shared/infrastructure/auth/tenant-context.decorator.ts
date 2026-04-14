import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { ResolvedTenantCtx } from './auth-user.types';
import type { SessionUser } from './auth-user.types';

/**
 * Extrai o contexto de tenant resolvido + userId do usuário autenticado.
 * Requer que TenantIsolationGuard tenha rodado antes.
 */
export type TenantContextPayload = ResolvedTenantCtx & { userId: string };

export const TenantContext = createParamDecorator(
    (_data: unknown, ctx: ExecutionContext): TenantContextPayload => {
        const request = ctx.switchToHttp().getRequest();
        const tenantCtx = request.tenantCtx as ResolvedTenantCtx;
        const user = request.user as SessionUser;

        return {
            tenantId: tenantCtx.tenantId,
            membershipRole: tenantCtx.membershipRole,
            isSandbox: tenantCtx.isSandbox,
            userId: user.userId,
        };
    },
);
