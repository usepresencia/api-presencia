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
     * - `14h`   → [`14h`, `14:00`, `14:`, `t17:`]  (t17: = UTC de SP+3, para .toISOString())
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

            // Variante UTC: tool results serializam com .toISOString() (UTC).
            // America/Sao_Paulo = UTC-3 (fixo, sem DST desde 2019), logo UTC = SP + 3.
            // O prefixo 't' fica lowercase porque toolResultsText é lowercased.
            const hNum = parseInt(h, 10);
            const hUtc = (hNum + 3) % 24;
            variants.add(`t${String(hUtc).padStart(2, '0')}:`);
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
     * Timezone de negócio. Brasil não tem DST desde 2019, então o offset é fixo.
     * Quando houver timezone por tenant, este é o único ponto a parametrizar
     * (junto com buildCurrentDateTimeSection no prompt builder).
     */
    private static readonly BUSINESS_TZ = 'America/Sao_Paulo';
    private static readonly BUSINESS_UTC_OFFSET = '-03:00';

    /** Data-calendário (YYYY-MM-DD) de um instante no timezone de negócio. */
    private businessDateOf(instant: Date): string {
        return new Intl.DateTimeFormat('en-CA', {
            timeZone: FactualGroundingService.BUSINESS_TZ,
        }).format(instant);
    }

    /** Soma dias a uma data-calendário YYYY-MM-DD (aritmética em UTC ao meio-dia, imune a borda de fuso). */
    private addDays(dateIso: string, days: number): string {
        const d = new Date(`${dateIso}T12:00:00Z`);
        d.setUTCDate(d.getUTCDate() + days);
        return d.toISOString().slice(0, 10);
    }

    /**
     * Resolve claims de data relativa para fragmentos posicionais de busca.
     *
     * Suporta os mesmos formatos capturados pelos claimPatterns:
     * - "hoje às 15" / "amanhã às 14" / "depois de amanhã às 9"
     * - "terça às 9" / "segunda-feira às 10" (próxima ocorrência; hoje conta)
     *
     * Retorna DOIS fragmentos posicionais (naive e UTC) para cobrir tanto
     * serialização local ("2026-06-13T14:00:00") quanto UTC via .toISOString()
     * ("2026-06-13T17:00:00.000Z" para 14h em America/Sao_Paulo).
     *
     * Retorna null se a claim não é relativa ou se a hora é inválida (> 23).
     *
     * @internal
     */
    private resolveRelativeDateClaim(claim: string, now: Date): { fragments: string[] } | null {
        const dayOffsetMatch = claim.match(
            /^(hoje|amanhã|depois de amanhã)\s+(?:às?\s+)?(\d{1,2})$/,
        );
        const weekdayMatch = claim.match(
            /^(segunda|terça|quarta|quinta|sexta|sábado|domingo)(?:-feira)?\s+(?:às?\s+)?(\d{1,2})$/,
        );

        let targetDateIso: string | null = null;
        let hourStr: string | null = null;

        if (dayOffsetMatch) {
            const offsets: Record<string, number> = {
                hoje: 0,
                amanhã: 1,
                'depois de amanhã': 2,
            };
            const businessToday = this.businessDateOf(now);
            targetDateIso = this.addDays(businessToday, offsets[dayOffsetMatch[1]]);
            hourStr = dayOffsetMatch[2];
        } else if (weekdayMatch) {
            const targetDow = FactualGroundingService.WEEKDAYS_PT.indexOf(weekdayMatch[1]);
            if (targetDow === -1) return null;
            const businessToday = this.businessDateOf(now);
            const businessDow = new Date(`${businessToday}T12:00:00Z`).getUTCDay();
            const delta = (targetDow - businessDow + 7) % 7; // hoje conta como 0
            targetDateIso = this.addDays(businessToday, delta);
            hourStr = weekdayMatch[2];
        }

        if (!targetDateIso || hourStr === null) return null;

        const hourNum = parseInt(hourStr, 10);
        // Rejeitar horas inválidas
        if (hourNum > 23) return null;

        const hh = String(hourNum).padStart(2, '0');

        // Fragment A: serialização naive/local — "2026-06-13T14:00:00" → lowercased → "2026-06-13t14:..."
        const fragA = `${targetDateIso}t${hh}:`;

        // Fragment B: serialização UTC via .toISOString() — "2026-06-13T17:00:00.000Z" → lowercased → "2026-06-13t17:..."
        const fragB = new Date(
            `${targetDateIso}T${hh}:00:00${FactualGroundingService.BUSINESS_UTC_OFFSET}`,
        )
            .toISOString()
            .slice(0, 14)
            .toLowerCase();

        return { fragments: [fragA, fragB] };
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
            // Datas relativas ("amanhã às 14", "terça às 9"): resolve para fragmentos
            // posicionais YYYY-MM-DDTHH: nas duas representações (naive local e UTC
            // com offset -03:00 de America/Sao_Paulo). Match positivo em qualquer
            // um dos fragmentos ancora a claim.
            const relative = this.resolveRelativeDateClaim(claim, now);
            if (relative) {
                return !relative.fragments.some(f => toolResultsText.includes(f));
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
