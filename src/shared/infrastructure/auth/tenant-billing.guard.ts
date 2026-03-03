import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { SubscriptionStatus } from '@prisma/client';
import { PrismaService } from '../persistence/prisma.service';

const VALID_SUBSCRIPTION_STATUSES: SubscriptionStatus[] = [
    SubscriptionStatus.trialing,
    SubscriptionStatus.active,
];

@Injectable()
export class TenantBillingGuard implements CanActivate {
    constructor(private readonly prisma: PrismaService) {}

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const request = context.switchToHttp().getRequest();
        const tenantId = request.tenantId;

        if (!tenantId) {
            throw new ForbiddenException('Contexto de tenant obrigatório');
        }

        const subscription = await this.prisma.subscription.findUnique({
            where: { tenantId },
        });

        if (!subscription) {
            throw new ForbiddenException('Assinatura do tenant não encontrada');
        }

        if (!VALID_SUBSCRIPTION_STATUSES.includes(subscription.status)) {
            throw new ForbiddenException('Assinatura do tenant em atraso ou inativa');
        }

        const now = new Date();
        if (subscription.currentPeriodEnd && subscription.currentPeriodEnd < now) {
            const graceEnd = subscription.gracePeriodEnd;
            if (!graceEnd || graceEnd < now) {
                throw new ForbiddenException('Período de assinatura do tenant encerrado');
            }
        }

        return true;
    }
}
