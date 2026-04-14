import type { Conversation, MessageChannel } from './conversation.types';

export interface IConversationRepository {
    findOrCreate(tenantId: string, clientIdentifier: string): Promise<Conversation>;

    findOrCreateByChannel(
        tenantId: string,
        clientIdentifier: string,
        channel: MessageChannel,
    ): Promise<Conversation>;

    findById(id: string): Promise<Conversation | null>;

    findManyByTenantId(tenantId: string): Promise<Conversation[]>;

    updateAutoReply(id: string, autoReplyEnabled: boolean): Promise<void>;

    updatePresenciaEnabled(id: string, presenciaEnabled: boolean): Promise<void>;
}
