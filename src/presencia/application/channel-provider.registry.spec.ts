import { ChannelProviderRegistry } from './channel-provider.registry';

describe('ChannelProviderRegistry', () => {
    const registry = new ChannelProviderRegistry();

    const mockProvider = {
        channel: 'whatsapp' as any,
        sendMessage: async () => ({}),
    };

    describe('register', () => {
        it('registra um provider para seu canal', () => {
            registry.register(mockProvider);
            expect(registry.get('whatsapp' as any)).toBe(mockProvider);
        });
    });

    describe('get', () => {
        it('retorna provider registrado', () => {
            registry.register(mockProvider);
            const result = registry.get('whatsapp' as any);
            expect(result).toBeDefined();
            expect(result?.channel).toBe('whatsapp');
        });

        it('retorna undefined para canal não registrado', () => {
            const result = registry.get('telegram' as any);
            expect(result).toBeUndefined();
        });
    });
});
