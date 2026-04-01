import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { ProfileStrategyFactory } from './profile-strategy.factory';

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
     * Se o tenant não tiver nenhum AssistantProfile, cria um a partir do template ideal (Lucy).
     * Se já existir pelo menos um, não faz nada (não impacta o que o frontend configurou).
     */
    async ensureDefaultProfileForTenant(tenantId: string, niche?: string): Promise<void> {
        const count = await this.prisma.assistantProfile.count({
            where: { tenantId },
        });
        if (count > 0) {
            return;
        }

        const data = this.profileStrategyFactory.getProfilePayloadForNiche(tenantId, niche);
        await this.prisma.assistantProfile.create({ data });
    }
}
