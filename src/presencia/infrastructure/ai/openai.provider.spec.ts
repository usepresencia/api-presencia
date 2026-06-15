import { ConfigService } from '@nestjs/config';
import { OpenAIProvider } from './openai.provider';
import type { SystemSegment } from '../../domain/conversational-ai.provider';

describe('OpenAIProvider.flattenSystem', () => {
    const provider = new OpenAIProvider({ get: () => undefined } as unknown as ConfigService);
    const flattenSystem = (sp: string | SystemSegment[]) =>
        (
            provider as unknown as {
                flattenSystem: (s: string | SystemSegment[]) => string;
            }
        ).flattenSystem(sp);

    it('repassa uma string', () => {
        expect(flattenSystem('instrução única')).toBe('instrução única');
    });

    it('concatena os segmentos preservando a ordem estável→volátil', () => {
        expect(
            flattenSystem([
                { text: 'prefixo estável', cacheable: true },
                { text: 'sufixo volátil' },
            ]),
        ).toBe('prefixo estável\n\nsufixo volátil');
    });
});
