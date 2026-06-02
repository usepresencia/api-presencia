/**
 * PresenciaHistoryService
 *
 * Consolida toda a lógica de manipulação de histórico de conversa:
 * - Conversão de mensagens do BD para formato de chat
 * - Limpeza e limitação de histórico
 * - Extração de informações relevantes para contexto
 *
 * Separa a lógica de histórico do fluxo principal de processamento.
 *
 * @author Agendaflow
 */
import { Injectable, Logger } from '@nestjs/common';
import { TextRedactionService } from './helpers/text-redaction.service';
import type { Message } from '../domain/conversation.types';
import type { ChatMessage } from '../domain/conversational-ai.provider';
import type { PresenciaLevel } from './entitlement/get-presencia-level.service';
import { MessageSender } from '@prisma/client';

/**
 * Opções para conversão de histórico
 */
export interface HistoryConversionOptions {
    /** Número máximo de mensagens a incluir */
    limit?: number;
    /** Se deve incluir mensagens do Presencia */
    includePresencia?: boolean;
    /** Se deve redatar informações sensíveis */
    redactSensitive?: boolean;
}

@Injectable()
export class PresenciaHistoryService {
    private readonly logger = new Logger(PresenciaHistoryService.name);

    constructor(private readonly textRedactor: TextRedactionService) {}

    /**
     * Converte histórico de mensagens em formato de chat para IA
     *
     * Transforma:
     * - Message[] → ChatMessage[]
     * - Adiciona contexto de presencia level
     * - Formata conteúdo para consumo de IA
     *
     * @param messages - Mensagens do banco
     * @param presenciaLevel - Nível de acesso Presencia do tenant
     * @param options - Opções de conversão
     * @returns Array de ChatMessage formatado para IA
     *
     * @example
     * ```typescript
     * const messages = await historyService.loadHistory(convId);
     * const chatMessages = historyService.toChatMessages(messages, level);
     * // Pronto para passar para aiProvider.chat()
     * ```
     */
    toChatMessages(
        messages: Message[],
        presenciaLevel: PresenciaLevel,
        options: HistoryConversionOptions = {},
    ): ChatMessage[] {
        const {
            limit = messages.length,
            includePresencia = true,
            redactSensitive = false,
        } = options;

        // Filtrar e limitar mensagens
        let filtered = messages;

        // Remover mensagens de Presencia se pedido
        if (!includePresencia) {
            filtered = messages.filter(m => m.sender !== MessageSender.presencia);
        }

        // Aplicar limite
        filtered = filtered.slice(-limit);

        // Converter para ChatMessage
        return filtered.map(msg => ({
            role: this.senderToChatRole(msg.sender),
            content: redactSensitive ? this.sanitizeContent(msg.contentText) : msg.contentText,
        }));
    }

    /**
     * Converte sender de MessageSender para role de ChatMessage
     *
     * @internal
     */
    private senderToChatRole(sender: MessageSender): 'user' | 'assistant' {
        return sender === MessageSender.client ? 'user' : 'assistant';
    }

    private sanitizeContent(content: string): string {
        return this.textRedactor.redactAll(content);
    }
}
