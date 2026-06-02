import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../persistence/prisma.service';
import type { SessionUser } from './auth-user.types';

/**
 * Verifica que o usuário possui um `ProfessionalProfile` no tenant corrente.
 * Popula `request.professionalProfileId` e `request.professionalProfile` para uso nos controllers.
 * Deve ser aplicado após `TenantIsolationGuard`.
 */
@Injectable()
export class ProfessionalGuard implements CanActivate {
    constructor(private readonly prisma: PrismaService) {}

    /** @throws ForbiddenException se o perfil profissional não existir no tenant */
    async canActivate(context: ExecutionContext): Promise<boolean> {
        const request = context.switchToHttp().getRequest();
        const user: SessionUser | undefined = request.user;
        const tenantId = request.tenantCtx?.tenantId as string | undefined;

        if (!user || !tenantId) {
            throw new ForbiddenException('Contexto de tenant e usuário obrigatórios');
        }

        // Mesmo para usuários de plataforma, precisamos encontrar o perfil se eles estiverem acessando rotas '/me'
        const profile = await this.prisma.professionalProfile.findUnique({
            where: {
                tenantId_userId: {
                    tenantId,
                    userId: user.userId,
                },
            },
        });

        if (!profile) {
            throw new ForbiddenException('Perfil de profissional não encontrado neste tenant');
        }

        request.professionalProfileId = profile.id;
        request.professionalProfile = profile;

        return true;
    }
}
