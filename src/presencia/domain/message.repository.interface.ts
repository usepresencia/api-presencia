import type { Message, MessageInput } from './conversation.types';

export interface IMessageRepository {
    create(conversationId: string, input: MessageInput): Promise<Message>;

    findManyByConversationId(
        conversationId: string,
        options?: { limit?: number; before?: string },
    ): Promise<Message[]>;

    getLastMessagePreview(conversationId: string): Promise<string | null>;

    getLastMessageSummary(
        conversationId: string,
    ): Promise<{ preview: string | null; sentAt: Date | null }>;
}
