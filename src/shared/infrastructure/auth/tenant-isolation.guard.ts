import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { MembershipRole } from '@prisma/client';
import { PrismaService } from '../persistence/prisma.service';
import type { SessionUser, ResolvedTenantCtx } from './auth-user.types';

@Injectable()
export class TenantIsolationGuard implements CanActivate {
    constructor(private prisma: PrismaService) {}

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

        if (user.isPlatformUser) {
            // Opção B: verifica se o platform user tem membership real no tenant.
            // Se sim, usa o role da membership (respeita a role dentro do próprio negócio).
            // Se não (acesso de oversight a tenant de terceiro), concede ADMIN por convenção.
            const membership = await this.prisma.membership.findUnique({
                where: { tenantId_userId: { tenantId, userId: user.userId } },
            });

            const membershipRole = membership?.isActive
                ? (membership.role as MembershipRole)
                : MembershipRole.ADMIN;

            const tenantCtx: ResolvedTenantCtx = { tenantId, membershipRole };
            request.tenantCtx = tenantCtx;
            request.tenantId = tenantId; // alias de compatibilidade para controllers legados
            return true;
        }

        const membership = await this.prisma.membership.findUnique({
            where: { tenantId_userId: { tenantId, userId: user.userId } },
        });

        if (!membership || !membership.isActive) {
            throw new ForbiddenException('Acesso negado a este tenant');
        }

        const tenantCtx: ResolvedTenantCtx = {
            tenantId,
            membershipRole: membership.role as MembershipRole,
        };
        request.tenantCtx = tenantCtx;
        request.tenantId = tenantId; // alias de compatibilidade para controllers legados

        return true;
    }
}
