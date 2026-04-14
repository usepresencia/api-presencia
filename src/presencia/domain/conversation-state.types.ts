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

    deleteOlderThan(cutoffDate: Date, tenantId?: string): Promise<number>;
}
