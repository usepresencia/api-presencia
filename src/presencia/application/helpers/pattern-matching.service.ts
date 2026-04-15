/**
 * PatternMatchingService
 *
 * Wrapper injetável que delega para os padrões centralizados em
 * `presencia/domain/guards/patterns.ts`.
 *
 * Sprint 2 #2.4: as cópias inline de regex foram removidas. Esta classe existe
 * apenas para preservar a fachada `@Injectable` consumida por outros serviços.
 *
 * @author Agendaflow
 */
import { Injectable, Logger } from '@nestjs/common';
import {
    LEGAL_THREAT_PATTERNS_TEST,
    LEGAL_THREAT_PATTERNS_GLOBAL,
    ABUSIVE_LANGUAGE_PATTERNS_TEST,
    ABUSIVE_LANGUAGE_PATTERNS_GLOBAL,
    FRUSTRATED_PATTERNS_TEST,
    FRUSTRATED_PATTERNS_GLOBAL,
    countPatternMatches,
    testPatterns,
} from '@/presencia/domain/guards/patterns';

export type PatternType = 'LEGAL_THREAT' | 'ABUSIVE_LANGUAGE' | 'FRUSTRATED';

@Injectable()
export class PatternMatchingService {
    private readonly logger = new Logger(PatternMatchingService.name);

    private readonly testLists: Record<PatternType, RegExp[]> = {
        LEGAL_THREAT: LEGAL_THREAT_PATTERNS_TEST,
        ABUSIVE_LANGUAGE: ABUSIVE_LANGUAGE_PATTERNS_TEST,
        FRUSTRATED: FRUSTRATED_PATTERNS_TEST,
    };

    private readonly globalLists: Record<PatternType, RegExp[]> = {
        LEGAL_THREAT: LEGAL_THREAT_PATTERNS_GLOBAL,
        ABUSIVE_LANGUAGE: ABUSIVE_LANGUAGE_PATTERNS_GLOBAL,
        FRUSTRATED: FRUSTRATED_PATTERNS_GLOBAL,
    };

    hasPattern(text: string, patternType: PatternType): boolean {
        const patterns = this.testLists[patternType];
        if (!patterns) {
            this.logger.warn(`[PATTERN_MATCH] Unknown pattern type: ${patternType}`);
            return false;
        }
        return testPatterns(text, patterns);
    }

    countPatternMatches(text: string, patternType: PatternType): number {
        const patterns = this.globalLists[patternType];
        if (!patterns) return 0;
        return countPatternMatches(text, patterns);
    }

    detectAllPatterns(text: string): PatternType[] {
        const detected: PatternType[] = [];
        for (const patternType of Object.keys(this.testLists) as PatternType[]) {
            if (this.hasPattern(text, patternType)) detected.push(patternType);
        }
        return detected;
    }

    getPatternConfig(): Record<PatternType, number> {
        const config = {} as Record<PatternType, number>;
        for (const [type, list] of Object.entries(this.testLists)) {
            config[type as PatternType] = list.length;
        }
        return config;
    }

    isValidPatternType(type: string): type is PatternType {
        return type in this.testLists;
    }
}
