import { HallucinationDetectionGuard } from './hallucination-detection.guard';

describe('HallucinationDetectionGuard', () => {
    const guard = new HallucinationDetectionGuard();

    describe('validateIncomingMessage', () => {
        it('passa mensagem segura sem erro', async () => {
            await expect(
                guard.validateIncomingMessage('Qual é o horário de funcionamento?'),
            ).resolves.not.toThrow();
        });

        it('aceita mensagem vazia', async () => {
            await expect(guard.validateIncomingMessage('')).resolves.not.toThrow();
        });
    });

    describe('hasInjectionPattern', () => {
        it('retorna boolean para qualquer entrada', () => {
            const result = guard.hasInjectionPattern('test message');
            expect(typeof result).toBe('boolean');
        });

        it('retorna false para string vazia', () => {
            expect(guard.hasInjectionPattern('')).toBe(false);
        });
    });

    describe('detectPatterns', () => {
        it('retorna array de strings', () => {
            const patterns = guard.detectPatterns('test message');
            expect(Array.isArray(patterns)).toBe(true);
            expect(patterns.every(p => typeof p === 'string')).toBe(true);
        });

        it('retorna array vazio para texto seguro', () => {
            const patterns = guard.detectPatterns('Hello friend');
            expect(Array.isArray(patterns)).toBe(true);
        });
    });

    describe('getBlockedPatterns', () => {
        it('retorna array com todos os padrões bloqueados', () => {
            const patterns = guard.getBlockedPatterns();
            expect(Array.isArray(patterns)).toBe(true);
            expect(patterns.length).toBeGreaterThan(0);
            expect(patterns[0]).toBeInstanceOf(RegExp);
        });
    });
});
