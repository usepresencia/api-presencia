import { Injectable, Logger, Inject } from '@nestjs/common';
import type {
    IConversationStateRepository,
    ConversationPendingData,
} from '../domain/conversation-state.types';

/**
 * ConversationStateManagerService
 *
 * Gerencia o estado avançado de conversa com rastreamento de:
 * - Ferramentas utilizadas
 * - Tentativas falhadas por ferramenta
 * - Razão de escalação (se escalada)
 * - Limpeza automática de estado antigo
 *
 * @example
 * ```typescript
 * // Adicionar tool utilizada
 * await stateManager.addToolUsed(conversationId, tenantId, 'list_appointments');
 *
 * // Incrementar falhas de uma ferramenta
 * await stateManager.incrementToolFailure(conversationId, tenantId, 'create_appointment');
 *
 * // Marcar escalação com razão
 * await stateManager.markEscalated(conversationId, tenantId, 'abusive_language');
 *
 * // Resetar estado ao resolver
 * await stateManager.clearState(conversationId, tenantId);
 * ```
 */
@Injectable()
export class ConversationStateManagerService {
    private readonly logger = new Logger(ConversationStateManagerService.name);

    constructor(
        @Inject('IConversationStateRepository')
        private readonly stateRepo: IConversationStateRepository,
    ) {}

    /**
     * Adiciona uma ferramenta à lista de últimas ferramentas usadas
     *
     * Nota: Armazena as últimas ferramentas no campo pendingData como JSON
     *
     * @param conversationId - ID da conversa
     * @param tenantId - ID do tenant
     * @param toolName - Nome da ferramenta
     */
    async addToolUsed(conversationId: string, tenantId: string, toolName: string): Promise<void> {
        try {
            const state = await this.stateRepo.findByConversationId(conversationId);
            if (!state) {
                return;
            }

            // Extrair tools já usadas de pendingData
            const existingData = (state.pendingData as ConversationPendingData) || {};
            const toolsUsed = existingData.toolsUsed || [];

            // Adicionar nova ferramenta (manter apenas últimas 5)
            const updatedTools = [toolName, ...toolsUsed.slice(0, 4)];

            await this.stateRepo.upsert(conversationId, tenantId, {
                pendingData: {
                    ...existingData,
                    toolsUsed: updatedTools,
                    lastToolAt: new Date().toISOString(),
                },
            });

            this.logger.debug(
                `[STATE_MANAGER] Added tool ${toolName} to conversation ${conversationId}`,
            );
        } catch (error) {
            this.logger.error(
                `[STATE_MANAGER_ERROR] Failed to add tool: ${error instanceof Error ? error.message : String(error)}`,
            );
        }
    }

    /**
     * Incrementa o contador de falhas para uma ferramenta específica
     *
     * Nota: Armazena contadores de falha no campo pendingData como JSON
     *
     * @param conversationId - ID da conversa
     * @param tenantId - ID do tenant
     * @param toolName - Nome da ferramenta
     */
    async incrementToolFailure(
        conversationId: string,
        tenantId: string,
        toolName: string,
    ): Promise<void> {
        try {
            const state = await this.stateRepo.findByConversationId(conversationId);
            if (!state) {
                return;
            }

            // Extrair contadores já existentes
            const existingData = (state.pendingData as ConversationPendingData) || {};
            const failureCounters = existingData.toolFailures || {};

            // Incrementar contador para essa ferramenta
            const currentCount = failureCounters[toolName] || 0;
            failureCounters[toolName] = currentCount + 1;

            await this.stateRepo.upsert(conversationId, tenantId, {
                pendingData: {
                    ...existingData,
                    toolFailures: failureCounters,
                    lastFailureAt: new Date().toISOString(),
                    totalFailures: (existingData.totalFailures || 0) + 1,
                },
            });

            this.logger.debug(
                `[STATE_MANAGER] Tool ${toolName} execution failed (count: ${failureCounters[toolName]})`,
            );
        } catch (error) {
            this.logger.error(
                `[STATE_MANAGER_ERROR] Failed to increment tool failure: ${error instanceof Error ? error.message : String(error)}`,
            );
        }
    }

    /**
     * Marca a conversa como escalada com a razão
     *
     * @param conversationId - ID da conversa
     * @param tenantId - ID do tenant
     * @param reason - Razão da escalação (legal_threat, abusive_language, etc)
     */
    async markEscalated(conversationId: string, tenantId: string, reason: string): Promise<void> {
        try {
            const state = await this.stateRepo.findByConversationId(conversationId);
            if (!state) {
                return;
            }

            const existingData = (state.pendingData as ConversationPendingData) || {};

            await this.stateRepo.upsert(conversationId, tenantId, {
                pendingData: {
                    ...existingData,
                    escalated: true,
                    escalationReason: reason,
                    escalatedAt: new Date().toISOString(),
                },
            });

            this.logger.warn(
                `[STATE_MANAGER] Conversation ${conversationId} marked as escalated: ${reason}`,
            );
        } catch (error) {
            this.logger.error(
                `[STATE_MANAGER_ERROR] Failed to mark escalated: ${error instanceof Error ? error.message : String(error)}`,
            );
        }
    }

    /**
     * Limpa o estado da conversa (após resolver ou escalar)
     *
     * @param conversationId - ID da conversa
     * @param tenantId - ID do tenant
     */
    async clearState(conversationId: string, tenantId: string): Promise<void> {
        try {
            const state = await this.stateRepo.findByConversationId(conversationId);
            if (!state) {
                return;
            }

            await this.stateRepo.upsert(conversationId, tenantId, {
                unknownStreak: 0,
                pendingFlow: null,
            });

            this.logger.debug(`[STATE_MANAGER] State cleared for conversation ${conversationId}`);
        } catch (error) {
            this.logger.error(
                `[STATE_MANAGER_ERROR] Failed to clear state: ${error instanceof Error ? error.message : String(error)}`,
            );
        }
    }

    /**
     * Limpa estados antigos (24h de inatividade)
     *
     * Chamado periodicamente pelo scheduler para manter banco limpo.
     * Remove estados que não foram atualizados por 24 horas.
     *
     * @param tenantId - ID do tenant (opcional, limpa todos se não fornecido)
     * @returns Número de estados removidos
     */
    async cleanupOldStates(tenantId?: string): Promise<number> {
        try {
            const cutoffDate = new Date(Date.now() - 24 * 60 * 60 * 1000);

            this.logger.debug(
                `[STATE_MANAGER] Cleaning up states older than ${cutoffDate.toISOString()}${tenantId ? ` for tenant ${tenantId}` : ''}`,
            );

            const deletedCount = await this.stateRepo.deleteOlderThan(cutoffDate, tenantId);

            this.logger.log(
                `[STATE_MANAGER] Cleanup check completed for ${tenantId || 'all tenants'}. Deleted records: ${deletedCount}`,
            );
            return deletedCount;
        } catch (error) {
            this.logger.error(
                `[STATE_MANAGER_ERROR] Cleanup failed: ${error instanceof Error ? error.message : String(error)}`,
            );
            return 0;
        }
    }

    /**
     * Obtém resumo do estado atual para debug
     *
     * @param conversationId - ID da conversa
     * @returns Resumo do estado
     */
    async getStateSummary(conversationId: string): Promise<any> {
        try {
            const state = await this.stateRepo.findByConversationId(conversationId);
            if (!state) {
                return null;
            }

            return {
                conversationId: state.conversationId,
                lastIntent: state.lastIntent,
                unknownStreak: state.unknownStreak,
                pendingFlow: state.pendingFlow,
            };
        } catch (error) {
            this.logger.error(
                `[STATE_MANAGER_ERROR] Failed to get state summary: ${error instanceof Error ? error.message : String(error)}`,
            );
            return null;
        }
    }
}
