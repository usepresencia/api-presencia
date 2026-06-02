import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { MembershipRole } from '@prisma/client';

/**
 * Garante que apenas membros com role ADMIN podem acessar a rota.
 * Depende do `TenantIsolationGuard` ter sido executado antes para popular
 * `request.tenantCtx.membershipRole`.
 */
@Injectable()
export class AdminRoleGuard implements CanActivate {
    canActivate(context: ExecutionContext): boolean {
        const request = context.switchToHttp().getRequest();
        const membershipRole = request.tenantCtx?.membershipRole as MembershipRole | undefined;

        if (membershipRole !== MembershipRole.ADMIN) {
            throw new ForbiddenException('Apenas ADMINs podem executar esta operação');
        }
        return true;
    }
}
