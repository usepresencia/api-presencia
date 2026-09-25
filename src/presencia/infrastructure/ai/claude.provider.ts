import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import type {
    IConversationalAiProvider,
    ChatMessage,
    ChatOptions,
    ChatResponse,
    SystemSegment,
} from '../../domain/conversational-ai.provider';
import type { ToolCall, ToolDefinition } from '../../domain/tools.types';

@Injectable()
export class ClaudeProvider implements IConversationalAiProvider {
    private client: Anthropic | null = null;
    private readonly logger = new Logger(ClaudeProvider.name);

    constructor(private readonly config: ConfigService) {}

    private getClient(): Anthropic {
        if (!this.client) {
            const apiKey = this.config.get<string>('ANTHROPIC_API_KEY');
            if (!apiKey) {
                this.logger.error('[ClaudeProvider] ANTHROPIC_API_KEY não configurada');
                throw new InternalServerErrorException('Serviço de IA indisponível');
            }
            this.client = new Anthropic({ apiKey });
        }
        return this.client;
    }

    /**
     * @param options - messages, optional tools, systemPrompt, temperature, maxTokens
     * @returns content and optional toolCalls
     */
    async chat(options: ChatOptions): Promise<ChatResponse> {
        // Extrair system prompt das mensagens ou usar o fornecido
        let systemPrompt: string | SystemSegment[] = options.systemPrompt ?? '';
        const messagesWithoutSystem = options.messages.filter(m => m.role !== 'system');

        if (
            !systemPrompt &&
            options.messages.length > 0 &&
            options.messages[0]?.role === 'system'
        ) {
            systemPrompt = options.messages[0].content;
        }

        // Converter mensagens do formato genérico para Anthropic
        const claudeMessages = this.convertMessagesToClaude(messagesWithoutSystem);

        const body: Anthropic.Messages.MessageCreateParamsNonStreaming = {
            model: this.config.get<string>('ANTHROPIC_MODEL') ?? 'claude-haiku-4-5-20251001',
            max_tokens: options.maxTokens ?? 1024,
            messages: claudeMessages,
            temperature: options.temperature ?? 0.7,
        };

        if (systemPrompt) {
            body.system = this.toClaudeSystem(systemPrompt);
        }

        if (options.tools?.length) {
            body.tools = this.toClaudeTools(options.tools);
            if (options.toolChoice === 'any') {
                body.tool_choice = { type: 'any' };
            } else if (typeof options.toolChoice === 'object') {
                body.tool_choice = { type: 'tool', name: options.toolChoice.name };
            }
        }

        let response: Anthropic.Message;
        try {
            response = await this.getClient().messages.create(body);
        } catch (err: unknown) {
            this.logger.error(
                `[ClaudeProvider] Falha na chamada Anthropic: ${err instanceof Error ? err.message : String(err)}`,
            );
            throw new InternalServerErrorException('Serviço de IA temporariamente indisponível');
        }

        // Observabilidade do prompt caching: confirma cache hits em produção.
        // cache_read > 0 nas iterações do loop indica que o prefixo está sendo reaproveitado.
        const usage = response.usage;
        this.logger.debug(
            `[ClaudeProvider] tokens input=${usage.input_tokens} cache_write=${usage.cache_creation_input_tokens ?? 0} cache_read=${usage.cache_read_input_tokens ?? 0} output=${usage.output_tokens}`,
        );

        // Extrair content e tool calls da resposta
        let content = '';
        const toolCalls: ToolCall[] = [];

        for (const block of response.content) {
            if (block.type === 'text') {
                content += block.text;
            } else if (block.type === 'tool_use') {
                toolCalls.push({
                    id: block.id,
                    name: block.name,
                    arguments: (block.input as Record<string, unknown>) ?? {},
                });
            }
        }

        return { content, toolCalls: toolCalls.length > 0 ? toolCalls : undefined };
    }

    /**
     * Converte mensagens do formato genérico (ChatMessage) para o formato Anthropic.
     * Agrupa mensagens 'tool' consecutivas em uma única mensagem 'user' com múltiplos tool_result blocks.
     */
    private convertMessagesToClaude(messages: ChatMessage[]): Anthropic.MessageParam[] {
        const claudeMessages: Anthropic.MessageParam[] = [];
        let i = 0;

        while (i < messages.length) {
            const msg = messages[i];

            if (msg.role === 'system') {
                i++;
                continue;
            }

            if (msg.role === 'user') {
                claudeMessages.push({
                    role: 'user',
                    content: [{ type: 'text', text: msg.content }],
                });
                i++;
            } else if (msg.role === 'assistant') {
                const content: Anthropic.ContentBlockParam[] = [];

                // Adicionar texto se houver
                if (msg.content) {
                    content.push({ type: 'text', text: msg.content });
                }

                // Adicionar tool_use blocks se houver
                if (msg.toolCalls?.length) {
                    for (const tc of msg.toolCalls) {
                        content.push({
                            type: 'tool_use',
                            id: tc.id,
                            name: tc.name,
                            input: tc.arguments,
                        });
                    }
                }

                claudeMessages.push({
                    role: 'assistant',
                    content,
                });
                i++;
            } else if (msg.role === 'tool') {
                // Agrupar mensagens 'tool' consecutivas em uma única mensagem 'user'
                const toolResults: Anthropic.ToolResultBlockParam[] = [];

                while (i < messages.length && messages[i]?.role === 'tool') {
                    const toolMsg = messages[i]!;
                    toolResults.push({
                        type: 'tool_result',
                        tool_use_id: toolMsg.toolCallId!,
                        content: toolMsg.content,
                        is_error: toolMsg.name === undefined || (toolMsg as any).isError,
                    });
                    i++;
                }

                claudeMessages.push({
                    role: 'user',
                    content: toolResults,
                });
            } else {
                i++;
            }
        }

        return claudeMessages;
    }

    /**
     * Traduz o system agnóstico para o formato Anthropic.
     *
     * Segmentos marcados como `cacheable` recebem `cache_control` (caching explícito
     * da Anthropic) — junto com as tools, que renderizam antes do system, formam o
     * prefixo cacheável reaproveitado nas iterações do loop de tools (reads a ~0,1x
     * do custo de input). Uma string única é repassada sem caching. A sintaxe
     * `cache_control` é específica da Anthropic e fica encapsulada aqui.
     *
     * Nota: o caching só ocorre se o prefixo (tools + segmento estável) atingir o
     * mínimo do modelo — Haiku 4.5 exige 4096 tokens. Tenants com `businessContext`
     * muito curto podem ficar abaixo do piso e silenciosamente não cachear (paga-se
     * o write premium sem leitura). O log de `cache_read`/`cache_write` em `chat()`
     * permite detectar isso; um gate por estimativa de tokens fica como follow-up.
     */
    private toClaudeSystem(
        systemPrompt: string | SystemSegment[],
    ): string | Anthropic.TextBlockParam[] {
        if (typeof systemPrompt === 'string') {
            return systemPrompt;
        }
        return systemPrompt.map(seg => ({
            type: 'text' as const,
            text: seg.text,
            ...(seg.cacheable ? { cache_control: { type: 'ephemeral' as const } } : {}),
        }));
    }

    /**
     * Converte ToolDefinition para o formato de tools do Anthropic.
     */
    private toClaudeTools(tools: ToolDefinition[]): Anthropic.Tool[] {
        return tools.map(t => ({
            name: t.name,
            description: t.description,
            input_schema: {
                type: 'object' as const,
                properties:
                    (t.parameters as { properties?: unknown; required?: string[] })?.properties ??
                    {},
                required:
                    (t.parameters as { properties?: unknown; required?: string[] })?.required ?? [],
            },
        }));
    }
}
