import { Injectable, InternalServerErrorException, Inject } from '@nestjs/common';
import { MetaWhatsAppTransport } from './meta-whatsapp.transport';
import { WhatsAppTransportFactory } from '../../../application/whatsapp-transport.factory';
import type {
    IMessagingChannelProvider,
    NormalizedIncomingMessage,
    SendMessageParams,
} from '../../../domain/messaging-channel.provider';
import type { IWhatsAppConnectionRepository } from '../../../domain/whatsapp-connection.repository.interface';
import type { WhatsAppConnectionEntity } from '../../../domain/whatsapp-connection.types';
import { MessageChannel } from '../../../domain/conversation.types';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';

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
        private readonly prisma: PrismaService,
    ) {}

    /** Quem sabe o formato do payload é o controller de origem (Meta hoje é o único). */
    async parseIncoming(payload: unknown): Promise<NormalizedIncomingMessage | null> {
        return this.metaTransport.parseIncoming(payload);
    }

    async sendMessage(params: SendMessageParams): Promise<{ messageId: string | null }> {
        const connection = await this.resolveConnection(params.tenantId, params.clientIdentifier);
        if (!connection) {
            throw new InternalServerErrorException('Conexão WhatsApp não disponível');
        }
        const transport = this.transportFactory.getTransport(connection);
        return transport.sendMessage(connection, params);
    }

    /**
     * Resposta sempre pela conexão que recebeu a mensagem, não pela "padrão"
     * do tenant — relevante quando o tenant tem mais de uma conexão (ex.: um
     * número Meta + um número Evolution simultâneos). Cai no comportamento
     * antigo (conexão padrão) quando ainda não existe conversa (mensagem
     * proativa/escalonamento/envio manual do painel).
     */
    private async resolveConnection(
        tenantId: string,
        clientIdentifier: string,
    ): Promise<WhatsAppConnectionEntity | null> {
        const conversation = await this.prisma.conversation.findUnique({
            where: { tenantId_clientIdentifier: { tenantId, clientIdentifier } },
        });
        if (conversation?.connectionId) {
            const connection = await this.connectionRepo.findById(conversation.connectionId);
            if (connection) return connection;
        }
        return this.connectionRepo.findDefaultByTenantId(tenantId);
    }

    /** Marca a mensagem inbound como lida — mesmo roteamento por conversa do sendMessage. */
    async markAsRead(tenantId: string, clientIdentifier: string, messageId: string): Promise<void> {
        const connection = await this.resolveConnection(tenantId, clientIdentifier);
        if (!connection) return;
        const transport = this.transportFactory.getTransport(connection);
        await transport.markAsRead(connection, { clientIdentifier, messageId });
    }

    /** @param messageId - externalId da mensagem inbound. Mesmo roteamento por conversa do sendMessage. */
    async sendTypingIndicator(
        tenantId: string,
        clientIdentifier: string,
        messageId: string,
        delayMs: number,
    ): Promise<void> {
        const connection = await this.resolveConnection(tenantId, clientIdentifier);
        if (!connection) return;
        const transport = this.transportFactory.getTransport(connection);
        await transport.sendTypingIndicator(connection, { clientIdentifier, messageId, delayMs });
    }

    /**
     * Marca o número como online/offline pro cliente — mesmo roteamento por
     * conversa do sendMessage. No-op silencioso no canal Meta (sem API de
     * presença) e quando não há conexão resolvível.
     */
    async setOnlinePresence(
        tenantId: string,
        clientIdentifier: string,
        presence: 'available' | 'unavailable',
    ): Promise<void> {
        const connection = await this.resolveConnection(tenantId, clientIdentifier);
        if (!connection) return;
        const transport = this.transportFactory.getTransport(connection);
        await transport.setOnlinePresence(connection, { clientIdentifier, presence });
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
