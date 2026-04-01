import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import type {
    IConversationalAiProvider,
    ChatMessage,
    ChatOptions,
    ChatResponse,
} from '../../domain/conversational-ai.provider';
import type { ToolCall, ToolDefinition } from '../../domain/tools.types';

@Injectable()
export class OpenAIProvider implements IConversationalAiProvider {
    private client: OpenAI | null = null;
    private readonly logger = new Logger(OpenAIProvider.name);

    constructor(private readonly config: ConfigService) {}

    private getClient(): OpenAI {
        if (!this.client) {
            const apiKey = this.config.get<string>('OPENAI_API_KEY');
            if (!apiKey) {
                this.logger.error('[OpenAIProvider] OPENAI_API_KEY não configurada');
                throw new InternalServerErrorException('Serviço de IA indisponível');
            }
            this.client = new OpenAI({ apiKey });
        }
        return this.client;
    }

    /**
     *  @param options - messages, optional tools, systemPrompt, temperature, maxTokens
     *  @returns content and optional toolCalls.
     */
    async chat(options: ChatOptions): Promise<ChatResponse> {
        const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = options.messages.map(
            (m: ChatMessage) => {
                if (m.role === 'system') {
                    return { role: 'system' as const, content: m.content };
                }
                if (m.role === 'user') {
                    return { role: 'user' as const, content: m.content };
                }
                if (m.role === 'assistant') {
                    return { role: 'assistant' as const, content: m.content };
                }
                if (!m.toolCallId) {
                    throw new Error('Tool messages must include toolCallId for OpenAI');
                }
                return {
                    role: 'tool' as const,
                    content: m.content,
                    tool_call_id: m.toolCallId,
                };
            },
        );

        if (options.systemPrompt && messages[0]?.role !== 'system') {
            messages.unshift({ role: 'system', content: options.systemPrompt });
        }

        const body: OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming = {
            model: this.config.get<string>('OPENAI_MODEL') ?? 'gpt-4o-mini',
            messages,
            temperature: options.temperature ?? 0.7,
            ...(options.maxTokens ? { max_tokens: options.maxTokens } : {}),
        };

        if (options.tools?.length) {
            body.tools = this.toOpenAITools(options.tools);
        }

        const completion = await this.getClient().chat.completions.create(body);
        const choice = completion.choices[0];
        if (!choice?.message) {
            return { content: '' };
        }

        const msg = choice.message;
        let content = '';
        if (typeof msg.content === 'string') {
            content = msg.content;
        } else if (msg.content && Array.isArray(msg.content)) {
            content = (msg.content as { type?: string; text?: string }[])
                .map(c => (c.type === 'text' ? (c.text ?? '') : ''))
                .join('');
        }

        const rawToolCalls = msg.tool_calls ?? [];
        const toolCalls: ToolCall[] | undefined =
            rawToolCalls.length > 0
                ? rawToolCalls.map(
                      (tc: {
                          id: string;
                          type: string;
                          function?: { name: string; arguments?: string };
                      }) => ({
                          id: tc.id,
                          name: tc.function?.name ?? '',
                          arguments: (() => {
                              try {
                                  return JSON.parse(tc.function?.arguments ?? '{}') as Record<
                                      string,
                                      unknown
                                  >;
                              } catch {
                                  return {};
                              }
                          })(),
                      }),
                  )
                : undefined;

        return { content, toolCalls };
    }

    private toOpenAITools(tools: ToolDefinition[]): OpenAI.Chat.Completions.ChatCompletionTool[] {
        return tools.map(t => ({
            type: 'function' as const,
            function: {
                name: t.name,
                description: t.description,
                parameters: (t.parameters as {
                    type?: string;
                    properties?: unknown;
                    required?: string[];
                }) ?? {
                    type: 'object',
                    properties: {},
                },
            },
        }));
    }
}
