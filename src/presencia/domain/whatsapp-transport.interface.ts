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

    sendTypingIndicator(
        connection: WhatsAppConnectionEntity,
        params: { number: string; delayMs: number },
    ): Promise<void>;
}
