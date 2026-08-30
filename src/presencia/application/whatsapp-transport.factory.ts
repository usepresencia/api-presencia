import { Injectable } from '@nestjs/common';
import { MetaWhatsAppTransport } from '../infrastructure/channels/whatsapp/meta-whatsapp.transport';
import type { IWhatsAppTransport } from '../domain/whatsapp-transport.interface';
import type { WhatsAppConnectionEntity } from '../domain/whatsapp-connection.types';

/**
 * Escolhe a implementação de transporte WhatsApp por connection.provider.
 * @module presencia/application
 * @author Presencia <@presencia.com.br>
 */
@Injectable()
export class WhatsAppTransportFactory {
    constructor(private readonly metaTransport: MetaWhatsAppTransport) {}

    getTransport(_connection: WhatsAppConnectionEntity): IWhatsAppTransport {
        return this.metaTransport;
    }
}
