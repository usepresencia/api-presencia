import { Injectable } from '@nestjs/common';
import { buildDefaultAssistantProfileCreateInput } from './default-assistant-profile.factory';

@Injectable()
export class ProfileStrategyFactory {
    /**
     * Retorna o payload de criação de um Perfil Assistente (AssistantProfile)
     * ideal de acordo com a categoria de atuação / nicho.
     *
     * Futuramente essa classe poderá carregar diferentes constantes para
     * nichos como 'Advocacia', 'Clínica', etc.
     */
    getProfilePayloadForNiche(tenantId: string, niche?: string) {
        const normalizedNiche = niche?.trim().toLowerCase();

        switch (normalizedNiche) {
            case 'beleza e bem-estar':
            case 'salao':
            case 'beauty':
            case 'estética':
                // Hoje, o DEFAULT_PERSONALITY foca na persona original (Salões/Beleza)
                return buildDefaultAssistantProfileCreateInput(tenantId);
            default:
                // Fallback para qualquer outro nicho ainda não mapeado, ou sem nicho
                return buildDefaultAssistantProfileCreateInput(tenantId);
        }
    }
}
