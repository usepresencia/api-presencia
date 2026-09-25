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

describe('ClaudeProvider.chat tool_choice', () => {
    function makeProvider() {
        const create = vi.fn().mockResolvedValue({
            content: [{ type: 'text', text: 'ok' }],
            stop_reason: 'end_turn',
            usage: { input_tokens: 1, output_tokens: 1 },
        });
        const provider = new ClaudeProvider({ get: () => undefined } as unknown as ConfigService);
        (provider as unknown as { getClient: () => unknown }).getClient = () => ({
            messages: { create },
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

    it('envia tool_choice any quando pedido', async () => {
        const { provider, create } = makeProvider();
        await provider.chat({
            messages: [{ role: 'user', content: 'oi' }],
            tools,
            toolChoice: 'any',
        });
        expect(create.mock.calls[0][0].tool_choice).toEqual({ type: 'any' });
    });

    it('envia tool_choice de uma tool específica quando pedido pelo nome', async () => {
        const { provider, create } = makeProvider();
        await provider.chat({
            messages: [{ role: 'user', content: 'oi' }],
            tools,
            toolChoice: { name: 'list_services' },
        });
        expect(create.mock.calls[0][0].tool_choice).toEqual({
            type: 'tool',
            name: 'list_services',
        });
    });

    it('não envia tool_choice por padrão nem com auto', async () => {
        const { provider, create } = makeProvider();
        await provider.chat({ messages: [{ role: 'user', content: 'oi' }], tools });
        await provider.chat({
            messages: [{ role: 'user', content: 'oi' }],
            tools,
            toolChoice: 'auto',
        });
        expect(create.mock.calls[0][0].tool_choice).toBeUndefined();
        expect(create.mock.calls[1][0].tool_choice).toBeUndefined();
    });

    it('não envia tool_choice sem tools', async () => {
        const { provider, create } = makeProvider();
        await provider.chat({ messages: [{ role: 'user', content: 'oi' }], toolChoice: 'any' });
        expect(create.mock.calls[0][0].tool_choice).toBeUndefined();
    });
});
