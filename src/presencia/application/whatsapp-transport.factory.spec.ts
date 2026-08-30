import { describe, it, expect, beforeEach } from 'vitest';
import { WhatsAppTransportFactory } from './whatsapp-transport.factory';
import { MetaWhatsAppTransport } from '../infrastructure/channels/whatsapp/meta-whatsapp.transport';
import { EvolutionWhatsAppTransport } from '../infrastructure/channels/whatsapp/evolution-whatsapp.transport';
import type { WhatsAppConnectionEntity } from '../domain/whatsapp-connection.types';

describe('WhatsAppTransportFactory', () => {
    let factory: WhatsAppTransportFactory;
    let metaTransport: MetaWhatsAppTransport;
    let evolutionTransport: EvolutionWhatsAppTransport;

    beforeEach(() => {
        metaTransport = {} as MetaWhatsAppTransport;
        evolutionTransport = {} as EvolutionWhatsAppTransport;
        factory = new WhatsAppTransportFactory(metaTransport, evolutionTransport);
    });

    it('devolve o MetaWhatsAppTransport pra conexão meta_cloud', () => {
        const connection = { provider: 'meta_cloud' } as WhatsAppConnectionEntity;
        expect(factory.getTransport(connection)).toBe(metaTransport);
    });

    it('devolve o EvolutionWhatsAppTransport pra conexão evolution', () => {
        const connection = { provider: 'evolution' } as WhatsAppConnectionEntity;
        expect(factory.getTransport(connection)).toBe(evolutionTransport);
    });
});
