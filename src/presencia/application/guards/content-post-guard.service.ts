import { Injectable } from '@nestjs/common';
import type { MessageChannel } from '../../domain/conversation.types';
import type { Intent } from '../../domain/intent-strategy';
import type { GuardCategory, PresenciaGuardPolicy } from '../../domain/guard-policy.types';
import { matchesCategory } from '../../domain/guards/content-category.patterns';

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
        return matchesCategory(category, text.toLowerCase());
    }
}
