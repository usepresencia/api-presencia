/**
 * PromptEventType
 *
 * Enum centralizado com eventos de log específicos da construção de prompts.
 * Parte do Tier 1 do FUTURE_LOG_STANDARDIZATION_PLAN (Sprint 2).
 *
 * @enum {string}
 */
export enum PromptEventType {
    /**
     * Evento: System prompt foi construído com sucesso
     * Nível: DEBUG
     */
    PROMPT_GENERATED = '[PROMPT_GENERATED]',

    /**
     * Evento: Uma seção do prompt foi construída
     * Nível: DEBUG
     */
    PROMPT_SECTION_BUILT = '[PROMPT_SECTION_BUILT]',

    /**
     * Evento: Seção de identidade foi injetada
     * Nível: DEBUG
     */
    PROMPT_IDENTITY_INJECTED = '[PROMPT_IDENTITY_INJECTED]',

    /**
     * Evento: Seção de contexto de negócio foi injetada
     * Nível: DEBUG
     */
    PROMPT_BUSINESS_CONTEXT_INJECTED = '[PROMPT_BUSINESS_CONTEXT_INJECTED]',

    /**
     * Evento: Restrições operacionais foram injetadas
     * Nível: DEBUG
     */
    PROMPT_OPERATIONAL_CONSTRAINTS_INJECTED = '[PROMPT_OPERATIONAL_CONSTRAINTS_INJECTED]',

    /**
     * Evento: Políticas de conteúdo foram injetadas
     * Nível: DEBUG
     */
    PROMPT_CONTENT_POLICIES_INJECTED = '[PROMPT_CONTENT_POLICIES_INJECTED]',

    /**
     * Evento: Guidelines de escalação foram injetados
     * Nível: DEBUG
     */
    PROMPT_ESCALATION_GUIDELINES_INJECTED = '[PROMPT_ESCALATION_GUIDELINES_INJECTED]',

    /**
     * Evento: Instruções de ferramentas foram injetadas
     * Nível: DEBUG
     */
    PROMPT_TOOL_USAGE_INJECTED = '[PROMPT_TOOL_USAGE_INJECTED]',

    /**
     * Evento: Validação do prompt falhou
     * Nível: WARN
     */
    PROMPT_VALIDATION_FAILED = '[PROMPT_VALIDATION_FAILED]',

    /**
     * Evento: Erro ao gerar prompt
     * Nível: ERROR
     */
    PROMPT_GENERATION_ERROR = '[PROMPT_GENERATION_ERROR]',

    /**
     * Evento: Policy não estava disponível para injeção
     * Nível: WARN
     */
    PROMPT_POLICY_NOT_AVAILABLE = '[PROMPT_POLICY_NOT_AVAILABLE]',
}

/**
 * Mapa de severidade para eventos de prompt
 */
export const PROMPT_EVENT_SEVERITY = {
    [PromptEventType.PROMPT_GENERATED]: 'DEBUG',
    [PromptEventType.PROMPT_SECTION_BUILT]: 'DEBUG',
    [PromptEventType.PROMPT_IDENTITY_INJECTED]: 'DEBUG',
    [PromptEventType.PROMPT_BUSINESS_CONTEXT_INJECTED]: 'DEBUG',
    [PromptEventType.PROMPT_OPERATIONAL_CONSTRAINTS_INJECTED]: 'DEBUG',
    [PromptEventType.PROMPT_CONTENT_POLICIES_INJECTED]: 'DEBUG',
    [PromptEventType.PROMPT_ESCALATION_GUIDELINES_INJECTED]: 'DEBUG',
    [PromptEventType.PROMPT_TOOL_USAGE_INJECTED]: 'DEBUG',
    [PromptEventType.PROMPT_VALIDATION_FAILED]: 'WARN',
    [PromptEventType.PROMPT_GENERATION_ERROR]: 'ERROR',
    [PromptEventType.PROMPT_POLICY_NOT_AVAILABLE]: 'WARN',
} as const;
