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

export interface ChatOptions {
    messages: ChatMessage[];
    tools?: ToolDefinition[];
    systemPrompt?: string;
    temperature?: number;
    maxTokens?: number;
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
