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

        let profile = await this.prisma.professionalProfile.findUnique({
            where: {
                tenantId_userId: {
                    tenantId,
                    userId: user.userId,
                },
            },
        });

        // Usuários de plataforma podem entrar em qualquer tenant de cliente (ver TenantIsolationGuard)
        // mas não têm um ProfessionalProfile real lá. Cria um perfil de suporte sob demanda para que
        // rotas '/me' funcionem, marcado com isPlatformSupport para nunca aparecer em listagens
        // voltadas ao cliente final (agendamento, sugestões do WhatsApp).
        if (!profile && user.isPlatformUser) {
            profile = await this.prisma.professionalProfile.upsert({
                where: { tenantId_userId: { tenantId, userId: user.userId } },
                create: {
                    tenantId,
                    userId: user.userId,
                    displayName: user.name,
                    isPlatformSupport: true,
                },
                update: {},
            });
        }

        if (!profile) {
            throw new ForbiddenException('Perfil de profissional não encontrado neste tenant');
        }

        request.professionalProfileId = profile.id;
        request.professionalProfile = profile;

        return true;
    }
}
