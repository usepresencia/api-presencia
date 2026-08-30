import { Injectable, InternalServerErrorException, Inject } from '@nestjs/common';
import { MetaWhatsAppTransport } from './meta-whatsapp.transport';
import { WhatsAppTransportFactory } from '../../../application/whatsapp-transport.factory';
import type {
    IMessagingChannelProvider,
    NormalizedIncomingMessage,
    SendMessageParams,
} from '../../../domain/messaging-channel.provider';
import type { IWhatsAppConnectionRepository } from '../../../domain/whatsapp-connection.repository.interface';
import { MessageChannel } from '../../../domain/conversation.types';

/**
 * Fachada de IMessagingChannelProvider pro canal 'whatsapp' — resolve a
 * conexão e delega pro transporte certo (Meta ou Evolution) via
 * WhatsAppTransportFactory. Não conhece Graph API nem Evolution API.
 * @module presencia/infrastructure/channels/whatsapp
 * @author Presencia <@presencia.com.br>
 */
@Injectable()
export class WhatsAppChannelProvider implements IMessagingChannelProvider {
    readonly channel: MessageChannel = 'whatsapp';

    constructor(
        private readonly transportFactory: WhatsAppTransportFactory,
        private readonly metaTransport: MetaWhatsAppTransport,
        @Inject('IWhatsAppConnectionRepository')
        private readonly connectionRepo: IWhatsAppConnectionRepository,
    ) {}

    /** Quem sabe o formato do payload é o controller de origem (Meta hoje é o único). */
    async parseIncoming(payload: unknown): Promise<NormalizedIncomingMessage | null> {
        return this.metaTransport.parseIncoming(payload);
    }

    async sendMessage(params: SendMessageParams): Promise<{ messageId: string | null }> {
        const connection = await this.connectionRepo.findDefaultByTenantId(params.tenantId);
        if (!connection) {
            throw new InternalServerErrorException('Conexão WhatsApp não disponível');
        }
        const transport = this.transportFactory.getTransport(connection);
        return transport.sendMessage(connection, params);
    }

    /** @param messageId - externalId da mensagem inbound (wamid da Meta). */
    async sendTypingIndicator(tenantId: string, messageId: string): Promise<void> {
        const connection = await this.connectionRepo.findDefaultByTenantId(tenantId);
        if (!connection) return;
        const transport = this.transportFactory.getTransport(connection);
        await transport.sendTypingIndicator(connection, { number: '', messageId, delayMs: 0 });
    }

    /** Resolve mídia recebida — hoje só a Meta suporta (usado pelo bridge da ouvidoria). */
    async resolveIncomingMedia(
        tenantId: string,
        mediaId: string,
    ): Promise<{ buffer: Buffer; mimeType: string } | null> {
        const connection = await this.connectionRepo.findDefaultByTenantId(tenantId);
        if (!connection) return null;
        return this.metaTransport.resolveIncomingMedia(connection, mediaId);
    }
}
