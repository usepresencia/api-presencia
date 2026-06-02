/**
 * PresenciaSecurityService
 *
 * Consolida toda a lógica de segurança do Presencia:
 * - Detecção de padrões perigosos (ameaça legal, linguagem abusiva)
 * - Redação de Informações Pessoais Identificáveis (PII)
 * - Detecção de injeção de prompt
 * - Validação de mensagens
 *
 * Usa os 2 helpers especializados:
 * - PatternMatchingService: detecção de padrões de risco
 * - TextRedactionService: proteção de PII
 *
 * @author Agendaflow
 */
import { Injectable, Logger } from '@nestjs/common';
import { PatternMatchingService } from './helpers/pattern-matching.service';
import { TextRedactionService } from './helpers/text-redaction.service';
import { LlmSecurityMetricsService } from './observability/llm-security-metrics.service';
import { isLikelyPromptInjection } from './security/prompt-injection.util';

/**
 * Resultado de validação de segurança
 */
export interface SecurityValidationResult {
    /** Se passou em todas as validações */
    isSecure: boolean;
    /** Padrões perigosos detectados */
    detectedPatterns: string[];
    /** Tipos de PII encontrados */
    piiTypes: string[];
    /** Se é provável injeção de prompt */
    hasPromptInjection: boolean;
    /** Mensagem redatada (sem PII) */
    redactedContent: string;
}

@Injectable()
export class PresenciaSecurityService {
    private readonly logger = new Logger(PresenciaSecurityService.name);

    constructor(
        private readonly patternMatcher: PatternMatchingService,
        private readonly textRedactor: TextRedactionService,
        private readonly llmMetrics: LlmSecurityMetricsService,
    ) {}

    /**
     * Valida segurança completa de uma mensagem do cliente
     *
     * Executa 4 validações:
     * 1. Detecção de ameaça legal
     * 2. Detecção de linguagem abusiva
     * 3. Detecção de injeção de prompt
     * 4. Detecção de PII
     *
     * @param message - Mensagem do cliente
     * @param tenantId - ID do tenant (para métricas)
     * @returns Resultado completo de validação
     */
    validateUserMessage(message: string, tenantId: string): SecurityValidationResult {
        const detectedPatterns = this.patternMatcher.detectAllPatterns(message);
        const piiTypes = this.textRedactor.detectPIITypes(message);
        const hasPromptInjection = isLikelyPromptInjection(message);
        const redactedContent = this.textRedactor.redactAll(message);

        // Registrar métricas de segurança
        if (detectedPatterns.length > 0) {
            this.logger.warn(
                `[SECURITY_PATTERNS_DETECTED]: Tenant ${tenantId}, patterns: ${detectedPatterns.join(', ')}`,
            );
        }

        if (piiTypes.length > 0) {
            this.logger.debug(
                `[SECURITY_PII_DETECTED]: Tenant ${tenantId}, PII types: ${piiTypes.join(', ')}`,
            );
        }

        if (hasPromptInjection) {
            this.logger.warn(
                `[SECURITY_PROMPT_INJECTION]: Suspected injection in tenant ${tenantId}`,
            );
            this.llmMetrics.recordSuspectedInjection(tenantId);
        }

        return {
            isSecure: detectedPatterns.length === 0 && !hasPromptInjection,
            detectedPatterns,
            piiTypes,
            hasPromptInjection,
            redactedContent,
        };
    }

    /**
     * Redata completamente um texto removendo PII
     *
     * @param text - Texto a redatar
     * @returns Texto com PII removido
     */
    redactPII(text: string): string {
        return this.textRedactor.redactAll(text);
    }
}
