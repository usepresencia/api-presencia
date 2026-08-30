import type { MessageChannel } from './conversation.types';

export interface NormalizedIncomingMessage {
    tenantId: string;
    connectionId: string;
    clientIdentifier: string;
    contentText: string;
    contentImageUrl?: string;
    contentAudioUrl?: string;
    channel: MessageChannel;
    metadata?: Record<string, unknown>;
}

export interface SendMessageParams {
    tenantId: string;
    clientIdentifier: string;
    content: string;
    attachments?: { type: string; url: string }[];
    templateName?: string;
    templateLanguage?: string;
    templateParams?: string[];
    replyToExternalId?: string;
}

/**
 * Contract for each messaging channel (WhatsApp today; Instagram, LinkedIn, etc. in the future).
 * Core does not know channel-specific APIs.
 */
export interface IMessagingChannelProvider {
    readonly channel: MessageChannel;

    /** @param payload - Raw webhook/API payload; @returns normalized message or null when channel has no tenant (e.g. unknown phone_number_id) */
    parseIncoming(payload: unknown): Promise<NormalizedIncomingMessage | null>;

    /** @param params - tenantId, clientIdentifier, content, optional attachments; @returns o messageId (wamid) retornado pela Meta, quando disponível */
    sendMessage(params: SendMessageParams): Promise<{ messageId: string | null }>;
}
