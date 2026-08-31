import type { WhatsAppConnectionEntity } from './whatsapp-connection.types';
import type { NormalizedIncomingMessage, SendMessageParams } from './messaging-channel.provider';

/**
 * Contrato de transporte por provedor WhatsApp (Meta Cloud API, Evolution API).
 * WhatsAppChannelProvider delega pra uma implementação desta interface,
 * escolhida por WhatsAppTransportFactory a partir de connection.provider.
 */
export interface IWhatsAppTransport {
    parseIncoming(payload: unknown): Promise<NormalizedIncomingMessage | null>;

    sendMessage(
        connection: WhatsAppConnectionEntity,
        params: SendMessageParams,
    ): Promise<{ messageId: string | null }>;

    /**
     * Marca a mensagem inbound como lida (double-check azul). Meta usa só o
     * messageId; Evolution precisa também do clientIdentifier pra montar o
     * remoteJid.
     */
    markAsRead(
        connection: WhatsAppConnectionEntity,
        params: { clientIdentifier: string; messageId: string },
    ): Promise<void>;

    /**
     * Indicador de "digitando...". Cada transporte usa o que faz sentido pro
     * seu provedor: Meta usa messageId (acoplado à mensagem inbound);
     * Evolution usa clientIdentifier + delayMs (presença por JID).
     */
    sendTypingIndicator(
        connection: WhatsAppConnectionEntity,
        params: { clientIdentifier: string; messageId: string; delayMs: number },
    ): Promise<void>;
}
