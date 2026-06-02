/**
 * PolicyEventType
 *
 * Enum centralizado com eventos de log específicos do gerenciamento de políticas.
 * Parte do Tier 1 do FUTURE_LOG_STANDARDIZATION_PLAN (Sprint 2).
 *
 * @enum {string}
 */
export enum PolicyEventType {
    /**
     * Evento: Policy foi carregada com sucesso
     * Nível: DEBUG
     */
    POLICY_LOADED = '[POLICY_LOADED]',

    /**
     * Evento: Policy foi buscada do cache (hit)
     * Nível: DEBUG
     */
    POLICY_CACHE_HIT = '[POLICY_CACHE_HIT]',

    /**
     * Evento: Policy não estava em cache, buscou do banco (miss)
     * Nível: DEBUG
     */
    POLICY_CACHE_MISS = '[POLICY_CACHE_MISS]',

    /**
     * Evento: Policy foi atualizada
     * Nível: LOG
     */
    POLICY_UPDATED = '[POLICY_UPDATED]',

    /**
     * Evento: Cache de policy foi invalidado
     * Nível: DEBUG
     */
    POLICY_CACHE_INVALIDATED = '[POLICY_CACHE_INVALIDATED]',

    /**
     * Evento: Validação de policy falhou
     * Nível: WARN
     */
    POLICY_VALIDATION_FAILED = '[POLICY_VALIDATION_FAILED]',

    /**
     * Evento: Business context foi atualizado
     * Nível: LOG
     */
    POLICY_BUSINESS_CONTEXT_UPDATED = '[POLICY_BUSINESS_CONTEXT_UPDATED]',

    /**
     * Evento: Política operacional foi atualizada
     * Nível: LOG
     */
    POLICY_OPERATIONAL_UPDATED = '[POLICY_OPERATIONAL_UPDATED]',

    /**
     * Evento: Política de conteúdo foi atualizada
     * Nível: LOG
     */
    POLICY_CONTENT_UPDATED = '[POLICY_CONTENT_UPDATED]',

    /**
     * Evento: Política de escalação foi atualizada
     * Nível: LOG
     */
    POLICY_ESCALATION_UPDATED = '[POLICY_ESCALATION_UPDATED]',

    /**
     * Evento: Telefone do admin foi atualizado
     * Nível: LOG
     */
    POLICY_ADMIN_PHONE_UPDATED = '[POLICY_ADMIN_PHONE_UPDATED]',

    /**
     * Evento: Erro ao carregar policy
     * Nível: ERROR
     */
    POLICY_LOAD_ERROR = '[POLICY_LOAD_ERROR]',
}

/**
 * Mapa de severidade para eventos de policy
 */
export const POLICY_EVENT_SEVERITY = {
    [PolicyEventType.POLICY_LOADED]: 'DEBUG',
    [PolicyEventType.POLICY_CACHE_HIT]: 'DEBUG',
    [PolicyEventType.POLICY_CACHE_MISS]: 'DEBUG',
    [PolicyEventType.POLICY_UPDATED]: 'LOG',
    [PolicyEventType.POLICY_CACHE_INVALIDATED]: 'DEBUG',
    [PolicyEventType.POLICY_VALIDATION_FAILED]: 'WARN',
    [PolicyEventType.POLICY_BUSINESS_CONTEXT_UPDATED]: 'LOG',
    [PolicyEventType.POLICY_OPERATIONAL_UPDATED]: 'LOG',
    [PolicyEventType.POLICY_CONTENT_UPDATED]: 'LOG',
    [PolicyEventType.POLICY_ESCALATION_UPDATED]: 'LOG',
    [PolicyEventType.POLICY_ADMIN_PHONE_UPDATED]: 'LOG',
    [PolicyEventType.POLICY_LOAD_ERROR]: 'ERROR',
} as const;
