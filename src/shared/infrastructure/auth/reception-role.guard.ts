import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { MembershipRole } from '@prisma/client';

/**
 * Garante acesso a operações de atendimento/gestão do tenant.
 *
 * Aceita `ADMIN` e `RECEPTION` (gestão e recepção que operam o atendimento) e
 * `SUPPORT` — role atribuída a usuários de plataforma (INTERNAL_ADMIN/INTERNAL_SUPPORT)
 * dentro do tenant, equivalente a ADMIN. Exclui `PROFESSIONAL` (presta o serviço, não
 * gerencia atendimentos) e `CLIENT`. INTERNAL_BILLING já é barrado no `TenantIsolationGuard`.
 *
 * Usado, p.ex., nas escalações — vistas e resolvidas pela recepção e pela gestão.
 * Depende do `TenantIsolationGuard` ter populado `request.tenantCtx.membershipRole`.
 */
@Injectable()
export class ReceptionRoleGuard implements CanActivate {
    private static readonly ALLOWED: MembershipRole[] = [
        MembershipRole.ADMIN,
        MembershipRole.SUPPORT,
        MembershipRole.RECEPTION,
    ];

    canActivate(context: ExecutionContext): boolean {
        const request = context.switchToHttp().getRequest();
        const membershipRole = request.tenantCtx?.membershipRole as MembershipRole | undefined;

        if (!membershipRole || !ReceptionRoleGuard.ALLOWED.includes(membershipRole)) {
            throw new ForbiddenException(
                'Apenas recepção ou administração podem executar esta operação',
            );
        }
        return true;
    }
}
