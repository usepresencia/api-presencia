import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { MembershipRole, PlatformRole } from '@prisma/client';
import { PrismaService } from '../persistence/prisma.service';
import type { SessionUser, ResolvedTenantCtx } from './auth-user.types';

/**
 * Valida que o usuário autenticado possui membership ativa no tenant indicado
 * pelo header `X-Tenant-Id` ou query param `tenantId`.
 * Popula `request.tenantCtx` com `{ tenantId, membershipRole }` para uso pelos guards e controllers subsequentes.
 */
@Injectable()
export class TenantIsolationGuard implements CanActivate {
    constructor(private prisma: PrismaService) {}

    /** @throws ForbiddenException se o usuário não tiver membership ativa no tenant */
    async canActivate(context: ExecutionContext): Promise<boolean> {
        const request = context.switchToHttp().getRequest();
        const user = request.user as SessionUser | undefined;

        if (!user) {
            throw new ForbiddenException('Usuário não autenticado');
        }

        const tenantId =
            (request.headers['x-tenant-id'] as string | undefined) ||
            (request.query.tenantId as string | undefined);

        if (!tenantId) {
            throw new ForbiddenException('Contexto de tenant obrigatório');
        }

        const membership = await this.prisma.membership.findUnique({
            where: { tenantId_userId: { tenantId, userId: user.userId } },
            include: { tenant: { select: { isSandbox: true } } },
        });

        if (user.isPlatformUser) {
            // INTERNAL_BILLING (cobrança) e COPYWRITE (conteúdo) não operam dentro de tenants.
            // INTERNAL_ADMIN/INTERNAL_SUPPORT entram como SUPPORT, equivalente a ADMIN do tenant.
            if (
                user.platformRole === PlatformRole.INTERNAL_BILLING ||
                user.platformRole === PlatformRole.COPYWRITE
            ) {
                throw new ForbiddenException('Acesso a tenant não permitido para este perfil');
            }
            // Platform users always have access; use the existing membership role
            // or SUPPORT as fallback for tenants not yet synced.
            const membershipRole = membership?.isActive
                ? (membership.role as MembershipRole)
                : MembershipRole.SUPPORT;

            const tenantCtx: ResolvedTenantCtx = {
                tenantId,
                membershipRole,
                isSandbox: membership?.tenant.isSandbox ?? false,
            };
            request.tenantCtx = tenantCtx;
            request.tenantId = tenantId;
            return true;
        }

        if (!membership || !membership.isActive) {
            throw new ForbiddenException('Acesso negado a este tenant');
        }

        const tenantCtx: ResolvedTenantCtx = {
            tenantId,
            membershipRole: membership.role as MembershipRole,
            isSandbox: membership.tenant.isSandbox,
        };
        request.tenantCtx = tenantCtx;
        request.tenantId = tenantId;
        return true;
    }
}
