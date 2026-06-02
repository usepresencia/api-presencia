import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Inject } from '@nestjs/common';
import { createHmac } from 'crypto';
import type {
    IMessagingChannelProvider,
    NormalizedIncomingMessage,
    SendMessageParams,
} from '../../../domain/messaging-channel.provider';
import type { IWhatsAppConnectionRepository } from '../../../domain/whatsapp-connection.repository.interface';
import { MessageChannel } from '../../../domain/conversation.types';

const META_GRAPH_VERSION = 'v25.0';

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
    private readonly logger = new Logger(WhatsAppChannelProvider.name);

    constructor(
        @Inject('IWhatsAppConnectionRepository')
        private readonly connectionRepo: IWhatsAppConnectionRepository,
        private readonly config: ConfigService,
    ) {}

    private toPhoneE164(raw: string): string {
        const digits = raw.replace(/\D/g, '');
        return digits ? `+${digits}` : raw;
    }

    private generateAppsecretProof(accessToken: string, appSecret: string): string {
        return createHmac('sha256', appSecret).update(accessToken).digest('hex');
    }

    /** @param payload - Raw WhatsApp webhook body. @returns Normalized message or null if no actionable message. */
    async parseIncoming(payload: unknown): Promise<NormalizedIncomingMessage | null> {
        const body = payload as WhatsAppWebhookPayload;
        const value = body.entry?.[0]?.changes?.[0]?.value;

        // Status updates e outros eventos não têm messages — ignorar silenciosamente
        if (!value?.messages?.length) {
            return null;
        }

        const msg = value.messages[0];
        const phoneNumberId = value.metadata?.phone_number_id;
        if (!phoneNumberId) {
            this.logger.warn('[WhatsAppChannelProvider] Webhook recebido sem phone_number_id');
            return null;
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

    /** @param params - tenantId, clientIdentifier, content; sends via WhatsApp Cloud API v25.0. */
    async sendMessage(params: SendMessageParams): Promise<void> {
        const connection = await this.connectionRepo.findDefaultByTenantId(params.tenantId);
        if (!connection) {
            this.logger.error(
                `[WhatsAppChannelProvider] Sem conexão WhatsApp padrão para tenant ${params.tenantId}`,
            );
            throw new InternalServerErrorException('Conexão WhatsApp não disponível');
        }

        const appSecret = this.config.get<string>('META_APP_SECRET');
        const proof = appSecret
            ? this.generateAppsecretProof(connection.accessToken, appSecret)
            : null;

        const baseUrl = `https://graph.facebook.com/${META_GRAPH_VERSION}/${connection.phoneNumberId}/messages`;
        const url = proof ? `${baseUrl}?appsecret_proof=${proof}` : baseUrl;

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
            this.logger.error(
                `[WhatsAppChannelProvider] WhatsApp API error: ${res.status} ${text}`,
            );
            throw new InternalServerErrorException('Falha ao enviar mensagem WhatsApp');
        }
    }
}
