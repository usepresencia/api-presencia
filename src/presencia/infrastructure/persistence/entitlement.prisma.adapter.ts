import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import type { IGetPresenciaLevelPort, PresenciaLevel } from '../../domain/entitlement.port';
import { PlanCode } from '@prisma/client';

const PLAN_TO_LEVEL: Record<PlanCode, PresenciaLevel> = {
    essential: 1,
    pro: 2,
    studio: 2,
    ouvidoria: 1,
    // O Kontal não usa a assistente do Presencia; o nível 1 é o mínimo.
    kontal: 1,
    // O Enterprise só usa os formulários do admin; o nível 1 é o mínimo.
    enterprise: 1,
};

@Injectable()
export class GetPresenciaLevelPrismaAdapter implements IGetPresenciaLevelPort {
    constructor(private readonly prisma: PrismaService) {}

    async getPresenciaLevel(tenantId: string): Promise<PresenciaLevel> {
        const entitlement = await this.prisma.entitlement.findUnique({
            where: { tenantId, isActive: true },
        });

        if (!entitlement) {
            return 1;
        }

        const features =
            typeof entitlement.features === 'string'
                ? (JSON.parse(entitlement.features) as Record<string, unknown>)
                : (entitlement.features as Record<string, unknown>);

        const override = features?.presenciaLevel as 1 | 2 | undefined;
        if (override === 1 || override === 2) {
            return override;
        }

        return PLAN_TO_LEVEL[entitlement.plan as keyof typeof PLAN_TO_LEVEL];
    }
}
