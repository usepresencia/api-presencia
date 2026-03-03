import { Injectable } from '@nestjs/common';
import { Inject } from '@nestjs/common';
import type {
    IMessagingChannelProvider,
    NormalizedIncomingMessage,
    SendMessageParams,
} from '../../../domain/messaging-channel.provider';
import type { IWhatsAppConnectionRepository } from '../../../domain/whatsapp-connection.repository.interface';
import { MessageChannel } from '../../../domain/conversation.types';

interface WhatsAppWebhookValue {
    metadata?: { phone_number_id?: string };
    messages?: Array<{
        id?: string;
        from: string;
        type: string;
        text?: { body: string };
        image?: { caption?: string };
        audio?: { id: string };
    }>;
}

interface WhatsAppWebhookPayload {
    entry?: Array<{
        changes?: Array<{
            value?: WhatsAppWebhookValue;
        }>;
    }>;
}

@Injectable()
export class WhatsAppChannelProvider implements IMessagingChannelProvider {
    readonly channel: MessageChannel = 'whatsapp';

    constructor(
        @Inject('IWhatsAppConnectionRepository')
        private readonly connectionRepo: IWhatsAppConnectionRepository,
    ) {}

    private toPhoneE164(raw: string): string {
        const digits = raw.replace(/\D/g, '');
        return digits ? `+${digits}` : raw;
    }

    /** @param payload - Raw WhatsApp webhook body. @returns Normalized message with tenantId, clientIdentifier, contentText, channel; null if no connected connection for phone_number_id. */
    async parseIncoming(payload: unknown): Promise<NormalizedIncomingMessage | null> {
        const body = payload as WhatsAppWebhookPayload;
        const value = body.entry?.[0]?.changes?.[0]?.value;
        if (!value?.messages?.length) {
            throw new Error('Invalid WhatsApp webhook: no messages');
        }
        const msg = value.messages[0];
        const phoneNumberId = value.metadata?.phone_number_id;
        if (!phoneNumberId) {
            throw new Error('Invalid WhatsApp webhook: no phone_number_id');
        }
        const connection = await this.connectionRepo.findByPhoneNumberId(phoneNumberId);
        if (!connection) {
            return null;
        }
        const contentText =
            msg.text?.body ?? msg.image?.caption ?? (msg.type === 'text' ? '' : `[${msg.type}]`);
        return {
            tenantId: connection.tenantId,
            clientIdentifier: this.toPhoneE164(msg.from),
            contentText: contentText.trim() || '[no text]',
            channel: 'whatsapp',
            metadata: {
                externalId: msg.id ?? null,
                waId: msg.from,
                messageType: msg.type,
            },
        };
    }

    /** @param params - tenantId, clientIdentifier, content; sends via WhatsApp Cloud API using tenant's default connection. */
    async sendMessage(params: SendMessageParams): Promise<void> {
        const connection = await this.connectionRepo.findDefaultByTenantId(params.tenantId);
        if (!connection) {
            throw new Error(`No default WhatsApp connection for tenant: ${params.tenantId}`);
        }
        const url = `https://graph.facebook.com/v18.0/${connection.phoneNumberId}/messages`;
        const body = {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: params.clientIdentifier.replace(/\D/g, ''),
            type: 'text',
            text: { body: params.content },
        };
        const res = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${connection.accessToken}`,
            },
            body: JSON.stringify(body),
        });
        if (!res.ok) {
            const text = await res.text();
            throw new Error(`WhatsApp API error: ${res.status} ${text}`);
        }
    }
}
