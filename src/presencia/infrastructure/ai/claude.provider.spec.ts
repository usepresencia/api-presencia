import { ConfigService } from '@nestjs/config';
import { ClaudeProvider } from './claude.provider';
import type { SystemSegment } from '../../domain/conversational-ai.provider';

describe('ClaudeProvider.toClaudeSystem', () => {
    const provider = new ClaudeProvider({ get: () => undefined } as unknown as ConfigService);
    const toClaudeSystem = (sp: string | SystemSegment[]) =>
        (
            provider as unknown as {
                toClaudeSystem: (s: string | SystemSegment[]) => unknown;
            }
        ).toClaudeSystem(sp);

    it('repassa uma string sem caching', () => {
        expect(toClaudeSystem('instrução única')).toBe('instrução única');
    });

    it('aplica cache_control apenas nos segmentos cacheable', () => {
        const result = toClaudeSystem([
            { text: 'prefixo estável', cacheable: true },
            { text: 'sufixo volátil' },
        ]) as Array<{ type: string; text: string; cache_control?: unknown }>;

        expect(result[0]).toEqual({
            type: 'text',
            text: 'prefixo estável',
            cache_control: { type: 'ephemeral' },
        });
        expect(result[1]).toEqual({ type: 'text', text: 'sufixo volátil' });
        expect(result[1].cache_control).toBeUndefined();
    });
});
