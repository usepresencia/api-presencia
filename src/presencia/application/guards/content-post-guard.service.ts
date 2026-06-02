import { Injectable } from '@nestjs/common';
import type { MessageChannel } from '../../domain/conversation.types';
import type { Intent } from '../../domain/intent-strategy';
import type { GuardCategory, PresenciaGuardPolicy } from '../../domain/guard-policy.types';
import { matchesCategoryOutput } from '../../domain/guards/patterns';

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
 * a resposta seja substituída por uma recusa padronizada ou escalada.
 */
@Injectable()
export class ContentPostGuardService {
    validateLLMResponse(
        _ctx: PostGuardContext,
        responseText: string,
        policy: PresenciaGuardPolicy,
    ): PostGuardResult {
        // Patterns em `domain/guards/patterns.ts` já usam flag `/i`.
        // Não aplicamos `.toLowerCase()` extra aqui (Sprint 2 #2.3a).
        for (const category of policy.enabledCategories) {
            if (matchesCategoryOutput(category, responseText)) {
                return {
                    ok: false,
                    category,
                    reason: `LLM response matched guard category ${category}`,
                };
            }
        }

        return { ok: true };
    }
}
