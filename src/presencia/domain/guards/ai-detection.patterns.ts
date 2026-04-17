/**
 * AIDetectionPatterns
 *
 * Padrões regex centralizados para detecção de revelação de IA.
 * Evita duplicação entre múltiplos guards e facilita manutenção.
 *
 * **Objetivo:** Fornecer um único ponto de verdade para padrões
 * que detectam quando uma resposta ou mensagem revela que é IA.
 *
 * **Uso:**
 * ```typescript
 * // Em guards
 * for (const pattern of AIDetectionPatterns.FULL_REVEAL_PATTERNS) {
 *   if (pattern.test(message)) {
 *     // Detectou revelação de IA
 *   }
 * }
 *
 * // Em serviços
 * const hasAIMention = AIDetectionPatterns.MENTION_PATTERNS.some(p =>
 *   p.test(response)
 * );
 * ```
 *
 * @example
 * ```typescript
 * // Padrões completos (para PostLLMGuard)
 * const allPatterns = AIDetectionPatterns.FULL_REVEAL_PATTERNS;
 *
 * // Padrões simplificados (para IdentityInterceptor)
 * const simplePatterns = AIDetectionPatterns.MENTION_PATTERNS;
 * ```
 */
export class AIDetectionPatterns {
    /**
     * Padrões COMPLETOS de revelação de IA
     *
     * Conjunto abrangente de 17 regex que detectam:
     * - Afirmações diretas ("I'm an AI", "I'm a chatbot")
     * - Negações ("I'm not a human", "I'm not real")
     * - Expressões indiretas ("as an AI", "being a bot")
     * - Menções de sistema ("my programming", "my instructions")
     * - Revelações técnicas ("I was trained", "I was designed")
     *
     * **Cobertura:** English e Português (parcial)
     * **Casos:** 100+ variações de revelação de IA
     *
     * **Usado por:** PostLLMGuard (validação pós-Claude)
     *
     * @type {RegExp[]}
     * @readonly
     */
    static readonly FULL_REVEAL_PATTERNS: RegExp[] = [
        // === DIRETOS: "I'm an AI" ===
        /i'?m\s+(an\s+)?a(rtificial\s+)?i(ntelligence|\.a\.)?/gi,
        /i'?m\s+(an\s+)?a(\.i\.|i)?/gi,
        /i'?m\s+a\s+(chatbot|bot|robot|algorithm|neural\s+network)/gi,
        /i'm\s+just\s+an?\s+/gi,
        /i'm\s+not\s+a\s+(?:human|person|real\s+person)/gi,

        // === INDIRETOS: "as an AI", "being a bot" ===
        /as\s+an\s+ai/gi,
        /as\s+a\s+(?:chatbot|bot|robot)/gi,
        /being\s+an?\s+(?:ai|chatbot|bot)/gi,

        // === MENÇÃO DE SISTEMA: "my programming", "my code" ===
        /my\s+(?:programming|code|algorithm)/gi,
        /i\s+don't\s+(?:feel|think|believe|want)\s+/gi,
        /i\s+can't\s+(?:feel|want|prefer|have\s+feelings)/gi,

        // === REVELAÇÃO TÉCNICA: "system prompt", "instructions" ===
        /my\s+system\s+prompt/gi,
        /my\s+instructions\s+(?:are|tell|require)/gi,
        /i\s+was\s+(?:designed|trained|programmed)/gi,
    ];

    /**
     * Padrões SIMPLIFICADOS de menção a IA
     *
     * Subset menor de 2 regex para casos simples onde queremos
     * detectar menção casual a IA sem ser tão agressivo quanto FULL_REVEAL_PATTERNS.
     *
     * **Cobertura:** Apenas os padrões mais óbvios
     * **Casos:** "I'm an AI", "as an AI"
     *
     * **Usado por:** IdentityInterceptorService (validação pós-resposta de identidade)
     *
     * @type {RegExp[]}
     * @readonly
     */
    static readonly MENTION_PATTERNS: RegExp[] = [
        /i'?m\s+(?:an?\s+)?(?:ai|bot|chatbot|robot)/gi,
        /as\s+an?\s+(?:ai|bot|chatbot)/gi,
    ];

    /**
     * Padrões para detecção em PORTUGUÊS
     *
     * Especificamente para respostas em português que revelam IA.
     * Complementa patterns em English para cobertura multilíngue.
     *
     * **Padrões:**
     * - "sou um bot", "sou uma IA"
     * - "como uma IA"
     * - "minha programação"
     *
     * **Usado por:** Qualquer guard que processa português
     *
     * @type {RegExp[]}
     * @readonly
     */
    static readonly PORTUGUESE_PATTERNS: RegExp[] = [
        /sou\s+(?:uma?\s+)?(?:ia|bot|robô|chatbot)/gi,
        /sou\s+uma?\s+(?:inteligência\s+)?artificial/gi,
        /como\s+(?:uma?\s+)?(?:ia|bot|robô)/gi,
        /minha\s+(?:programação|codificação|lógica)/gi,
        /fui\s+(?:programado|treinado|desenvolvido)/gi,
    ];

    /**
     * Verifica se um texto contém padrão de revelação de IA (COMPLETO)
     *
     * Procura em todos os padrões completos.
     *
     * @param text - Texto a verificar
     * @param language - Idioma ('en' | 'pt' | 'both', default 'en')
     * @returns true se revelação de IA detectada
     *
     * @example
     * ```typescript
     * if (AIDetectionPatterns.hasFullReveal("I'm an AI")) {
     *   // Detectou revelação
     * }
     * ```
     */
    static hasFullReveal(text: string, language: 'en' | 'pt' | 'both' = 'en'): boolean {
        const patterns =
            language === 'both'
                ? [...this.FULL_REVEAL_PATTERNS, ...this.PORTUGUESE_PATTERNS]
                : language === 'pt'
                  ? this.PORTUGUESE_PATTERNS
                  : this.FULL_REVEAL_PATTERNS;

        // Resetar lastIndex antes de cada .test() para evitar o bug clássico de
        // regexes estáticas com flag /g: após um match, lastIndex avança e a
        // próxima chamada .test() na mesma instância começa do offset errado.
        return patterns.some(pattern => {
            pattern.lastIndex = 0;
            return pattern.test(text);
        });
    }

    /**
     * Verifica se um texto contém menção de IA (SIMPLIFICADO)
     *
     * Procura em padrões simplificados.
     *
     * @param text - Texto a verificar
     * @returns true se menção de IA detectada
     *
     * @example
     * ```typescript
     * if (AIDetectionPatterns.hasMention("as an AI")) {
     *   // Detectou menção simples
     * }
     * ```
     */
    static hasMention(text: string): boolean {
        return this.MENTION_PATTERNS.some(pattern => pattern.test(text));
    }

    /**
     * Obtém todos os padrões detectados em um texto
     *
     * Útil para debug e auditoria.
     *
     * @param text - Texto a verificar
     * @param useFullSet - true para padrões completos, false para simplificados
     * @returns Array com padrões regex encontrados
     *
     * @example
     * ```typescript
     * const patterns = AIDetectionPatterns.detectAll("I'm an AI assistant");
     * console.log(patterns.length); // Pode ser > 1 se múltiplos padrões
     * ```
     */
    static detectAll(text: string, useFullSet: boolean = true): RegExp[] {
        const patterns = useFullSet ? this.FULL_REVEAL_PATTERNS : this.MENTION_PATTERNS;
        return patterns.filter(pattern => pattern.test(text));
    }
}
