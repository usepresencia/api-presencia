import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { buildDefaultAssistantProfileCreateInput } from './default-assistant-profile.factory';

/**
 * Garante que o tenant tenha um perfil padrão do assistente no banco.
 * Usado na criação do tenant e como fallback lazy no PersonalityResolverService.
 * Não altera perfis já existentes (somente aditiva).
 */
@Injectable()
export class EnsureDefaultAssistantProfileService {
    constructor(private readonly prisma: PrismaService) {}

    /**
     * Se o tenant não tiver nenhum AssistantProfile, cria um a partir do template ideal (Lucy).
     * Se já existir pelo menos um, não faz nada (não impacta o que o frontend configurou).
     */
    async ensureDefaultProfileForTenant(tenantId: string): Promise<void> {
        const count = await this.prisma.assistantProfile.count({
            where: { tenantId },
        });
        if (count > 0) {
            return;
        }

        const data = buildDefaultAssistantProfileCreateInput(tenantId);
        await this.prisma.assistantProfile.create({ data });
    }
}
