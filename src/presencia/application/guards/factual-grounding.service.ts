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
 * **`toolResults` não precisa ser só JSON de tool:** o chamador (PresenciaService)
 * também inclui aí o texto de respostas anteriores da própria IA na mesma
 * conversa — uma claim que a IA já disse antes (e que passou grounding
 * naquele momento) continua válida quando repetida depois, sem precisar
 * rechamar a tool a cada turno (ex.: listar preços, cliente escolhe, IA confirma).
 *
 * @example
 * ```typescript
 * const claims = service.extractClaims('Seu agendamento é amanhã às 14h.');
 * const result = service.groundResponse(claims, ['{"dateTime":"2026-04-16T14:00:00"}']);
 * // result.grounded === true (14h aparece no tool result)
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

        // Preços: "R$ 150", "150 reais", "R$150"
        /R\$\s*\d+(?:[.,]\d{2})?/gi,
        /\d+\s*reais/gi,

        // Prazo/duração: "3 a 5 dias úteis", "2 dias", "48 horas"
        /\d{1,3}\s*a\s*\d{1,3}\s*dias?(?:\s*úteis)?/gi,
        /\d{1,3}\s*dias?(?:\s*úteis)?/gi,
        /\d{1,3}\s*horas?\b/gi,

        // IDs cuid-like (20+ chars alfanuméricos minúsculos)
        /\b[a-z0-9]{20,}\b/g,

        // ISO datetime fragments que o LLM pode mencionar
        /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/g,
    ];

    /**
     * Padrões que identificam uma afirmação de AÇÃO CONCLUÍDA (agendei, confirmei,
     * cancelei, remarquei — formal ou 1ª pessoa informal). Separado de `claimPatterns`
     * de propósito: ao contrário de preço/prazo/horário sugerido, essa categoria não
     * pode ser respaldada por texto de um turno anterior — "já disse algo parecido
     * antes" não prova que a ação aconteceu agora. Ver `groundActionClaims`.
     */
    private readonly actionClaimPatterns: RegExp[] = [
        /\b(?:agendei|agendado)\b/gi,
        /\b(?:marquei|marcado)\b/gi,
        /\b(?:confirmei|confirmado)\b/gi,
        /\b(?:cancelei|cancelado)\b/gi,
        /\b(?:remarquei|remarcado)\b/gi,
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
        return this.extractWithPatterns(response, this.claimPatterns);
    }

    /**
     * Extrai claims de AÇÃO CONCLUÍDA (agendei, confirmei, cancelei, remarquei).
     * Devem ser verificadas com `groundActionClaims`, não com `groundResponse` —
     * ver comentário em `actionClaimPatterns`.
     *
     * @param response - Texto da resposta do LLM
     * @returns Array de verbos de ação detectados
     */
    extractActionClaims(response: string): string[] {
        return this.extractWithPatterns(response, this.actionClaimPatterns);
    }

    private extractWithPatterns(response: string, patterns: RegExp[]): string[] {
        if (!response || response.trim().length === 0) return [];

        const claims = new Set<string>();
        for (const pattern of patterns) {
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

        // Preço "r$ 120" → "120"; "r$ 40,00" → "40" e "40.00"; "r$ 1.200,00" → "1200" e "1200.00".
        // O tool result serializa o preço como número JS puro (JSON.stringify(40) === "40",
        // sem ",00"), então a claim em pt-BR (sempre com centavos) precisa da forma inteira
        // pra bater — sem isso, todo preço redondo (a maioria dos casos reais) fica "sem respaldo".
        const priceMatch = claim.match(/^r\$\s*(\d[\d.,]*)$/);
        if (priceMatch) {
            const value = this.parseBrCurrency(priceMatch[1]);
            if (value !== null) {
                variants.add(String(value));
                variants.add(value.toFixed(2));
            } else {
                variants.add(priceMatch[1].replace(',', '.'));
            }
        }

        // Prazo em dias/horas → minutos, pra bater com `durationMinutes` do tool
        // result (só existe em minutos no banco; a IA sempre converte pra dia/hora
        // na resposta). "3 a 5 dias úteis" vira as duas pontas do intervalo —
        // qualquer uma batendo já ancora a claim.
        const dayRangeMatch = claim.match(/^(\d{1,3})\s*a\s*(\d{1,3})\s*dias?(?:\s*úteis)?$/);
        if (dayRangeMatch) {
            const [, d1, d2] = dayRangeMatch;
            variants.add(String(Number(d1) * 1440));
            variants.add(String(Number(d2) * 1440));
        } else {
            const dayMatch = claim.match(/^(\d{1,3})\s*dias?(?:\s*úteis)?$/);
            if (dayMatch) {
                variants.add(String(Number(dayMatch[1]) * 1440));
            }
        }
        const hourMatch = claim.match(/^(\d{1,3})\s*horas?$/);
        if (hourMatch) {
            variants.add(String(Number(hourMatch[1]) * 60));
        }

        return [...variants];
    }

    /**
     * Converte um número no formato monetário brasileiro (ponto como separador
     * de milhar, vírgula como decimal — ex.: "1.200,00") para `number`. Sem
     * vírgula, assume que não há separador de milhar (ex.: "120" ou "120.00").
     */
    private parseBrCurrency(raw: string): number | null {
        const normalized = raw.includes(',') ? raw.replace(/\./g, '').replace(',', '.') : raw;
        const value = Number(normalized);
        return Number.isNaN(value) ? null : value;
    }

    /** Claims que um texto do tenant pode ancorar: preço e prazo, nunca horário, data ou ID. */
    private isReferenceableClaim(claim: string): boolean {
        return /^r\$|reais$|\bdias?\b|úteis$|horas?$/.test(claim);
    }

    /**
     * Verifica se as claims extraídas estão ancoradas nos tool results do turno.
     *
     * **Regra:** Se há claims E nenhum tool result foi produzido no turno,
     * todas as claims são consideradas ungrounded. Se há tool results,
     * cada claim é verificada contra o conteúdo serializado dos resultados.
     *
     * @param claims - Claims extraídas pelo extractClaims()
     * @param toolResults - Conteúdo dos tool results do turno, mais (a critério do
     *   chamador) texto de respostas anteriores da própria IA na mesma conversa
     * @param referenceTexts - Dados do próprio tenant já presentes no prompt (contexto de
     *   negócio, restrições operacionais). Ancoram só claims de preço e prazo: um horário
     *   ou data escrito ali ("funcionamos das 9h às 18h") não prova disponibilidade.
     * @returns GroundingResult indicando se está ancorado e quais claims falharam
     */
    groundResponse(
        claims: string[],
        toolResults: string[],
        referenceTexts: string[] = [],
    ): GroundingResult {
        if (claims.length === 0) {
            // Sem claims detectadas → resposta genérica, nada para verificar
            return { grounded: true, ungroundedClaims: [] };
        }

        if (referenceTexts.length > 0) {
            const referenceText = referenceTexts.join(' ').toLowerCase();
            claims = claims.filter(
                claim =>
                    !(
                        this.isReferenceableClaim(claim) &&
                        this.normalizeClaimVariants(claim).some(v => referenceText.includes(v))
                    ),
            );
            if (claims.length === 0) {
                return { grounded: true, ungroundedClaims: [] };
            }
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
            return !variants.some(v => toolResultsText.includes(v));
        });

        if (ungroundedClaims.length > 0) {
            this.logger.warn(
                `[FACTUAL_GROUNDING]: ${ungroundedClaims.length}/${claims.length} claim(s) não encontrada(s) nos tool results: ${ungroundedClaims.join(', ')}`,
            );
            return { grounded: false, ungroundedClaims };
        }

        return { grounded: true, ungroundedClaims: [] };
    }

    /**
     * Verifica claims de AÇÃO CONCLUÍDA (extraídas por `extractActionClaims`).
     *
     * Diferente de `groundResponse`, aqui não é feita busca textual — uma claim
     * como "agendei" nunca vai aparecer literalmente no JSON de `create_appointment`
     * (`{"id":"...","success":true}`), e texto de um turno anterior (ex.: a IA
     * sugeriu um horário) nunca prova que a ação foi executada agora. O único
     * respaldo válido é a tool de ação correspondente ter rodado com sucesso
     * NESTE turno.
     *
     * @param actionClaims - Claims extraídas por extractActionClaims()
     * @param actionToolSucceeded - true se create_appointment/confirm_appointment/
     *   cancel_appointment/reschedule_appointment rodou com sucesso neste turno
     */
    groundActionClaims(actionClaims: string[], actionToolSucceeded: boolean): GroundingResult {
        if (actionClaims.length === 0) {
            return { grounded: true, ungroundedClaims: [] };
        }

        if (!actionToolSucceeded) {
            this.logger.warn(
                `[FACTUAL_GROUNDING]: claim(s) de ação concluída sem nenhuma tool de ação bem-sucedida no turno: ${actionClaims.join(', ')}`,
            );
            return { grounded: false, ungroundedClaims: actionClaims };
        }

        return { grounded: true, ungroundedClaims: [] };
    }
}
