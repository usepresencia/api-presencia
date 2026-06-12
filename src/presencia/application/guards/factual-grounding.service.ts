import { Injectable, Logger } from '@nestjs/common';

/**
 * Resultado do grounding factual de uma resposta do LLM.
 */
export interface GroundingResult {
    /** true se todas as claims estão ancoradas em tool results, ou se não há claims */
    grounded: boolean;
    /** Snippets da resposta que não foram encontrados em nenhum tool result */
    ungroundedClaims: string[];
}

/**
 * FactualGroundingService
 *
 * Verifica se afirmações concretas presentes na resposta do LLM estão
 * ancoradas nos dados retornados pelas tools do mesmo turno.
 *
 * **Princípio central:**
 * Uma afirmação factual (horário, data, nome de profissional, preço, ID de
 * agendamento) sem respaldo de um tool result do turno é, por definição,
 * inventada pelo modelo.
 *
 * **Limitação intencional:**
 * Este serviço não parseia semântica — ele verifica se o snippet textual
 * da claim aparece literalmente em algum tool result serializado. Para
 * domínios onde os dados chegam em JSON, isso cobre horários ISO, preços
 * numéricos e nomes de profissionais retornados pelas tools.
 *
 * @example
 * ```typescript
 * const claims = service.extractClaims('Seu agendamento é amanhã às 14h.');
 * const result = service.groundResponse(claims, ['{"dateTime":"2026-04-16T14:00:00"}']);
 * // result.grounded === true (14h aparece no tool result)
 *
 * // Com datas relativas (now = 2026-06-12):
 * const result2 = service.groundResponse(
 *   ['amanhã às 14'],
 *   ['{"dateTime":"2026-06-13T14:00:00"}'],
 *   new Date('2026-06-12T10:00:00'),
 * );
 * // result2.grounded === true (2026-06-13 e 14: aparecem no tool result)
 * ```
 */
@Injectable()
export class FactualGroundingService {
    private readonly logger = new Logger(FactualGroundingService.name);

    /**
     * Padrões que identificam claims factuais concretas na resposta do LLM.
     * Cada match é extraído como snippet para verificação contra tool results.
     */
    private readonly claimPatterns: RegExp[] = [
        // Horários: "14h", "14h30", "14:30"
        /\b\d{1,2}h\d{0,2}\b/g,
        /\b\d{2}:\d{2}\b/g,

        // Datas relativas com horário: "amanhã às 14", "terça às 9h"
        /(?:amanhã|hoje|depois de amanhã)\s+(?:às?\s+)?\d{1,2}/gi,
        /(?:segunda|terça|quarta|quinta|sexta|sábado|domingo)(?:-feira)?\s+(?:às?\s+)?\d{1,2}/gi,

        // Status de agendamento com afirmação concreta
        /(?:agendado|confirmado|marcado|cancelado)\s+(?:para|com sucesso)/gi,

        // Preços: "R$ 150", "150 reais", "R$150"
        /R\$\s*\d+(?:[.,]\d{2})?/gi,
        /\d+\s*reais/gi,

        // IDs cuid-like (20+ chars alfanuméricos minúsculos)
        /\b[a-z0-9]{20,}\b/g,

        // ISO datetime fragments que o LLM pode mencionar
        /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/g,
    ];

    /**
     * Extrai claims factuais concretas de uma resposta do LLM.
     *
     * Retorna array de strings únicas que representam afirmações
     * verificáveis (horários, datas, preços, IDs, status).
     *
     * @param response - Texto da resposta do LLM
     * @returns Array de snippets de claims detectados
     */
    extractClaims(response: string): string[] {
        if (!response || response.trim().length === 0) return [];

        const claims = new Set<string>();
        for (const pattern of this.claimPatterns) {
            // Resetar lastIndex para cada uso com flag /g
            pattern.lastIndex = 0;
            let match: RegExpExecArray | null;
            while ((match = pattern.exec(response)) !== null) {
                claims.add(match[0].trim().toLowerCase());
            }
        }

        return [...claims];
    }

    /**
     * Normaliza uma claim para variantes equivalentes que podem aparecer no JSON dos tool results.
     *
     * Exemplos:
     * - `14h`   → [`14h`, `14:00`, `14:`]
     * - `14h30` → [`14h30`, `14:30`]
     * - `r$ 120` → [`r$ 120`, `120`]
     *
     * @internal
     */
    private normalizeClaimVariants(claim: string): string[] {
        const variants = new Set<string>([claim]);

        // Horário "14h" → "14:00", "14h30" → "14:30"
        const timeMatch = claim.match(/^(\d{1,2})h(\d{0,2})$/);
        if (timeMatch) {
            const [, h, m] = timeMatch;
            variants.add(`${h}:${m.padEnd(2, '0')}`);
            variants.add(`${h}:`); // prefixo para "14:00:00"
        }

        // Preço "r$ 120" → "120" e "r$120"
        const priceMatch = claim.match(/^r\$\s*(\d[\d.,]*)$/);
        if (priceMatch) {
            variants.add(priceMatch[1].replace(',', '.'));
        }

        return [...variants];
    }

    /** Dias da semana em pt-BR no índice retornado por Date.getDay() (0 = domingo). */
    private static readonly WEEKDAYS_PT = [
        'domingo',
        'segunda',
        'terça',
        'quarta',
        'quinta',
        'sexta',
        'sábado',
    ];

    /**
     * Resolve claims de data relativa para o dia ISO correspondente.
     *
     * Suporta os mesmos formatos capturados pelos claimPatterns:
     * - "hoje às 15" / "amanhã às 14" / "depois de amanhã às 9"
     * - "terça às 9" / "segunda-feira às 10" (próxima ocorrência; hoje conta)
     *
     * Usa a data local do servidor (mesma referência do prompt em
     * buildCurrentDateTimeSection). Retorna null se a claim não é relativa.
     *
     * @internal
     */
    private resolveRelativeDateClaim(
        claim: string,
        now: Date,
    ): { dateIso: string; hourFragment: string } | null {
        const dayOffsetMatch = claim.match(
            /^(hoje|amanhã|depois de amanhã)\s+(?:às?\s+)?(\d{1,2})$/,
        );
        const weekdayMatch = claim.match(
            /^(segunda|terça|quarta|quinta|sexta|sábado|domingo)(?:-feira)?\s+(?:às?\s+)?(\d{1,2})$/,
        );

        let targetDate: Date | null = null;
        let hour: string | null = null;

        if (dayOffsetMatch) {
            const offsets: Record<string, number> = {
                hoje: 0,
                amanhã: 1,
                'depois de amanhã': 2,
            };
            targetDate = new Date(now);
            targetDate.setDate(targetDate.getDate() + offsets[dayOffsetMatch[1]]);
            hour = dayOffsetMatch[2];
        } else if (weekdayMatch) {
            const targetDow = FactualGroundingService.WEEKDAYS_PT.indexOf(weekdayMatch[1]);
            if (targetDow === -1) return null;
            const delta = (targetDow - now.getDay() + 7) % 7; // hoje conta como 0
            targetDate = new Date(now);
            targetDate.setDate(targetDate.getDate() + delta);
            hour = weekdayMatch[2];
        }

        if (!targetDate || hour === null) return null;

        const y = targetDate.getFullYear();
        const m = String(targetDate.getMonth() + 1).padStart(2, '0');
        const d = String(targetDate.getDate()).padStart(2, '0');
        return {
            dateIso: `${y}-${m}-${d}`,
            hourFragment: `${hour.padStart(2, '0')}:`,
        };
    }

    /**
     * Verifica se as claims extraídas estão ancoradas nos tool results do turno.
     *
     * **Regra:** Se há claims E nenhum tool result foi produzido no turno,
     * todas as claims são consideradas ungrounded. Se há tool results,
     * cada claim é verificada contra o conteúdo serializado dos resultados.
     *
     * @param claims - Claims extraídas pelo extractClaims()
     * @param toolResults - Conteúdo dos tool results do turno (strings serializadas)
     * @returns GroundingResult indicando se está ancorado e quais claims falharam
     */
    groundResponse(
        claims: string[],
        toolResults: string[],
        now: Date = new Date(),
    ): GroundingResult {
        if (claims.length === 0) {
            // Sem claims detectadas → resposta genérica, nada para verificar
            return { grounded: true, ungroundedClaims: [] };
        }

        if (toolResults.length === 0) {
            // Há claims mas nenhum tool foi executado neste turno → tudo inventado
            this.logger.warn(
                `[FACTUAL_GROUNDING]: ${claims.length} claim(s) detectada(s) sem nenhum tool result no turno`,
            );
            return { grounded: false, ungroundedClaims: claims };
        }

        // Consolidar todos os tool results em uma string lowercase para busca
        const toolResultsText = toolResults.join(' ').toLowerCase();

        const ungroundedClaims = claims.filter(claim => {
            const variants = this.normalizeClaimVariants(claim);
            if (variants.some(v => toolResultsText.includes(v))) {
                return false;
            }
            // Datas relativas ("amanhã às 14", "terça às 9"): resolve para o dia
            // ISO usando a data atual e exige data E hora no texto dos tool results.
            const relative = this.resolveRelativeDateClaim(claim, now);
            if (relative) {
                return !(
                    toolResultsText.includes(relative.dateIso) &&
                    toolResultsText.includes(relative.hourFragment)
                );
            }
            return true;
        });

        if (ungroundedClaims.length > 0) {
            this.logger.warn(
                `[FACTUAL_GROUNDING]: ${ungroundedClaims.length}/${claims.length} claim(s) não encontrada(s) nos tool results: ${ungroundedClaims.join(', ')}`,
            );
            return { grounded: false, ungroundedClaims };
        }

        return { grounded: true, ungroundedClaims: [] };
    }
}
