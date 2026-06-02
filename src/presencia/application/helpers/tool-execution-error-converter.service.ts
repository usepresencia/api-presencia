/**
 * ToolExecutionErrorConverterService
 *
 * Converte erros técnicos de execução de ferramentas em:
 * - Mensagens amigáveis para usuário
 * - Categorias de erro para logging
 * - Indicadores de transience (pode fazer retry?)
 *
 * Centraliza a lógica de tratamento de erros de tools.
 *
 * @author Agendaflow
 */
import { Injectable, Logger } from '@nestjs/common';

export type ErrorCategory = 'NETWORK' | 'VALIDATION' | 'TIMEOUT' | 'NOT_FOUND' | 'UNKNOWN';

@Injectable()
export class ToolExecutionErrorConverterService {
    private readonly logger = new Logger(ToolExecutionErrorConverterService.name);

    /**
     * Mensagens amigáveis por ferramenta
     */
    private readonly userFriendlyMessages: Record<string, string> = {
        list_services:
            'Não consegui buscar a lista de serviços. Tente novamente em alguns instantes.',
        get_available_slots: 'Problema ao buscar horários disponíveis. Que tal tentar outra data?',
        get_professional_profile:
            'Não consegui acessar o perfil desse profissional. Tente novamente.',
        create_appointment:
            'Erro ao agendar. Verifique os dados (data, hora, profissional) e tente novamente.',
        confirm_appointment: 'Problema ao confirmar. Tente novamente.',
        list_appointments: 'Não consegui encontrar seus agendamentos. Tente novamente.',
        reschedule_appointment: 'Erro ao remarcar. Verifique a data e tente novamente.',
        cancel_appointment: 'Erro ao cancelar. Tente novamente.',
        get_appointment_details: 'Não consegui buscar detalhes desse agendamento.',
        get_contact_appointment_history: 'Não consegui acessar seu histórico de agendamentos.',
        check_reschedule_allowed: 'Problema ao verificar disponibilidade para remarcação.',
        check_cancellation_allowed: 'Problema ao verificar disponibilidade para cancelamento.',
        get_service_details: 'Não consegui buscar detalhes desse serviço.',
        submit_review: 'Erro ao enviar sua avaliação. Tente novamente.',
    };

    /**
     * Padrões para detectar se erro é transiente (vale fazer retry)
     */
    private readonly transientPatterns = [
        /timeout/i,
        /timed out/i,
        /econnrefused/i,
        /econnreset/i,
        /econnaborted/i,
        /temporarily unavailable/i,
        /too many requests/i,
        /rate limit/i,
        /service unavailable/i,
        /temporarily/i,
    ];

    /**
     * Padrões para detectar diferentes categorias de erro
     */
    private readonly categoryPatterns: Record<ErrorCategory, RegExp> = {
        NETWORK: /network|connection|econnrefused|econnreset|econnaborted|refused|reset/i,
        VALIDATION: /validation|invalid|required|malformed|bad request|syntax/i,
        TIMEOUT: /timeout|timed out|deadline/i,
        NOT_FOUND: /not found|404|does not exist|not exist/i,
        UNKNOWN: /./, // Matches everything
    };

    /**
     * Converte erro técnico em mensagem amigável para usuário
     *
     * @param error Erro técnico lançado
     * @param toolName Nome da ferramenta que falhou
     * @returns Mensagem amigável em português
     *
     * @example
     * try {
     *   await toolsExecutor.execute(toolCall, context);
     * } catch (error) {
     *   const message = service.toUserMessage(error, 'create_appointment');
     *   // "Erro ao agendar. Verifique os dados..."
     *   return message;
     * }
     */
    toUserMessage(error: unknown, toolName: string): string {
        // 1. Tentar mensagem específica da ferramenta
        if (this.userFriendlyMessages[toolName]) {
            return this.userFriendlyMessages[toolName];
        }

        // 2. Categorizar erro para mensagem genérica
        const category = this.categorizeError(error);

        const genericMessages: Record<ErrorCategory, string> = {
            NETWORK: 'Problema de conexão. Verifique sua internet e tente novamente.',
            VALIDATION: 'Dados inválidos. Verifique e tente novamente.',
            TIMEOUT: 'Demoramos muito para processar. Tente novamente em alguns instantes.',
            NOT_FOUND: 'Não consegui encontrar a informação solicitada.',
            UNKNOWN: 'Desculpe, tive um problema técnico. Vou chamar meu supervisor para ajudar.',
        };

        return genericMessages[category] || genericMessages.UNKNOWN;
    }

    /**
     * Determina se erro é transiente (vale fazer retry)
     *
     * Erros transientes são problemas temporários que podem se resolver:
     * - Timeout de rede
     * - Conexão recusada
     * - Rate limit temporário
     *
     * @param error Erro a verificar
     * @returns true se é transiente (faz sentido retry), false caso contrário
     *
     * @example
     * const result = await toolsExecutor.executeWithRetry(toolCall, context);
     * // Dentro do executor:
     * if (!this.errorConverter.isTransient(error)) {
     *   // Não faz sentido fazer retry, falhar agora
     *   return { status: 'error', error: message };
     * }
     * // Caso contrário, fazer retry
     */
    isTransient(error: unknown): boolean {
        const message = this.getErrorMessage(error).toLowerCase();
        return this.transientPatterns.some(pattern => pattern.test(message));
    }

    /**
     * Categoriza tipo de erro para logging e tratamento
     *
     * @param error Erro a categorizar
     * @returns Categoria do erro
     *
     * @example
     * const category = service.categorizeError(error);
     * logger.error(`Tool error (${category}): ${error.message}`);
     * // "Tool error (NETWORK): Connection refused"
     */
    categorizeError(error: unknown): ErrorCategory {
        const message = this.getErrorMessage(error).toLowerCase();

        // Verificar em ordem de especificidade (específico → genérico)
        if (this.categoryPatterns.TIMEOUT.test(message)) {
            return 'TIMEOUT';
        }
        if (this.categoryPatterns.NOT_FOUND.test(message)) {
            return 'NOT_FOUND';
        }
        if (this.categoryPatterns.NETWORK.test(message)) {
            return 'NETWORK';
        }
        if (this.categoryPatterns.VALIDATION.test(message)) {
            return 'VALIDATION';
        }

        return 'UNKNOWN';
    }

    /**
     * Obtém a mensagem de erro de diferentes tipos
     *
     * @param error Pode ser Error, string, ou objeto com message/code
     * @returns String com mensagem de erro
     *
     * @example
     * const msg1 = service.getErrorMessage(new Error('Connection failed'));
     * const msg2 = service.getErrorMessage('Custom error string');
     * const msg3 = service.getErrorMessage({ code: 'E_TIMEOUT', message: 'Request timeout' });
     */
    getErrorMessage(error: unknown): string {
        if (!error) {
            return 'Unknown error';
        }

        if (typeof error === 'string') {
            return error;
        }

        if (error instanceof Error) {
            return error.message;
        }

        if (typeof error === 'object') {
            const obj = error as Record<string, unknown>;
            if (typeof obj['message'] === 'string') return obj['message'];
            if (typeof obj['code'] === 'string') return obj['code'];
            return JSON.stringify(error);
        }

        return String(error as any);
    }

    /**
     * Formata informações de erro para logging estruturado
     *
     * @param error Erro a formatar
     * @param toolName Nome da ferramenta
     * @param attempts Número de tentativas realizadas
     * @returns Objeto estruturado para logging
     *
     * @example
     * const formatted = service.formatForLogging(error, 'create_appointment', 4);
     * logger.error('Tool execution failed', formatted);
     * // {
     * //   toolName: 'create_appointment',
     * //   category: 'NETWORK',
     * //   attempts: 4,
     * //   isTransient: true,
     * //   message: 'Connection refused',
     * //   userMessage: 'Erro ao agendar...'
     * // }
     */
    formatForLogging(error: unknown, toolName: string, attempts: number) {
        return {
            toolName,
            category: this.categorizeError(error),
            attempts,
            isTransient: this.isTransient(error),
            message: this.getErrorMessage(error),
            userMessage: this.toUserMessage(error, toolName),
        };
    }

    /**
     * Verifica se erro indica que ferramenta não foi encontrada
     *
     * @param error Erro a verificar
     * @returns true se é erro "not found", false caso contrário
     *
     * @example
     * if (service.isNotFoundError(error)) {
     *   // Não faz sentido fazer retry, ferramenta não existe
     *   return { status: 'error' };
     * }
     */
    isNotFoundError(error: unknown): boolean {
        const message = this.getErrorMessage(error).toLowerCase();
        return this.categoryPatterns.NOT_FOUND.test(message);
    }

    /**
     * Verifica se erro é de validação (parâmetros inválidos)
     *
     * @param error Erro a verificar
     * @returns true se é erro de validação, false caso contrário
     *
     * @example
     * if (service.isValidationError(error)) {
     *   // Corrigir parâmetros antes de fazer retry
     *   return { status: 'error' };
     * }
     */
    isValidationError(error: unknown): boolean {
        const message = this.getErrorMessage(error).toLowerCase();
        return this.categoryPatterns.VALIDATION.test(message);
    }

    /**
     * Verifica se é erro de timeout
     *
     * @param error Erro a verificar
     * @returns true se é timeout, false caso contrário
     *
     * @example
     * if (service.isTimeoutError(error)) {
     *   logger.warn('Tool timed out, will retry');
     * }
     */
    isTimeoutError(error: unknown): boolean {
        const message = this.getErrorMessage(error).toLowerCase();
        return this.categoryPatterns.TIMEOUT.test(message);
    }
}
