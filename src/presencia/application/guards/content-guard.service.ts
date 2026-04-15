import { Injectable } from '@nestjs/common';
import type {
    GuardEvaluationResult,
    GuardRequestContext,
    PresenciaGuardPolicy,
} from '../../domain/guard-policy.types';
import { matchesCategory } from '../../domain/guards/patterns';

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
        // Não fazemos `.toLowerCase()` aqui: os patterns consolidados em
        // `domain/guards/patterns.ts` usam flag `/i`, e várias regex dependem
        // de boundaries que lowercase duplicado não afetam. Lowercase extra
        // era ruído morto pré-Sprint 2.
        for (const category of policy.enabledCategories) {
            if (matchesCategory(category, ctx.message)) {
                return {
                    decision: 'deny',
                    category,
                    reason: `Matched guard category ${category}`,
                };
            }
        }

        return { decision: 'allow' };
    }
}
