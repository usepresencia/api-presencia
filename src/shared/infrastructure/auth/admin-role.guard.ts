import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { MembershipRole } from '@prisma/client';

/**
 * Garante que apenas membros com permissão de administração do tenant acessem a rota.
 * Aceita `ADMIN` (admin do tenant) e `SUPPORT` — este último é a role atribuída a
 * usuários de plataforma (INTERNAL_ADMIN/INTERNAL_SUPPORT) dentro do tenant, com
 * permissões equivalentes a ADMIN. INTERNAL_BILLING já é barrado no `TenantIsolationGuard`.
 * Depende do `TenantIsolationGuard` ter sido executado antes para popular
 * `request.tenantCtx.membershipRole`.
 */
@Injectable()
export class AdminRoleGuard implements CanActivate {
    private static readonly ALLOWED: MembershipRole[] = [
        MembershipRole.ADMIN,
        MembershipRole.SUPPORT,
    ];

    canActivate(context: ExecutionContext): boolean {
        const request = context.switchToHttp().getRequest();
        const membershipRole = request.tenantCtx?.membershipRole as MembershipRole | undefined;

        if (!membershipRole || !AdminRoleGuard.ALLOWED.includes(membershipRole)) {
            throw new ForbiddenException('Apenas ADMINs podem executar esta operação');
        }
        return true;
    }
}
