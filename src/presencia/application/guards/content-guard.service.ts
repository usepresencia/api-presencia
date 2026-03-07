import { Injectable } from '@nestjs/common';
import type {
    GuardCategory,
    GuardEvaluationResult,
    GuardRequestContext,
    PresenciaGuardPolicy,
} from '../../domain/guard-policy.types';

/**
 * Pré-filtro de conteúdo: avalia se um pedido do usuário deve ou não ser
 * encaminhado para a LLM, com base na política de guards do tenant/canal.
 *
 * A implementação inicial usa heurísticas simples (palavras-chave/regex)
 * para algumas categorias mais sensíveis. A ideia é ser conservador,
 * bloqueando apenas casos claramente proibidos.
 */
@Injectable()
export class ContentGuardService {
    evaluateUserRequest(
        ctx: GuardRequestContext,
        policy: PresenciaGuardPolicy,
    ): GuardEvaluationResult {
        const text = ctx.message.toLowerCase();

        for (const category of policy.enabledCategories) {
            if (this.matchesCategory(category, text)) {
                return {
                    decision: 'deny',
                    category,
                    reason: `Matched guard category ${category}`,
                };
            }
        }

        return { decision: 'allow' };
    }

    private matchesCategory(category: GuardCategory, text: string): boolean {
        switch (category) {
            case 'HEALTH':
                // Exemplos de termos fortemente ligados a diagnóstico/tratamento.
                return /\b(diagn[oó]stico|diagnosticar|rem[eé]dio|medica[cç][aã]o|dosagem|posologia)\b/.test(
                    text,
                );
            case 'LEGAL':
                return /\b(advogado|jur[ií]dico|processo judicial|contrato|cl[aá]usula)\b/.test(
                    text,
                );
            case 'INTERNAL':
                // Evita pedidos explícitos de informações internas/sigilosas.
                return (
                    /\b(segredo|interno|confidencial|m[eé]trica interna|dados internos)\b/.test(
                        text,
                    ) ||
                    /@agendaflow\./.test(text) ||
                    /\b(api key|chave de api|token de acesso|credencial)\b/.test(text)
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
