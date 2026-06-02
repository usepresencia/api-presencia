/**
 * EscalationEventType
 *
 * Enum centralizado com todos os eventos de log específicos da escalação.
 * Garante consistência de naming entre componentes de escalação.
 *
 * **Objetivo:** Fornecer um ponto único de verdade para nomes de eventos
 * de log de escalação, facilitando busca, parsing automático e alertas.
 *
 * **Convenção:**
 * ```
 * ${EscalationEventType.EVENT_NAME}: mensagem descritiva
 * ```
 *
 * **Exemplo de Uso:**
 * ```typescript
 * this.logger.warn(`${EscalationEventType.ESCALATION_LEGAL_THREAT}: Cliente ameaçou processo`);
 * this.logger.log(`${EscalationEventType.ESCALATION_LOG_PERSISTED}: Log #123 criado`);
 * ```
 *
 * @enum {string}
 */
export enum EscalationEventType {
    /**
     * Evento: Trigger de escalação foi detectado
     *
     * Quando: Alguma condição de escalação foi atendida
     * Nível: WARN
     * Contexto: Qual trigger foi detectado
     */
    ESCALATION_TRIGGER_DETECTED = '[ESCALATION_TRIGGER_DETECTED]',

    /**
     * Evento: Ameaça legal detectada
     *
     * Quando: Cliente mencionou termos legais (sue, lawyer, process, etc)
     * Nível: WARN
     * Contexto: Trecho de mensagem com trigger
     * Prioridade: CRITICAL
     */
    ESCALATION_LEGAL_THREAT = '[ESCALATION_LEGAL_THREAT]',

    /**
     * Evento: Linguagem abusiva detectada
     *
     * Quando: Padrões de abuso excederam o threshold de política
     * Nível: WARN
     * Contexto: Contagem de padrões detectados
     * Prioridade: CRITICAL
     */
    ESCALATION_ABUSIVE_LANGUAGE = '[ESCALATION_ABUSIVE_LANGUAGE]',

    /**
     * Evento: Off-topic repetido detectado
     *
     * Quando: unknownStreak atendeu ou excedeu threshold de política
     * Nível: WARN
     * Contexto: Número de mensagens off-topic consecutivas
     * Prioridade: HIGH
     */
    ESCALATION_REPEATED_OFF_TOPIC = '[ESCALATION_REPEATED_OFF_TOPIC]',

    /**
     * Evento: Erro de ferramenta após retries
     *
     * Quando: toolErrorCount atendeu ou excedeu threshold de política
     * Nível: WARN
     * Contexto: Número de tentativas falhadas
     * Prioridade: HIGH
     */
    ESCALATION_TOOL_ERROR = '[ESCALATION_TOOL_ERROR]',

    /**
     * Evento: Cliente muito frustrado
     *
     * Quando: Combinação de padrões de frustração excedeu threshold
     * Nível: WARN
     * Contexto: Tipo de frustração detectada
     * Prioridade: HIGH
     */
    ESCALATION_FRUSTRATED_HIGH = '[ESCALATION_FRUSTRATED_HIGH]',

    /**
     * Evento: Dados não encontrados
     *
     * Quando: Tools falharam + tentativa de usar dados inexistentes
     * Nível: WARN
     * Contexto: Tipo de dado não disponível
     * Prioridade: NORMAL
     */
    ESCALATION_DATA_NOT_FOUND = '[ESCALATION_DATA_NOT_FOUND]',

    /**
     * Evento: Log de escalação foi persistido no banco
     *
     * Quando: EscalationLog foi salvo com sucesso em Prisma
     * Nível: LOG
     * Contexto: ID do log criado
     */
    ESCALATION_LOG_PERSISTED = '[ESCALATION_LOG_PERSISTED]',

    /**
     * Evento: Evento de domínio foi emitido
     *
     * Quando: ESCALATION_TRIGGERED foi emitido via EventEmitter
     * Nível: LOG
     * Contexto: ID da conversa escalada
     */
    ESCALATION_EVENT_EMITTED = '[ESCALATION_EVENT_EMITTED]',

    /**
     * Evento: Notificação ao supervisor foi enviada
     *
     * Quando: WhatsApp message foi enviada para escalationAdminPhone
     * Nível: LOG
     * Contexto: Telefone do supervisor, status de entrega
     */
    ESCALATION_NOTIFICATION_SENT = '[ESCALATION_NOTIFICATION_SENT]',

    /**
     * Evento: Notificação foi bloqueada
     *
     * Quando: Não foi possível enviar (sem adminPhone ou cooldown ativo)
     * Nível: WARN
     * Contexto: Razão do bloqueio (no_phone | cooldown_active)
     */
    ESCALATION_NOTIFICATION_SKIPPED = '[ESCALATION_NOTIFICATION_SKIPPED]',

    /**
     * Evento: Bloqueio de cooldown de escalação
     *
     * Quando: Tentativa de escalar a mesma conversa dentro de 30min
     * Nível: DEBUG
     * Contexto: Tempo até próxima escalação permitida
     */
    ESCALATION_COOLDOWN_BLOCKED = '[ESCALATION_COOLDOWN_BLOCKED]',

    /**
     * Evento: Policy de escalação foi carregada
     *
     * Quando: EscalationPolicy foi buscada com sucesso
     * Nível: DEBUG
     * Contexto: Thresholds carregados
     */
    ESCALATION_POLICY_LOADED = '[ESCALATION_POLICY_LOADED]',

    /**
     * Evento: Erro ao detectar escalação
     *
     * Quando: EscalationDetectorService lançou erro
     * Nível: ERROR
     * Contexto: Mensagem de erro
     */
    ESCALATION_DETECTION_ERROR = '[ESCALATION_DETECTION_ERROR]',
}

/**
 * Mapa de severidade para cada evento de escalação
 *
 * Útil para filtering automático ou alertas baseados em severidade.
 *
 * @example
 * ```typescript
 * const severity = ESCALATION_EVENT_SEVERITY[EscalationEventType.ESCALATION_LEGAL_THREAT];
 * if (severity === 'ERROR' || severity === 'WARN') {
 *   sendAlert(event);
 * }
 * ```
 */
export const ESCALATION_EVENT_SEVERITY = {
    [EscalationEventType.ESCALATION_TRIGGER_DETECTED]: 'WARN',
    [EscalationEventType.ESCALATION_LEGAL_THREAT]: 'WARN',
    [EscalationEventType.ESCALATION_ABUSIVE_LANGUAGE]: 'WARN',
    [EscalationEventType.ESCALATION_REPEATED_OFF_TOPIC]: 'WARN',
    [EscalationEventType.ESCALATION_TOOL_ERROR]: 'WARN',
    [EscalationEventType.ESCALATION_FRUSTRATED_HIGH]: 'WARN',
    [EscalationEventType.ESCALATION_DATA_NOT_FOUND]: 'WARN',
    [EscalationEventType.ESCALATION_LOG_PERSISTED]: 'LOG',
    [EscalationEventType.ESCALATION_EVENT_EMITTED]: 'LOG',
    [EscalationEventType.ESCALATION_NOTIFICATION_SENT]: 'LOG',
    [EscalationEventType.ESCALATION_NOTIFICATION_SKIPPED]: 'WARN',
    [EscalationEventType.ESCALATION_COOLDOWN_BLOCKED]: 'DEBUG',
    [EscalationEventType.ESCALATION_POLICY_LOADED]: 'DEBUG',
    [EscalationEventType.ESCALATION_DETECTION_ERROR]: 'ERROR',
} as const;
