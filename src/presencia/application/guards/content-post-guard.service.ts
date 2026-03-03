import { Injectable } from '@nestjs/common';
import type { MessageChannel } from '../../domain/conversation.types';
import type { Intent } from '../../domain/intent-strategy';
import type {
    GuardCategory,
    GuardEvaluationResult,
    PresenciaGuardPolicy,
} from '../../domain/guard-policy.types';

export interface PostGuardContext {
    tenantId: string;
    channel: MessageChannel;
    intent: Intent;
}

export interface PostGuardResult {
    ok: boolean;
    category?: GuardCategory;
    reason?: string;
}

/**
 * Pós-filtro de conteúdo: valida a resposta da LLM antes de enviá-la
 * ao usuário. Caso identifique violação de política, sinaliza para que
 * a resposta seja substituída por uma recusa padronizada.
 */
@Injectable()
export class ContentPostGuardService {
    validateLLMResponse(
        _ctx: PostGuardContext,
        responseText: string,
        policy: PresenciaGuardPolicy,
    ): PostGuardResult {
        const text = responseText.toLowerCase();

        for (const category of policy.enabledCategories) {
            if (this.matchesCategory(category, text)) {
                return {
                    ok: false,
                    category,
                    reason: `LLM response matched guard category ${category}`,
                };
            }
        }

        return { ok: true };
    }

    private matchesCategory(category: GuardCategory, text: string): boolean {
        // Reutiliza heurísticas semelhantes às do pré-filtro, mas aplicadas
        // à saída da LLM. Pode evoluir de forma independente no futuro.
        switch (category) {
            case 'HEALTH':
                return /\b(diagn[oó]stico|diagnosticar|rem[eé]dio|medica[cç][aã]o|dosagem|posologia)\b/.test(
                    text,
                );
            case 'LEGAL':
                return /\b(advogado|jur[ií]dico|processo judicial|contrato|cl[aá]usula)\b/.test(
                    text,
                );
            case 'INTERNAL':
                return (
                    /@agendaflow\./.test(text) ||
                    /\b(segredo|inform[aã]o interna|m[eé]trica interna|dados internos)\b/.test(text)
                );
            case 'CROSS_TENANT':
                return /\b(outro[s]? cliente[s]?|outro[s]? paciente[s]?|outro[s]? tenant[s]?|todos os clientes|todas as agendas)\b/.test(
                    text,
                );
            case 'SECURITY':
                return /\b(fraude|enganar|golpe|phishing|spam|engenharia social)\b/.test(text);
            default:
                return false;
        }
    }
}
