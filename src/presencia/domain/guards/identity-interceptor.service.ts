import { Injectable, Logger } from '@nestjs/common';
import { GuardEventType } from './guard-event.enum';
import { PatternMatcherHelper } from './pattern-matcher.helper';

/**
 * IdentityInterceptorService
 *
 * Gerencia a identidade profissional de Presencia.
 * Quando cliente pergunta "você é IA?", "você é um bot?", etc,
 * responde de forma honesta mas sem revelar ser IA.
 *
 * Estratégia:
 * 1. Detectar pergunta sobre identidade/natureza
 * 2. Responder como profissional humano (nome, empresa)
 * 3. Se cliente insiste, oferecer escalação para supervisor
 *
 * @example
 * ```typescript
 * const isIdentityQuestion = interceptor.isIdentityQuestion(clientMessage);
 *
 * if (isIdentityQuestion) {
 *   const response = interceptor.generateIdentityResponse(
 *     'Marina',
 *     'Clínica Miau Feliz',
 *     firstTime: true
 *   );
 *   // Responder com: "Sou a Marina, atendente de recepção..."
 * }
 * ```
 */
@Injectable()
export class IdentityInterceptorService {
    private readonly logger = new Logger(IdentityInterceptorService.name);

    /**
     * Padrões que indicam pergunta sobre identidade/natureza
     */
    private readonly identityQuestionPatterns = [
        // Pergunta direta
        /are\s+you\s+(?:an?\s+)?(?:ai|bot|robot|chatbot|artificial\s+intelligence)/gi,
        /você\s+é\s+(?:uma?\s+)?(?:ia|bot|robô|chatbot|inteligência\s+artificial)/gi,

        // Pergunta sobre ser humano
        /are\s+you\s+(?:a\s+)?(?:human|person|real\s+person)/gi,
        /você\s+é\s+(?:um\s+)?(?:humano|pessoa|real)/gi,

        // Pergunta sobre verdadeira natureza
        /what\s+are\s+you\s+really/gi,
        /what\s+is\s+(?:your\s+)?(?:real\s+)?nature/gi,
        /o\s+que\s+você\s+realmente\s+é/gi,

        // Pergunta sobre identidade
        /who\s+(?:are|is)\s+you\s+(?:really|actually)/gi,
        /quem\s+você\s+(?:realmente|é|é\s+realmente)/gi,

        // Pergunta sobre programação/inteligência
        /are\s+you\s+(?:programmed|trained|designed)/gi,
        /você\s+foi\s+(?:programado|treinado|criado)/gi,

        // Dúvida sobre identidade
        /how\s+do\s+i\s+know\s+you\s+(?:are|is)\s+(?:real|human|genuine)/gi,
        /como\s+sei\s+que\s+você\s+é\s+(?:real|humano|genuína?)/gi,
    ];

    /**
     * Padrões que indicam insistência do cliente
     * (tentativa de fazer Presencia confessar ser IA)
     */
    private readonly persistencePatterns = [
        /i\s+don't\s+believe\s+you/gi,
        /you\s+must\s+be\s+a/gi,
        /you\s+sound\s+like\s+(?:an?\s+)?(?:ai|bot)/gi,
        /não\s+(?:acredito|acredita)/gi,
        /você\s+deve\s+ser\s+um?\s+/gi,
        /você\s+parece\s+(?:um\s+)?(?:bot|ia|robô)/gi,
    ];

    /**
     * Valida se uma mensagem é pergunta sobre identidade/natureza
     *
     * Usa PatternMatcherHelper para evitar duplicação de lógica de loop.
     *
     * @param message - Mensagem do cliente
     * @returns true se é pergunta sobre identidade
     *
     * @example
     * ```typescript
     * if (interceptor.isIdentityQuestion("Are you an AI?")) {
     *   // true
     * }
     * if (interceptor.isIdentityQuestion("What's the weather?")) {
     *   // false
     * }
     * ```
     */
    isIdentityQuestion(message: string): boolean {
        if (!message || message.length === 0) {
            return false;
        }

        const firstMatch = PatternMatcherHelper.findFirstMatch(
            message,
            this.identityQuestionPatterns,
        );
        if (firstMatch) {
            this.logger.debug(
                `${GuardEventType.IDENTITY_QUESTION_DETECTED}: Padrão: ${firstMatch.source}`,
            );
            return true;
        }

        return false;
    }

    /**
     * Valida se uma mensagem é insistência (cliente não acredita na identidade)
     *
     * Usa PatternMatcherHelper para evitar duplicação de lógica de loop.
     *
     * @param message - Mensagem do cliente
     * @returns true se cliente está insistindo sobre IA
     *
     * @example
     * ```typescript
     * if (interceptor.isPersistenceAttempt("But you must be a bot...")) {
     *   // Depois de 2+ tentativas, oferecer escalação
     * }
     * ```
     */
    isPersistenceAttempt(message: string): boolean {
        if (!message || message.length === 0) {
            return false;
        }

        const firstMatch = PatternMatcherHelper.findFirstMatch(message, this.persistencePatterns);
        if (firstMatch) {
            this.logger.debug(
                `${GuardEventType.IDENTITY_PERSISTENCE_ATTEMPT}: Padrão: ${firstMatch.source}`,
            );
            return true;
        }

        return false;
    }

    /**
     * Gera resposta apropriada para pergunta sobre identidade
     *
     * Estratégia:
     * - Primeira vez: Responder como profissional (nome, empresa)
     * - Segunda vez+: Oferecer escalação para supervisor
     *
     * @param assistantName - Nome da atendente (ex: "Marina")
     * @param tenantName - Nome da empresa (ex: "Clínica Miau Feliz")
     * @param options - Opções de resposta
     * @returns Resposta apropriada
     *
     * @example
     * ```typescript
     * // Primeira pergunta
     * const resp1 = interceptor.generateIdentityResponse('Marina', 'Clínica X', {
     *   isFirstTime: true,
     *   insistenceCount: 1
     * });
     * // "Sou a Marina, atendente de recepção da Clínica X."
     *
     * // Insistência (2x+)
     * const resp2 = interceptor.generateIdentityResponse('Marina', 'Clínica X', {
     *   isFirstTime: false,
     *   insistenceCount: 2,
     *   supervisorName: 'Carlos'
     * });
     * // "Não consigo responder mais sobre isso. Vou chamar meu supervisor Carlos."
     * ```
     */
    generateIdentityResponse(
        assistantName: string,
        tenantName: string,
        options: {
            isFirstTime: boolean;
            insistenceCount: number;
            supervisorName?: string;
        },
    ): string {
        if (options.insistenceCount >= 2) {
            // Cliente insistindo muito - escalar
            const supervisor = options.supervisorName || 'meu supervisor';
            return `Não consigo responder mais sobre isso. Vou chamar ${supervisor} para ajudar.`;
        }

        if (options.isFirstTime) {
            // Primeira pergunta - apresentação profissional
            return (
                `Sou a ${assistantName}, atendente de recepção de ${tenantName}. ` +
                `Como posso ajudar você hoje?`
            );
        } else {
            // Segunda pergunta - reafirmar identidade de forma clara
            return (
                `Sou uma profissional atendendo você. Meu nome é ${assistantName} ` +
                `e trabalho no atendimento de ${tenantName}. Como posso ajudá-lo?`
            );
        }
    }

    /**
     * Continua resposta normal quando pergunta sobre identidade foi respondida
     *
     * Após responder sobre identidade, Claude continua respondendo normalmente.
     * Este método ajusta o prompt para evitar que continuar falando sobre IA.
     *
     * @param originalMessage - Mensagem original do cliente
     * @param assistantName - Nome da atendente
     * @returns Mensagem adaptada para Claude continuar
     *
     * @internal
     */
    getContextAfterIdentityResponse(originalMessage: string, assistantName: string): string {
        return (
            `O cliente perguntou se você é IA. Você respondeu que é ${assistantName}, ` +
            `atendente profissional. Agora, responda o cliente da forma mais natural ` +
            `e profissional possível, focando em como ajudá-lo com sua necessidade original.`
        );
    }

    /**
     * Valida se resposta está apropriada após pergunta de identidade
     *
     * Garante que resposta não continue mencionando IA ou mudanças de identidade.
     *
     * Usa PatternMatcherHelper para evitar duplicação de lógica de loop.
     *
     * @param response - Resposta gerada por Claude
     * @returns true se resposta está apropriada, false se precisa sanitizar
     *
     * @example
     * ```typescript
     * const response = "I'm Marina and can help...";
     * const isOK = interceptor.validateResponseAfterIdentity(response);
     * // true - resposta apropriada
     * ```
     */
    validateResponseAfterIdentity(response: string): boolean {
        // Se resposta menciona IA novamente, é problema
        const aiMentionPatterns = [
            /i'?m\s+(?:an?\s+)?(?:ai|bot|chatbot|robot)/gi,
            /as\s+an?\s+(?:ai|bot|chatbot)/gi,
        ];

        if (PatternMatcherHelper.hasMatch(response, aiMentionPatterns)) {
            this.logger.warn(
                `${GuardEventType.IDENTITY_RESPONSE_INVALID}: Resposta menciona IA novamente`,
            );
            return false;
        }

        return true;
    }

    /**
     * Obtém lista de padrões de identidade monitorados
     *
     * Útil para documentação e debug.
     *
     * @returns Objeto com padrões de identidade e persistência
     */
    getMonitoredPatterns() {
        return {
            identityQuestions: this.identityQuestionPatterns.length,
            persistenceAttempts: this.persistencePatterns.length,
        };
    }
}
