import { describe, it, expect, beforeEach } from 'vitest';
import { WhatsAppTransportFactory } from './whatsapp-transport.factory';
import { MetaWhatsAppTransport } from '../infrastructure/channels/whatsapp/meta-whatsapp.transport';
import type { WhatsAppConnectionEntity } from '../domain/whatsapp-connection.types';

describe('WhatsAppTransportFactory', () => {
    let factory: WhatsAppTransportFactory;
    let metaTransport: MetaWhatsAppTransport;

    beforeEach(() => {
        metaTransport = {} as MetaWhatsAppTransport;
        factory = new WhatsAppTransportFactory(metaTransport);
    });

    it('devolve o MetaWhatsAppTransport pra conexão meta_cloud', () => {
        const connection = { provider: 'meta_cloud' } as WhatsAppConnectionEntity;
        expect(factory.getTransport(connection)).toBe(metaTransport);
    });
});
