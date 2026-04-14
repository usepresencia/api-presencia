import { PatternMatcherHelper } from './pattern-matcher.helper';

describe('PatternMatcherHelper', () => {
    const patterns = [/ai/gi, /bot/gi, /chatbot/gi];
    const legalPatterns = [/threat/gi, /lawsuit/gi, /legal action/gi];

    describe('hasMatch', () => {
        it('retorna true quando há match em um padrão', () => {
            expect(PatternMatcherHelper.hasMatch("I'm an AI", patterns)).toBe(true);
        });

        it('retorna true quando há match em múltiplos padrões', () => {
            expect(PatternMatcherHelper.hasMatch("I'm a chatbot AI", patterns)).toBe(true);
        });

        it('retorna false quando não há match', () => {
            expect(PatternMatcherHelper.hasMatch('Hello world', patterns)).toBe(false);
        });

        it('retorna false para texto vazio', () => {
            expect(PatternMatcherHelper.hasMatch('', patterns)).toBe(false);
        });

        it('retorna false para null implícito', () => {
            expect(PatternMatcherHelper.hasMatch('', patterns)).toBe(false);
        });

        it('é case-insensitive com flag gi', () => {
            expect(PatternMatcherHelper.hasMatch('I am an ai', patterns)).toBe(true);
            expect(PatternMatcherHelper.hasMatch('I am a BOT', patterns)).toBe(true);
        });
    });

    describe('getMatches', () => {
        it('retorna array com padrões que fizeram match', () => {
            const matches = PatternMatcherHelper.getMatches("I'm a chatbot", patterns);
            expect(matches).toHaveLength(2);
            expect(matches[0].source).toMatch(/bot/i);
        });

        it('retorna array com matches encontrados', () => {
            const matches = PatternMatcherHelper.getMatches("I'm an AI bot", patterns);
            expect(Array.isArray(matches)).toBe(true);
        });

        it('retorna array vazio quando nenhum match', () => {
            const matches = PatternMatcherHelper.getMatches('Hello world', patterns);
            expect(matches).toHaveLength(0);
        });

        it('retorna array vazio para texto vazio', () => {
            const matches = PatternMatcherHelper.getMatches('', patterns);
            expect(matches).toHaveLength(0);
        });
    });

    describe('getMatchSources', () => {
        it('retorna source de padrões encontrados', () => {
            const sources = PatternMatcherHelper.getMatchSources("I'm a bot", patterns);
            expect(sources).toContain('bot');
        });

        it('retorna múltiplos sources em ordem', () => {
            const sources = PatternMatcherHelper.getMatchSources("I'm a chatbot AI", patterns);
            expect(sources).toHaveLength(3);
            expect(sources).toContain('ai');
            expect(sources).toContain('bot');
            expect(sources).toContain('chatbot');
        });

        it('retorna array vazio quando nenhum match', () => {
            const sources = PatternMatcherHelper.getMatchSources('Hello world', patterns);
            expect(sources).toHaveLength(0);
        });

        it('retorna array vazio para texto vazio', () => {
            const sources = PatternMatcherHelper.getMatchSources('', patterns);
            expect(sources).toHaveLength(0);
        });
    });

    describe('countMatches', () => {
        it('conta quantos padrões fizeram match', () => {
            expect(PatternMatcherHelper.countMatches("I'm a bot", patterns)).toBe(1);
        });

        it('conta corretamente com múltiplos matches', () => {
            expect(PatternMatcherHelper.countMatches("I'm a chatbot AI", patterns)).toBe(3);
        });

        it('retorna 0 quando nenhum match', () => {
            expect(PatternMatcherHelper.countMatches('Hello world', patterns)).toBe(0);
        });

        it('retorna 0 para texto vazio', () => {
            expect(PatternMatcherHelper.countMatches('', patterns)).toBe(0);
        });

        it('conta apenas padrões com match (não repetições)', () => {
            const singlePattern = [/ai/gi];
            expect(PatternMatcherHelper.countMatches('AI is AI', singlePattern)).toBe(1);
        });
    });

    describe('findFirstMatch', () => {
        it('retorna primeiro padrão que fez match', () => {
            const match = PatternMatcherHelper.findFirstMatch("I'm an AI", patterns);
            expect(match).toBeDefined();
            expect(match?.source).toMatch(/ai/i);
        });

        it('retorna undefined quando nenhum match', () => {
            const match = PatternMatcherHelper.findFirstMatch('Hello world', patterns);
            expect(match).toBeUndefined();
        });

        it('retorna undefined para texto vazio', () => {
            const match = PatternMatcherHelper.findFirstMatch('', patterns);
            expect(match).toBeUndefined();
        });

        it('retorna exato padrão que fez match', () => {
            const match = PatternMatcherHelper.findFirstMatch('threat detected', legalPatterns);
            expect(match?.source).toMatch(/threat/i);
        });
    });

    describe('validatePatterns', () => {
        it('retorna true para array válido de RegExp', () => {
            expect(PatternMatcherHelper.validatePatterns(patterns)).toBe(true);
        });

        it('retorna true para array vazio', () => {
            expect(PatternMatcherHelper.validatePatterns([])).toBe(true);
        });

        it('retorna false para array com não-RegExp', () => {
            expect(PatternMatcherHelper.validatePatterns([/ai/gi, 'string'])).toBe(false);
        });

        it('retorna false para null', () => {
            expect(PatternMatcherHelper.validatePatterns(null)).toBe(false);
        });

        it('retorna false para undefined', () => {
            expect(PatternMatcherHelper.validatePatterns(undefined)).toBe(false);
        });

        it('retorna false para non-array', () => {
            expect(PatternMatcherHelper.validatePatterns('not an array')).toBe(false);
        });
    });

    describe('getStats', () => {
        it('retorna estatísticas corretas', () => {
            const stats = PatternMatcherHelper.getStats("I'm a chatbot", patterns);
            expect(stats.found).toBe(2);
            expect(stats.total).toBe(3);
            expect(stats.percentage).toBeCloseTo(66.67, 1);
            expect(stats.patterns).toContain('bot');
        });

        it('retorna percentual 0 quando nenhum match', () => {
            const stats = PatternMatcherHelper.getStats('Hello world', patterns);
            expect(stats.found).toBe(0);
            expect(stats.total).toBe(3);
            expect(stats.percentage).toBe(0);
            expect(stats.patterns).toHaveLength(0);
        });

        it('retorna percentual 100 quando todos os padrões fazem match', () => {
            const stats = PatternMatcherHelper.getStats("I'm a chatbot AI", patterns);
            expect(stats.found).toBe(3);
            expect(stats.percentage).toBe(100);
        });

        it('retorna percentual 0 para texto vazio', () => {
            const stats = PatternMatcherHelper.getStats('', patterns);
            expect(stats.found).toBe(0);
            expect(stats.percentage).toBe(0);
        });

        it('calcula percentual corretamente com arrays pequenos', () => {
            const singlePattern = [/threat/gi];
            const stats = PatternMatcherHelper.getStats('Ameaça legal', singlePattern);
            expect(stats.found).toBe(0);
            expect(stats.percentage).toBe(0);
        });
    });
});
