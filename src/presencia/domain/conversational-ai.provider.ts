import type { ToolCall, ToolDefinition } from './tools.types';

export interface ChatMessage {
    role: 'system' | 'user' | 'assistant' | 'tool';
    content: string;
    /**
     * Nome da tool (quando role === 'tool').
     * Usado para provedores que suportam mensagens de role "tool".
     */
    name?: string;
    /**
     * ID da chamada de tool correspondente (quando role === 'tool').
     * No OpenAI equivale a `tool_call_id`.
     */
    toolCallId?: string;
    /**
     * Tool calls executadas (quando role === 'assistant').
     * Preenchido para mensagens do assistente que invocaram tools.
     * Necessário para provedores como Anthropic que exigem `tool_use` blocks com argumentos.
     */
    toolCalls?: ToolCall[];
}

/**
 * Segmento do system prompt com intenção de caching agnóstica a provider.
 *
 * `cacheable: true` marca um prefixo ESTÁVEL (mesmo conteúdo entre requests).
 * Provedores com caching explícito (ex.: Anthropic) traduzem para sua marcação
 * (`cache_control`); provedores com caching implícito (ex.: Together/vLLM) apenas
 * concatenam — o prefix caching automático aproveita o prefixo estável. A flag
 * é uma INTENÇÃO, não a sintaxe de nenhum provider.
 */
export interface SystemSegment {
    text: string;
    cacheable?: boolean;
}

export interface ChatOptions {
    messages: ChatMessage[];
    tools?: ToolDefinition[];
    /**
     * System prompt como string única, ou como segmentos para habilitar caching
     * agnóstico (prefixo estável + sufixo volátil). Ver {@link SystemSegment}.
     */
    systemPrompt?: string | SystemSegment[];
    temperature?: number;
    maxTokens?: number;
    /**
     * `any` obriga o modelo a chamar pelo menos uma tool nesta chamada; `{ name }`
     * obriga a chamar aquela tool específica. Ausente ou `auto`: o modelo decide.
     */
    toolChoice?: 'auto' | 'any' | { name: string };
}

export interface ChatResponse {
    content: string;
    toolCalls?: ToolCall[];
}

/**
 * Pluggable conversational AI provider (OpenAI, Anthropic, etc.).
 * PresenciaService depends only on this interface.
 */
export interface IConversationalAiProvider {
    /**
     * @param options - messages, optional tools, systemPrompt, temperature
     * @returns content and optional toolCalls
     */
    chat(options: ChatOptions): Promise<ChatResponse>;
}
