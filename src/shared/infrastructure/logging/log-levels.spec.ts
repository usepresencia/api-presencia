import { resolveLogLevels } from './log-levels';

describe('resolveLogLevels', () => {
    it('produção: não habilita debug nem verbose', () => {
        const levels = resolveLogLevels('production');

        expect(levels).toEqual(['fatal', 'error', 'warn', 'log']);
        expect(levels).not.toContain('debug');
        expect(levels).not.toContain('verbose');
    });

    it('desenvolvimento: habilita debug e verbose', () => {
        const levels = resolveLogLevels('development');

        expect(levels).toContain('debug');
        expect(levels).toContain('verbose');
    });

    it('sem NODE_ENV (undefined): não trata como produção (mantém debug)', () => {
        expect(resolveLogLevels(undefined)).toContain('debug');
    });

    it('sempre inclui os níveis críticos (fatal/error/warn/log)', () => {
        for (const env of ['production', 'development', undefined]) {
            const levels = resolveLogLevels(env);
            expect(levels).toEqual(expect.arrayContaining(['fatal', 'error', 'warn', 'log']));
        }
    });
});
