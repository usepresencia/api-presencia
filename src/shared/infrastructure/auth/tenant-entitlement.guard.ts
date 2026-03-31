/**
 * Guard que verifica se o tenant possui assinatura ativa antes de liberar o acesso.
 * O estado da assinatura é sincronizado do Firestore para o Entitlement no Postgres durante o login.
 * @module shared/infrastructure/auth
 */
import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../persistence/prisma.service';

@Injectable()
export class TenantEntitlementGuard implements CanActivate {
    constructor(private readonly prisma: PrismaService) {}

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const request = context.switchToHttp().getRequest();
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
