/**
 * Guard que verifica se o tenant possui assinatura ativa antes de liberar o acesso.
 * O estado da assinatura é sincronizado do Firestore para o Entitlement no Postgres durante o login.
 * @module shared/infrastructure/auth
 */
import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../persistence/prisma.service';
import type { SessionUser } from './auth-user.types';

@Injectable()
export class TenantEntitlementGuard implements CanActivate {
    constructor(private readonly prisma: PrismaService) {}

    /**
     * Permite o acesso se o tenant possuir `Entitlement.isActive = true`.
     * Usuários de plataforma interna (`isPlatformUser`) são sempre permitidos.
     * @throws ForbiddenException se a assinatura estiver inativa ou ausente
     */
    async canActivate(context: ExecutionContext): Promise<boolean> {
        const request = context.switchToHttp().getRequest();
        const user = request.user as SessionUser | undefined;

        // Usuários de plataforma interna têm acesso cross-tenant —
        // o controle de acesso deles é feito pelo PlatformAccessGuard.
        if (user?.isPlatformUser) {
            return true;
        }

        const tenantId = request.tenantId as string | undefined;

        if (!tenantId) {
            throw new ForbiddenException('Contexto de tenant obrigatório');
        }

        const entitlement = await this.prisma.entitlement.findUnique({
            where: { tenantId },
        });

        if (!entitlement?.isActive) {
            throw new ForbiddenException('Assinatura do tenant inativa ou não encontrada');
        }

        return true;
    }
}
