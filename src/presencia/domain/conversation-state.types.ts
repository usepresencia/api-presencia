export type ConversationFlow = 'BOOKING' | 'RESCHEDULE' | 'CANCEL';

export interface ConversationState {
    id: string;
    conversationId: string;
    tenantId: string;
    lastIntent: string | null;
    pendingFlow: ConversationFlow | null;
    pendingData: Record<string, unknown> | null;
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
}
