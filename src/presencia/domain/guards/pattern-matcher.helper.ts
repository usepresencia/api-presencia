/**
 * PatternMatcherHelper
 *
 * Serviço utilitário que fornece métodos reutilizáveis para detecção
 * de padrões regex. Elimina duplicação de loops de pattern matching
 * entre múltiplos guards.
 *
 * **Objetivo:** Fornecer um ponto único de verdade para a lógica
 * de "iterar padrões até encontrar match".
 *
 * **Uso:**
 * ```typescript
 * // Antes (repetido em 3 guards)
 * for (const pattern of this.patterns) {
 *   if (pattern.test(text)) { return true; }
 * }
 *
 * // Depois (centralizado)
 * return PatternMatcherHelper.hasMatch(text, this.patterns);
 * ```
 *
 * @example
 * ```typescript
 * const patterns = [/ai/gi, /bot/gi];
 *
 * // Verificar se existe match
 * if (PatternMatcherHelper.hasMatch("I'm an AI", patterns)) {
 *   // Detectou AI
 * }
 *
 * // Obter todos os matches
 * const matches = PatternMatcherHelper.getMatches("I'm an AI", patterns);
 * // matches = [/ai/gi]
 *
 * // Obter source de padrões encontrados
 * const sources = PatternMatcherHelper.getMatchSources("I'm an AI", patterns);
 * // sources = ["ai"]
 * ```
 */
export class PatternMatcherHelper {
    /**
     * Verifica se texto contém algum match em qualquer padrão
     *
     * Eficiente: para assim que encontrar primeiro match (short-circuit).
     *
     * @param text - Texto a verificar
     * @param patterns - Array de padrões regex
     * @returns true se algum padrão fizer match, false caso contrário
     *
     * @example
     * ```typescript
     * const patterns = [/ignore/gi, /override/gi];
     * if (PatternMatcherHelper.hasMatch(message, patterns)) {
     *   logger.warn('Possível injection detectada');
     * }
     * ```
     */
    static hasMatch(text: string, patterns: RegExp[]): boolean {
        if (!text || text.length === 0) {
            return false;
        }

        return patterns.some(pattern => pattern.test(text));
    }

    /**
     * Obtém todos os padrões que fizeram match em um texto
     *
     * Útil para logging detalhado, auditoria, ou debug.
     *
     * @param text - Texto a verificar
     * @param patterns - Array de padrões regex
     * @returns Array com padrões que fizeram match (pode estar vazio)
     *
     * @example
     * ```typescript
     * const patterns = [/ai/gi, /bot/gi, /chatbot/gi];
     * const matches = PatternMatcherHelper.getMatches("I'm a bot", patterns);
     * // matches = [/bot/gi, /chatbot/gi] (ambos encontrados em "a bot")
     *
     * if (matches.length > 0) {
     *   logger.warn(`Detectados ${matches.length} padrões`);
     * }
     * ```
     */
    static getMatches(text: string, patterns: RegExp[]): RegExp[] {
        if (!text || text.length === 0) {
            return [];
        }

        return patterns.filter(pattern => pattern.test(text));
    }

    /**
     * Obtém source (regex string) de todos os padrões encontrados
     *
     * Útil para logging, já que exibe a regex em forma legível.
     *
     * @param text - Texto a verificar
     * @param patterns - Array de padrões regex
     * @returns Array com `source` de cada padrão que fez match
     *
     * @example
     * ```typescript
     * const patterns = [/ai/gi, /bot/gi];
     * const sources = PatternMatcherHelper.getMatchSources("I'm a bot", patterns);
     * // sources = ["bot"] (apenas "bot" fez match)
     *
     * logger.warn(`Padrões encontrados: ${sources.join(', ')}`);
     * // Output: Padrões encontrados: bot
     * ```
     */
    static getMatchSources(text: string, patterns: RegExp[]): string[] {
        if (!text || text.length === 0) {
            return [];
        }

        return patterns.filter(pattern => pattern.test(text)).map(pattern => pattern.source);
    }

    /**
     * Conta quantos padrões fizeram match
     *
     * Útil para severity: se múltiplos padrões foram encontrados,
     * pode indicar tentativa mais deliberada.
     *
     * @param text - Texto a verificar
     * @param patterns - Array de padrões regex
     * @returns Número de padrões que fizeram match
     *
     * @example
     * ```typescript
     * const patterns = [/ignore/gi, /override/gi, /new rule/gi];
     * const count = PatternMatcherHelper.countMatches(message, patterns);
     *
     * if (count >= 2) {
     *   logger.error('Tentativa deliberada de injection detectada');
     * }
     * ```
     */
    static countMatches(text: string, patterns: RegExp[]): number {
        if (!text || text.length === 0) {
            return 0;
        }

        return patterns.filter(pattern => pattern.test(text)).length;
    }

    /**
     * Encontra PRIMEIRO padrão que fez match
     *
     * Útil quando queremos parar na primeira detecção (mais eficiente
     * do que obter todos os matches).
     *
     * @param text - Texto a verificar
     * @param patterns - Array de padrões regex
     * @returns Primeiro padrão encontrado ou undefined se nenhum
     *
     * @example
     * ```typescript
     * const patterns = [/ai/gi, /bot/gi];
     * const firstMatch = PatternMatcherHelper.findFirstMatch("I'm an AI bot", patterns);
     * // firstMatch = /ai/gi (foi encontrado primeiro em "I'm an AI")
     *
     * if (firstMatch) {
     *   logger.warn(`Padrão encontrado: ${firstMatch.source}`);
     * }
     * ```
     */
    static findFirstMatch(text: string, patterns: RegExp[]): RegExp | undefined {
        if (!text || text.length === 0) {
            return undefined;
        }

        return patterns.find(pattern => pattern.test(text));
    }

    /**
     * Valida que todos os padrões em um array são RegExp válidas
     *
     * Útil para validação em testes ou durante inicialização de serviço.
     *
     * @param patterns - Array de padrões regex
     * @returns true se todos são RegExp válidas, false caso contrário
     *
     * @example
     * ```typescript
     * const patterns = [/ai/gi, /bot/gi];
     * if (!PatternMatcherHelper.validatePatterns(patterns)) {
     *   throw new Error('Padrões inválidos');
     * }
     * ```
     */
    static validatePatterns(patterns: unknown[]): patterns is RegExp[] {
        if (!Array.isArray(patterns)) {
            return false;
        }

        return patterns.every(p => p instanceof RegExp);
    }

    /**
     * Retorna estatísticas sobre detecção em um texto
     *
     * Útil para logging detalhado e análise.
     *
     * @param text - Texto a verificar
     * @param patterns - Array de padrões regex
     * @returns Objeto com estatísticas
     *   - found: número de padrões encontrados
     *   - total: número de padrões testados
     *   - percentage: percentual de padrões que encontraram match
     *   - patterns: lista de padrões encontrados (source)
     *
     * @example
     * ```typescript
     * const patterns = [/ai/gi, /bot/gi, /chatbot/gi];
     * const stats = PatternMatcherHelper.getStats("I'm a bot", patterns);
     * // stats = {
     * //   found: 2,
     * //   total: 3,
     * //   percentage: 66.67,
     * //   patterns: ["bot", "chatbot"]
     * // }
     *
     * logger.debug(`Detecção: ${stats.found}/${stats.total} padrões`);
     * ```
     */
    static getStats(
        text: string,
        patterns: RegExp[],
    ): {
        found: number;
        total: number;
        percentage: number;
        patterns: string[];
    } {
        const foundPatterns = patterns.filter(p => p.test(text));
        const found = foundPatterns.length;
        const total = patterns.length;
        const percentage = total > 0 ? (found / total) * 100 : 0;

        return {
            found,
            total,
            percentage: Math.round(percentage * 100) / 100,
            patterns: foundPatterns.map(p => p.source),
        };
    }
}
