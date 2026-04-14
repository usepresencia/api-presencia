import { Injectable } from '@nestjs/common';
import type {
    GuardCategory,
    GuardEvaluationResult,
    GuardRequestContext,
    PresenciaGuardPolicy,
} from '../../domain/guard-policy.types';
import { matchesCategory } from '../../domain/guards/content-category.patterns';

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
        return matchesCategory(category, text.toLowerCase());
    }
}
