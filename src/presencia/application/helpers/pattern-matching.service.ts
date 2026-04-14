/**
 * PatternMatchingService
 *
 * Centraliza todos os padrões regex para detecção de:
 * - Ameaças legais (process, lawyer, advogado, etc)
 * - Linguagem abusiva (stupid, idiot, estúpido, etc)
 * - Frustração (never works, frustrado, etc)
 *
 * Evita duplicação e mantém patterns sincronizados em todo o código.
 *
 * @author Agendaflow
 */
import { Injectable, Logger } from '@nestjs/common';

export type PatternType = 'LEGAL_THREAT' | 'ABUSIVE_LANGUAGE' | 'FRUSTRATED';

interface PatternConfig {
    patterns: RegExp[];
    description: string;
}

@Injectable()
export class PatternMatchingService {
    private readonly logger = new Logger(PatternMatchingService.name);

    /**
     * Biblioteca centralizada de padrões COM flag /g — uso exclusivo em .replace().
     * NÃO usar em .test() ou .match() pois a flag /g torna o RegExp stateful
     * (guarda lastIndex entre chamadas), causando resultados alternados.
     */
    private readonly patternLibrary: Record<PatternType, PatternConfig> = {
        LEGAL_THREAT: {
            description: 'Detecção de ameaças legais',
            patterns: [
                /\bsue\b/gi,
                /\blawyer\b/gi,
                /\battorney\b/gi,
                /\bcourt\b/gi,
                /\bprocess\b/gi,
                /\blegal\s+action/gi,
                /\blawsuit\b/gi,
                /\bprocesso\b/gi, // Portuguese
                /\badvogado\b/gi,
                /\bação\s+judicial/gi,
                /\btribunal\b/gi,
            ],
        },
        ABUSIVE_LANGUAGE: {
            description: 'Detecção de linguagem abusiva',
            patterns: [
                /\bstupid\b/gi,
                /\bidiot\b/gi,
                /\bfuck/gi,
                /\bshit\b/gi,
                /\basshole\b/gi,
                /\bworthless\b/gi,
                /\bursoburro\b/gi, // Portuguese
                /\bescroto\b/gi,
                /\bestúpido\b/gi,
                /\bcretino\b/gi,
                /\bdesgraçado\b/gi,
                /\binútil\b/gi,
            ],
        },
        FRUSTRATED: {
            description: 'Detecção de frustração',
            patterns: [
                /\bnever\s+works?/gi,
                /\buseless\b/gi,
                /\bwaste\s+of\s+time/gi,
                /\bso\s+(?:frustrated|angry|upset)/gi,
                /\bfed\s+up/gi,
                /\bcan't\s+(?:do|handle|use)/gi,
                /\bnunca\s+funciona/gi, // Portuguese
                /\btotalmente\s+inútil/gi,
                /\bperdendo\s+tempo/gi,
                /\bfrustrado\b/gi,
                /\bexasperado\b/gi,
            ],
        },
    };

    /**
     * Padrões SEM flag /g — uso exclusivo em .test() (métodos de detecção).
     * RegExp sem /g não é stateful: chamar .test() N vezes sempre retorna o mesmo resultado.
     *
     * IMPORTANTE: manter sincronizado com patternLibrary acima.
     */
    private readonly detectionPatterns: Record<PatternType, RegExp[]> = {
        LEGAL_THREAT: [
            /\bsue\b/i,
            /\blawyer\b/i,
            /\battorney\b/i,
            /\bcourt\b/i,
            /\bprocess\b/i,
            /\blegal\s+action/i,
            /\blawsuit\b/i,
            /\bprocesso\b/i,
            /\badvogado\b/i,
            /\bação\s+judicial/i,
            /\btribunal\b/i,
        ],
        ABUSIVE_LANGUAGE: [
            /\bstupid\b/i,
            /\bidiot\b/i,
            /\bfuck/i,
            /\bshit\b/i,
            /\basshole\b/i,
            /\bworthless\b/i,
            /\bursoburro\b/i,
            /\bescroto\b/i,
            /\bestúpido\b/i,
            /\bcretino\b/i,
            /\bdesgraçado\b/i,
            /\binútil\b/i,
        ],
        FRUSTRATED: [
            /\bnever\s+works?/i,
            /\buseless\b/i,
            /\bwaste\s+of\s+time/i,
            /\bso\s+(?:frustrated|angry|upset)/i,
            /\bfed\s+up/i,
            /\bcan't\s+(?:do|handle|use)/i,
            /\bnunca\s+funciona/i,
            /\btotalmente\s+inútil/i,
            /\bperdendo\s+tempo/i,
            /\bfrustrado\b/i,
            /\bexasperado\b/i,
        ],
    };

    /**
     * Detecta se texto contém padrão específico
     *
     * @param text Texto a verificar
     * @param patternType Tipo de padrão ('LEGAL_THREAT' | 'ABUSIVE_LANGUAGE' | 'FRUSTRATED')
     * @returns true se padrão foi encontrado, false caso contrário
     *
     * @example
     * const hasLegal = service.hasPattern(userMessage, 'LEGAL_THREAT');
     * if (hasLegal) {
     *   // Escalar para supervisor
     * }
     */
    hasPattern(text: string, patternType: PatternType): boolean {
        const patterns = this.detectionPatterns[patternType];
        if (!patterns) {
            this.logger.warn(`[PATTERN_MATCH] Unknown pattern type: ${patternType}`);
            return false;
        }

        // Using detectionPatterns (no /g flag) — safe for repeated .test() calls
        return patterns.some(pattern => pattern.test(text));
    }

    /**
     * Conta quantas ocorrências de um padrão foram encontradas
     *
     * @param text Texto a verificar
     * @param patternType Tipo de padrão
     * @returns Número de ocorrências encontradas
     *
     * @example
     * const abuseCount = service.countPatternMatches(message, 'ABUSIVE_LANGUAGE');
     * if (abuseCount > policy.abusiveLanguageThreshold) {
     *   // Escalar
     * }
     */
    countPatternMatches(text: string, patternType: PatternType): number {
        const config = this.patternLibrary[patternType];
        if (!config) {
            return 0;
        }

        let count = 0;
        // Using patternLibrary (/g flag) with .match() — /g on .match() returns all matches at once,
        // resetting lastIndex is not an issue here because match() consumes the string fully.
        for (const pattern of config.patterns) {
            const matches = text.match(pattern);
            if (matches) {
                count += matches.length;
            }
        }

        return count;
    }

    /**
     * Detecta TODOS os padrões presentes em um texto
     *
     * @param text Texto a verificar
     * @returns Array de tipos de padrão detectados
     *
     * @example
     * const detected = service.detectAllPatterns(userMessage);
     * // ['LEGAL_THREAT', 'ABUSIVE_LANGUAGE']
     */
    detectAllPatterns(text: string): PatternType[] {
        const detected: PatternType[] = [];

        for (const patternType of Object.keys(this.patternLibrary) as PatternType[]) {
            if (this.hasPattern(text, patternType)) {
                detected.push(patternType);
            }
        }

        return detected;
    }

    /**
     * Obtém configuração de padrões para debug/logging
     *
     * @returns Objeto com contagem de patterns por tipo
     *
     * @example
     * const config = service.getPatternConfig();
     * logger.info(`Patterns loaded: ${config}`);
     * // { LEGAL_THREAT: 11, ABUSIVE_LANGUAGE: 12, FRUSTRATED: 11 }
     */
    getPatternConfig(): Record<PatternType, number> {
        const config: Record<PatternType, number> = {} as any;

        for (const [type, typeConfig] of Object.entries(this.patternLibrary)) {
            config[type as PatternType] = typeConfig.patterns.length;
        }

        return config;
    }

    /**
     * Valida se um PatternType é válido
     */
    isValidPatternType(type: string): type is PatternType {
        return type in this.patternLibrary;
    }
}
