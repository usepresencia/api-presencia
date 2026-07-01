export type MessageSender = 'client' | 'presencia' | 'professional';

export type MessageChannel = 'whatsapp' | 'app';

export interface MessageInput {
    sender: MessageSender;
    channel: MessageChannel;
    contentText: string;
    contentImageUrl?: string;
    contentAudioUrl?: string;
    metadata?: Record<string, unknown>;
}

export interface Message extends MessageInput {
    id: string;
    conversationId: string;
    createdAt: Date;
}

export interface ConversationInput {
    tenantId: string;
    clientIdentifier: string;
    channel?: MessageChannel;
    autoReplyEnabled?: boolean;
    presenciaEnabled?: boolean;
}

export interface Conversation extends ConversationInput {
    id: string;
    contactId?: string | null;
    mode: 'external' | 'internal';
    professionalProfileId?: string | null;
    channel: MessageChannel;
    autoReplyEnabled: boolean;
    presenciaEnabled: boolean;
    createdAt: Date;
    updatedAt: Date;
}
