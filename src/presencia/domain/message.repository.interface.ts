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

    /**
     * Busca a mensagem de uma conversa cujo wamid (metadata.externalId)
     * bate com o valor informado — usada pra resolver citações (quoted
     * replies), sem limite de paginação/janela de histórico.
     */
    findByConversationIdAndExternalId(
        conversationId: string,
        externalId: string,
    ): Promise<Message | null>;

    /**
     * Busca uma mensagem pelo id interno — usada pra resolver a citação
     * manual feita pelo profissional (replyToMessageId) e extrair o wamid
     * (metadata.externalId) da mensagem citada.
     */
    findById(id: string): Promise<Message | null>;
}
