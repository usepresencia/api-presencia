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

describe('OpenAIProvider.chat tool_choice', () => {
    function makeProvider() {
        const create = vi.fn().mockResolvedValue({ choices: [{ message: { content: 'ok' } }] });
        const provider = new OpenAIProvider({ get: () => undefined } as unknown as ConfigService);
        (provider as unknown as { getClient: () => unknown }).getClient = () => ({
            chat: { completions: { create } },
        });
        return { provider, create };
    }
    const tools = [
        {
            name: 'list_services',
            description: 'lista',
            parameters: { type: 'object', properties: {} },
        },
    ];

    it('envia tool_choice required quando pedido any', async () => {
        const { provider, create } = makeProvider();
        await provider.chat({
            messages: [{ role: 'user', content: 'oi' }],
            tools,
            toolChoice: 'any',
        });
        expect(create.mock.calls[0][0].tool_choice).toBe('required');
    });

    it('envia tool_choice de uma function específica quando pedido pelo nome', async () => {
        const { provider, create } = makeProvider();
        await provider.chat({
            messages: [{ role: 'user', content: 'oi' }],
            tools,
            toolChoice: { name: 'list_services' },
        });
        expect(create.mock.calls[0][0].tool_choice).toEqual({
            type: 'function',
            function: { name: 'list_services' },
        });
    });

    it('não envia tool_choice por padrão', async () => {
        const { provider, create } = makeProvider();
        await provider.chat({ messages: [{ role: 'user', content: 'oi' }], tools });
        expect(create.mock.calls[0][0].tool_choice).toBeUndefined();
    });
});
