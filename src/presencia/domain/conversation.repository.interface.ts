import type { Conversation } from './conversation.types';

export interface IConversationRepository {
    findOrCreate(tenantId: string, clientIdentifier: string): Promise<Conversation>;

    findById(id: string): Promise<Conversation | null>;

    findManyByTenantId(tenantId: string): Promise<Conversation[]>;

    updateAutoReply(id: string, autoReplyEnabled: boolean): Promise<void>;
}
