import { Injectable } from '@nestjs/common';
import { MetaWhatsAppTransport } from '../infrastructure/channels/whatsapp/meta-whatsapp.transport';
import { EvolutionWhatsAppTransport } from '../infrastructure/channels/whatsapp/evolution-whatsapp.transport';
import type { IWhatsAppTransport } from '../domain/whatsapp-transport.interface';
import type { WhatsAppConnectionEntity } from '../domain/whatsapp-connection.types';

/**
 * Escolhe a implementação de transporte WhatsApp por connection.provider.
 * @module presencia/application
 * @author Presencia <@presencia.com.br>
 */
@Injectable()
export class WhatsAppTransportFactory {
    constructor(
        private readonly metaTransport: MetaWhatsAppTransport,
        private readonly evolutionTransport: EvolutionWhatsAppTransport,
    ) {}

    getTransport(connection: WhatsAppConnectionEntity): IWhatsAppTransport {
        return connection.provider === 'evolution' ? this.evolutionTransport : this.metaTransport;
    }
}
