export type ConversationFlow = 'BOOKING' | 'RESCHEDULE' | 'CANCEL';

export interface ConversationPendingData {
    toolsUsed?: string[];
    toolFailures?: Record<string, number>;
    totalFailures?: number;
    lastToolAt?: string;
    lastFailureAt?: string;
    escalated?: boolean;
    escalationReason?: string;
    escalatedAt?: string;
    lastEscalationReminderAt?: string;
    escalationReplied?: boolean;
    /** Ordem de serviço (SessionOrder); validar com isSessionOrder ao ler. */
    order?: unknown;
    [key: string]: unknown;
}

export interface ConversationState {
    id: string;
    conversationId: string;
    tenantId: string;
    lastIntent: string | null;
    pendingFlow: ConversationFlow | null;
    pendingData: ConversationPendingData | null;
    unknownStreak: number;
    createdAt: Date;
    updatedAt: Date;
}

export interface IConversationStateRepository {
    findByConversationId(conversationId: string): Promise<ConversationState | null>;

    upsert(
        conversationId: string,
        tenantId: string,
        data: Partial<
            Pick<ConversationState, 'lastIntent' | 'pendingFlow' | 'pendingData' | 'unknownStreak'>
        >,
    ): Promise<ConversationState>;

    /**
     * Incrementa atomicamente o contador de falhas de uma ferramenta no JSONB.
     * Usa UPDATE atômico do Postgres (sem read-modify-write) — thread-safe sob concorrência.
     * Se não existir estado para o conversationId, é um no-op.
     */
    incrementToolFailure(conversationId: string, toolName: string): Promise<void>;

    /**
     * Incrementa atomicamente o contador de falhas de uma ferramenta por `count`.
     * Variante para flush em lote ao fim do turno (Sprint 2 #2.10):
     * em vez de chamar `incrementToolFailure` N vezes, chama esta uma vez com count=N.
     */
    incrementToolFailureBy(conversationId: string, toolName: string, count: number): Promise<void>;

    /**
     * Grava uma única chave de pendingData com jsonb_set, sem read-modify-write do
     * objeto inteiro. Cria o estado da conversa se ainda não existir.
     */
    setPendingDataKey(
        conversationId: string,
        tenantId: string,
        key: string,
        value: unknown,
    ): Promise<void>;

    /** Remove uma única chave de pendingData. No-op se o estado não existir. */
    removePendingDataKey(conversationId: string, key: string): Promise<void>;

    deleteOlderThan(cutoffDate: Date, tenantId?: string): Promise<number>;
}
