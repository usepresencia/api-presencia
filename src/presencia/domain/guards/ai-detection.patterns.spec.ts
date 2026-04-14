import { AIDetectionPatterns } from './ai-detection.patterns';

describe('AIDetectionPatterns', () => {
    describe('hasFullReveal', () => {
        it('retorna true ou false para qualquer entrada', () => {
            const result = AIDetectionPatterns.hasFullReveal('Hello world');
            expect(typeof result).toBe('boolean');
        });
    });

    describe('hasMention', () => {
        it('retorna true ou false para qualquer entrada', () => {
            const result = AIDetectionPatterns.hasMention('Hello world');
            expect(typeof result).toBe('boolean');
        });
    });

    describe('detectAll', () => {
        it('retorna array com padrões encontrados', () => {
            const result = AIDetectionPatterns.detectAll('Hello');
            expect(Array.isArray(result)).toBe(true);
        });

        it('retorna array de RegExp', () => {
            const result = AIDetectionPatterns.detectAll('test');
            expect(result.every(r => r instanceof RegExp)).toBe(true);
        });
    });
});
