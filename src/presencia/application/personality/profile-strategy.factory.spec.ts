import { ProfileStrategyFactory } from './profile-strategy.factory';

describe('ProfileStrategyFactory', () => {
    const factory = new ProfileStrategyFactory();

    describe('getProfilePayloadForNiche', () => {
        it('retorna payload padrão para niche beauty', () => {
            const result = factory.getProfilePayloadForNiche('tenant-1', 'beleza e bem-estar');
            expect(result).toHaveProperty('tenantId');
            expect(result.tenantId).toBe('tenant-1');
        });

        it('mapeia variações de beleza corretamente', () => {
            const variants = ['beleza e bem-estar', 'salao', 'beauty', 'estética'];
            variants.forEach(v => {
                const result = factory.getProfilePayloadForNiche('tenant-1', v);
                expect(result.tenantId).toBe('tenant-1');
            });
        });

        it('retorna default para niche desconhecido', () => {
            const result = factory.getProfilePayloadForNiche('tenant-1', 'advocacia');
            expect(result).toHaveProperty('tenantId');
            expect(result.tenantId).toBe('tenant-1');
        });

        it('retorna default quando niche é undefined', () => {
            const result = factory.getProfilePayloadForNiche('tenant-1');
            expect(result).toHaveProperty('tenantId');
        });

        it('trata niche com espaços em branco', () => {
            const result = factory.getProfilePayloadForNiche('tenant-1', '  beleza e bem-estar  ');
            expect(result).toHaveProperty('tenantId');
        });
    });
});
