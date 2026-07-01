import { Injectable } from '@nestjs/common';
import { ConversationMode } from '@prisma/client';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { ProfileStrategyFactory } from './profile-strategy.factory';
import { buildDefaultInternalProfileCreateInput } from './default-internal-profile.constant';

/**
 * Garante que o tenant tenha um perfil padrão do assistente no banco.
 * Usado na criação do tenant e como fallback lazy no PersonalityResolverService.
 * Não altera perfis já existentes (somente aditiva).
 */
@Injectable()
export class EnsureDefaultAssistantProfileService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly profileStrategyFactory: ProfileStrategyFactory,
    ) {}

    /**
     * Garante que o tenant tenha um AssistantProfile padrão para cada mode
     * (external e internal). Operação aditiva — não altera perfis existentes.
     */
    async ensureDefaultProfileForTenant(tenantId: string, niche?: string): Promise<void> {
        const existingExternal = await this.prisma.assistantProfile.findFirst({
            where: { tenantId, mode: ConversationMode.external, isDefault: true },
        });
        if (!existingExternal) {
            const data = this.profileStrategyFactory.getProfilePayloadForNiche(tenantId, niche);
            await this.prisma.assistantProfile.create({ data });
        }

        const existingInternal = await this.prisma.assistantProfile.findFirst({
            where: { tenantId, mode: ConversationMode.internal, isDefault: true },
        });
        if (!existingInternal) {
            await this.prisma.assistantProfile.create({
                data: buildDefaultInternalProfileCreateInput(tenantId),
            });
        }
    }
}
