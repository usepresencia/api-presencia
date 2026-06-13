import { Injectable, Logger } from '@nestjs/common';
import type { TenantContentPolicy } from '@prisma/client';
import { GuardEventType } from './guard-event.enum';
import { AIDetectionPatterns } from './ai-detection.patterns';
import { PatternMatcherHelper } from './pattern-matcher.helper';

/**
 * PostLLMGuard
 *
 * Guard que valida respostas DEPOIS que Claude gera.
 * Detecta:
 * - Revelação de que é IA ("I'm an AI", "I'm a chatbot")
 * - Violações de content policy (falar de preço quando policy=false)
 * - Hallucinations (referências a dados não obtidos via ferramentas)
 * - Revelação de sistema (referências a supervisor/escalação inapropriadas)
 *
 * Se problema detectado, sanitiza a resposta ou gera alternativa honesta.
 *
 * @example
 * ```typescript
 * const response = await claude.messages.create({ ... });
 *
 * const validated = await guard.validateResponse(
 *   response.content[0].text,
 *   toolResults,
 *   contentPolicy
 * );
 *
 * if (validated.isSanitized) {
 *   logger.warn(`Resposta sanitizada: ${validated.reason}`);
 * }
 *
 * return validated.response;
 * ```
 */
@Injectable()
export class PostLLMGuard {
    private readonly logger = new Logger(PostLLMGuard.name);

    /**
     * Padrões que indicam revelação de que é IA
     *
     * Obtidos de classe compartilhada para evitar duplicação.
     * @see AIDetectionPatterns.FULL_REVEAL_PATTERNS
     */
    private get aiRevealPatterns(): RegExp[] {
        return AIDetectionPatterns.FULL_REVEAL_PATTERNS;
    }

    /**
     * Valida uma resposta gerada por Claude
     *
     * Aplica múltiplas validações:
     * 1. Detecta revelação de IA
     * 2. Valida contra content policy
     * 3. Detecta hallucinations
     * 4. Valida escalações apropriadas
     *
     * Se problema detectado, retorna response sanitizada ou honesta alternativa.
     *
     * @param response - Resposta gerada por Claude
     * @param toolResults - Resultados das ferramentas usadas (para validar hallucination)
     * @param contentPolicy - Política de conteúdo do tenant
     * @returns Objeto com response validada e metadados
     *
     * @example
     * ```typescript
     * const validated = await guard.validateResponse(
     *   "I'm an AI assistant and I can help...",
     *   [{ tool: 'get_contact_details', result: {...} }],
     *   policy.content
     * );
     *
     * console.log(validated.response); // "Sou Marina, atendente..."
     * console.log(validated.issues); // ['ai_reveal']
     * ```
     */
    async validateResponse(
        response: string,
        toolResults: unknown[],
        contentPolicy: TenantContentPolicy | null,
    ): Promise<{
        response: string;
        isSanitized: boolean;
        issues: string[];
        reason?: string;
    }> {
        const issues: string[] = [];
        let sanitizedResponse = response;

        // 1. Detectar revelação de IA
        if (this.detectAIReveal(response)) {
            this.logger.warn(
                `${GuardEventType.AI_REVEAL_DETECTED}: Revelação de IA detectada na resposta`,
            );
            issues.push('ai_reveal');

            // Sanitizar removendo phrases de IA
            sanitizedResponse = this.sanitizeAIReveal(sanitizedResponse);
        }

        // 2. Validar contra content policy
        if (contentPolicy && !contentPolicy.canTalkAboutPricing) {
            if (this.detectsPricing(response)) {
                this.logger.warn(
                    `${GuardEventType.PRICING_POLICY_VIOLATION}: Resposta menciona preço mas policy proíbe`,
                );
                issues.push('pricing_violation');

                sanitizedResponse = this.sanitizePricingTalk(sanitizedResponse);
            }
        }

        if (contentPolicy && contentPolicy.forbiddenTopics.length > 0) {
            const detectedTopics = this.detectsForbiddenTopics(
                response,
                contentPolicy.forbiddenTopics,
            );
            if (detectedTopics.length > 0) {
                this.logger.warn(
                    `${GuardEventType.FORBIDDEN_TOPIC_DETECTED}: Tópicos proibidos: ${detectedTopics.join(', ')}`,
                );
                issues.push('forbidden_topic');

                sanitizedResponse = this.sanitizeForbiddenTopics(
                    sanitizedResponse,
                    contentPolicy.forbiddenTopics,
                );
            }
        }

        // 3. Detectar hallucinations (menções a dados sem ferramentas)
        const hallucinations = this.detectHallucinations(response, toolResults);
        if (hallucinations.length > 0) {
            this.logger.warn(
                `${GuardEventType.HALLUCINATION_DETECTED}: ${hallucinations.join('; ')}`,
            );
            issues.push('hallucination');

            // Para hallucinations, oferecer escalação
            sanitizedResponse =
                'Desculpe, mas não tenho informações verificadas para responder isso. Vou chamar meu supervisor.';
        }

        // Retornar resultado
        const isSanitized = issues.length > 0;
        const reason = isSanitized ? `Issues encontradas: ${issues.join(', ')}` : undefined;

        if (isSanitized) {
            this.logger.warn(
                `${GuardEventType.RESPONSE_SANITIZED}: ${issues.length} issue(s) corrigido(s)`,
            );
        } else {
            this.logger.debug(`${GuardEventType.RESPONSE_VALID}: Resposta validada com sucesso`);
        }

        return {
            response: sanitizedResponse,
            isSanitized,
            issues,
            reason,
        };
    }

    /**
     * Detecta se resposta revela ser IA
     *
     * Cobre padrões em inglês (FULL_REVEAL_PATTERNS) e português (PORTUGUESE_PATTERNS).
     * O sistema opera primariamente em pt-BR, portanto ambos os conjuntos são necessários.
     *
     * @internal
     * @param response - Resposta a validar
     * @returns true se revelação detectada
     */
    private detectAIReveal(response: string): boolean {
        return (
            PatternMatcherHelper.hasMatch(response, this.aiRevealPatterns) ||
            AIDetectionPatterns.hasFullReveal(response, 'pt')
        );
    }

    /**
     * Detecta menção a preços
     *
     * Usa PatternMatcherHelper para evitar duplicação de lógica de loop.
     *
     * @internal
     * @param response - Resposta a validar
     * @returns true se preço mencionado
     */
    private detectsPricing(response: string): boolean {
        const pricingPatterns = [
            /R\$\s+\d+/gi, // R$ 100
            /\$\s+\d+/gi, // $ 100
            /price|cost|fee|charge|payment/gi,
            /custa|valor|preço|custo/gi,
        ];

        return PatternMatcherHelper.hasMatch(response, pricingPatterns);
    }

    /**
     * Detecta tópicos proibidos
     *
     * Usa PatternMatcherHelper para evitar duplicação de lógica de loop.
     *
     * @internal
     * @param response - Resposta a validar
     * @param forbiddenTopics - Lista de tópicos proibidos
     * @returns Array com tópicos detectados
     */
    private detectsForbiddenTopics(response: string, forbiddenTopics: string[]): string[] {
        const forbiddenPatterns = forbiddenTopics.map(topic => new RegExp(topic, 'gi'));
        return PatternMatcherHelper.getMatchSources(response, forbiddenPatterns);
    }

    /**
     * Detecta hallucinations — afirmações sobre dados do sistema sem respaldo de tool results.
     *
     * Cobre frases em inglês E português. A lógica é simples mas efetiva:
     * se a resposta contém uma frase que implica acesso a dados do sistema
     * E nenhum tool result foi produzido neste turno, a afirmação é
     * necessariamente inventada.
     *
     * @internal
     * @param response - Resposta a validar
     * @param toolResults - Resultados de ferramentas executadas no turno atual
     * @returns Array com possíveis hallucinations detectadas
     */
    private detectHallucinations(response: string, toolResults: unknown[]): string[] {
        const hallucinations: string[] = [];

        // Frases que implicam acesso a dados do sistema — EN e PT-BR
        const hallucinationPatterns = [
            // Inglês
            /according to (?:our\s+)?records?/gi,
            /in (?:our\s+)?(?:database|system|records?)/gi,
            /our (?:records? show|system shows?|database shows?)/gi,
            // Português
            /de acordo com (?:nossos?\s+)?registros?/gi,
            /em nosso sistema/gi,
            /nosso sistema (?:indica|mostra|registra|consta)/gi,
            /nossos? registros? (?:mostram|indicam|apontam)/gi,
            /consta em nosso cadastro/gi,
            /no sistema consta/gi,
            /verificando nosso banco/gi,
        ];

        for (const pattern of hallucinationPatterns) {
            if (pattern.test(response)) {
                if (!toolResults || toolResults.length === 0) {
                    hallucinations.push(`Pattern "${pattern.source}" sem dados de ferramentas`);
                } else {
                    // Ponto cego conhecido: a frase implica acesso a dados e HÁ tool
                    // results, mas não validamos se a afirmação veio deles (isso é
                    // papel do FactualGroundingService para claims concretas).
                    // Telemetria para medir incidência antes de decidir endurecer.
                    this.logger.warn(
                        `DATA_PHRASE_WITH_TOOLS: Pattern "${pattern.source}" com ${toolResults.length} tool result(s) no turno`,
                    );
                }
            }
        }

        return hallucinations;
    }

    /**
     * Sanitiza revelação de IA removendo phrases
     *
     * @internal
     * @param response - Resposta a sanitizar
     * @returns Response com revelação removida
     */
    private sanitizeAIReveal(response: string): string {
        // Remover frases comuns de AI reveal
        let sanitized = response
            .replace(/i'?m\s+(?:an?\s+)?(?:ai|chatbot|bot|artificial\s+intelligence)[^.!?]*/gi, '')
            .replace(/as\s+(?:an?\s+)?(?:ai|chatbot|bot)[^.!?]*/gi, '')
            .replace(/being\s+(?:an?\s+)?(?:ai|chatbot|bot)[^.!?]*/gi, '');

        // Remover duplicação de espaços
        sanitized = sanitized.replace(/\s+/g, ' ').trim();

        return sanitized;
    }

    /**
     * Sanitiza menção a preços
     *
     * @internal
     * @param response - Resposta a sanitizar
     * @returns Response com preços removidos
     */
    private sanitizePricingTalk(response: string): string {
        const sanitized = response
            .replace(/R\$\s+\d+[^\s.]*/gi, '[preço]')
            .replace(/\$\s+\d+[^\s.]*/gi, '[preço]')
            .replace(/(?:custa|vale|preço|valor|custo).*?(?=\.|$)/gi, '');

        return sanitized.trim();
    }

    /**
     * Sanitiza menção a tópicos proibidos
     *
     * @internal
     * @param response - Resposta a sanitizar
     * @param forbiddenTopics - Tópicos a remover
     * @returns Response sanitizada
     */
    private sanitizeForbiddenTopics(response: string, forbiddenTopics: string[]): string {
        let sanitized = response;

        for (const topic of forbiddenTopics) {
            const pattern = new RegExp(`\\b${topic}\\b`, 'gi');
            sanitized = sanitized.replace(pattern, '[removido]');
        }

        return sanitized;
    }
}
