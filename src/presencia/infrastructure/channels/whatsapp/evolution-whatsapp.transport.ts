import { Injectable, InternalServerErrorException, Inject } from '@nestjs/common';
import { EvolutionWhatsAppClient } from './evolution-whatsapp.client';
import type { IWhatsAppTransport } from '../../../domain/whatsapp-transport.interface';
import type {
    NormalizedIncomingMessage,
    SendMessageParams,
} from '../../../domain/messaging-channel.provider';
import type { IWhatsAppConnectionRepository } from '../../../domain/whatsapp-connection.repository.interface';
import type { WhatsAppConnectionEntity } from '../../../domain/whatsapp-connection.types';
import { normalizePhoneNumber } from '@/shared/utils/phone-normalizer.util';

interface EvolutionMessageUpsertPayload {
    instance?: string;
    data?: {
        key?: { remoteJid?: string; fromMe?: boolean; id?: string };
        pushName?: string;
        message?: {
            conversation?: string;
            extendedTextMessage?: { text?: string };
            imageMessage?: unknown;
            audioMessage?: unknown;
        };
    };
}

/**
 * Transporte WhatsApp via Evolution API (Baileys). Mensagens de mídia viram
 * placeholder de texto (mesmo padrão da Meta) — decodificar mídia de verdade
 * fica pra um trabalho futuro (fora de escopo deste desenho).
 * @module presencia/infrastructure/channels/whatsapp
 * @author Presencia <@presencia.com.br>
 */
@Injectable()
export class EvolutionWhatsAppTransport implements IWhatsAppTransport {
    constructor(
        private readonly evolutionClient: EvolutionWhatsAppClient,
        @Inject('IWhatsAppConnectionRepository')
        private readonly connectionRepo: IWhatsAppConnectionRepository,
    ) {}

    async parseIncoming(payload: unknown): Promise<NormalizedIncomingMessage | null> {
        const body = payload as EvolutionMessageUpsertPayload;
        const data = body.data;
        if (!body.instance || !data?.key || !data.message) return null;

        if (data.key.fromMe) return null;

        const remoteJid = data.key.remoteJid ?? '';
        if (remoteJid.endsWith('@g.us')) return null;

        const connection = await this.connectionRepo.findByEvolutionInstanceName(body.instance);
        if (!connection) return null;

        // Mesma normalização E.164 que o MetaWhatsAppTransport usa — sem isso,
        // o mesmo contato falando pelos dois canais gera duas conversas
        // diferentes (Contact/Conversation são identificados por esse campo).
        const clientIdentifier = normalizePhoneNumber(remoteJid.replace('@s.whatsapp.net', ''));
        const contentText =
            data.message.conversation ??
            data.message.extendedTextMessage?.text ??
            (data.message.imageMessage
                ? '[image]'
                : data.message.audioMessage
                  ? '[audio]'
                  : '[mensagem]');

        return {
            tenantId: connection.tenantId,
            connectionId: connection.id,
            clientIdentifier,
            contentText,
            channel: 'whatsapp',
            metadata: {
                externalId: data.key.id,
                profileName: data.pushName,
            },
        };
    }

    async sendMessage(
        connection: WhatsAppConnectionEntity,
        params: SendMessageParams,
    ): Promise<{ messageId: string | null }> {
        if (!connection.evolutionInstanceName) {
            throw new InternalServerErrorException('Conexão Evolution sem instância configurada');
        }
        // A Evolution espera só dígitos (sem o "+"), mesma convenção do
        // MetaWhatsAppTransport — clientIdentifier aqui já vem em E.164.
        const number = params.clientIdentifier.replace(/\D/g, '');
        const result = await this.evolutionClient.sendText(
            connection.evolutionInstanceName,
            number,
            params.content,
        );
        if (!result) {
            throw new InternalServerErrorException('Falha ao enviar mensagem via Evolution');
        }
        return result;
    }

    async sendTypingIndicator(
        connection: WhatsAppConnectionEntity,
        params: { clientIdentifier: string; messageId: string; delayMs: number },
    ): Promise<void> {
        if (!connection.evolutionInstanceName) return;
        // clientIdentifier chega em E.164 (+55...) — a Evolution espera só dígitos.
        const number = params.clientIdentifier.replace(/\D/g, '');
        await this.evolutionClient.sendPresence(
            connection.evolutionInstanceName,
            number,
            'composing',
            params.delayMs,
        );
    }

    async markAsRead(
        connection: WhatsAppConnectionEntity,
        params: { clientIdentifier: string; messageId: string },
    ): Promise<void> {
        if (!connection.evolutionInstanceName) return;
        const remoteJid = `${params.clientIdentifier.replace(/\D/g, '')}@s.whatsapp.net`;
        await this.evolutionClient.markAsRead(connection.evolutionInstanceName, [
            { remoteJid, fromMe: false, id: params.messageId },
        ]);
    }

    async setOnlinePresence(
        connection: WhatsAppConnectionEntity,
        params: { clientIdentifier: string; presence: 'available' | 'unavailable' },
    ): Promise<void> {
        if (!connection.evolutionInstanceName) return;
        const number = params.clientIdentifier.replace(/\D/g, '');
        await this.evolutionClient.sendPresence(
            connection.evolutionInstanceName,
            number,
            params.presence,
            0,
        );
    }
}
