import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { MembershipRole } from '@prisma/client';

const ALLOWED_ROLES: MembershipRole[] = [
    MembershipRole.PROFESSIONAL,
    MembershipRole.RECEPTION,
    MembershipRole.ADMIN,
];

/**
 * Validates that the user has professional, reception or admin role in the tenant.
 * Used on routes where the profile may not exist yet (e.g. POST /professional/me to create profile).
 */
@Injectable()
export class ProfessionalRoleGuard implements CanActivate {
    canActivate(context: ExecutionContext): boolean {
        const request = context.switchToHttp().getRequest();
        const tenantId = request.tenantCtx?.tenantId as string | undefined;
        const membershipRole = request.tenantCtx?.membershipRole as MembershipRole | undefined;

        if (!tenantId || !request.user) {
            throw new ForbiddenException('Contexto de tenant e usuário obrigatórios');
        }

        if (!membershipRole || !ALLOWED_ROLES.includes(membershipRole)) {
            throw new ForbiddenException(
                'Acesso restrito a profissionais, recepção ou administradores do tenant',
            );
        }

        return true;
    }
}
