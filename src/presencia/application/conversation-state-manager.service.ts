import { Injectable, Logger, Inject } from '@nestjs/common';
import type {
    IConversationStateRepository,
    ConversationPendingData,
    ConversationFlow,
} from '../domain/conversation-state.types';
import type { TurnAccumulator } from './turn-accumulator';
import { isSessionOrder, type SessionOrder } from '../domain/session-order';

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
     * Incrementa atomicamente o contador de falhas para uma ferramenta.
     *
     * Delega ao repositório que usa UPDATE atômico via jsonb_set no Postgres —
     * eliminando o read-modify-write e a race condition sob requests concorrentes
     * para o mesmo conversationId (Sprint 2 #2.6).
     *
     * @param conversationId - ID da conversa
     * @param tenantId - ID do tenant (mantido na assinatura para compatibilidade)
     * @param toolName - Nome da ferramenta que falhou
     */
    async incrementToolFailure(
        conversationId: string,
        _tenantId: string,
        toolName: string,
    ): Promise<void> {
        try {
            await this.stateRepo.incrementToolFailure(conversationId, toolName);
            this.logger.debug(
                `[STATE_MANAGER] Tool ${toolName} failure incremented atomically for conversation ${conversationId}`,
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
     * Batch: prepende todas as ferramentas usadas no turno à lista rotativa (últimas 5).
     * Faz 1 read + 1 write independente de quantas ferramentas foram usadas no turno.
     *
     * @param conversationId - ID da conversa
     * @param tenantId - ID do tenant
     * @param toolNames - ferramentas usadas no turno (em ordem de execução)
     */
    async addToolsUsedBatch(
        conversationId: string,
        tenantId: string,
        toolNames: string[],
    ): Promise<void> {
        if (toolNames.length === 0) return;
        try {
            const state = await this.stateRepo.findByConversationId(conversationId);
            if (!state) return;

            const existingData = (state.pendingData as ConversationPendingData) || {};
            const existing = existingData.toolsUsed || [];
            // Prepend na ordem de execução e mantém janela deslizante de 5
            const updated = [...toolNames, ...existing].slice(0, 5);

            await this.stateRepo.upsert(conversationId, tenantId, {
                pendingData: {
                    ...existingData,
                    toolsUsed: updated,
                    lastToolAt: new Date().toISOString(),
                },
            });
        } catch (error) {
            this.logger.error(
                `[STATE_MANAGER_ERROR] Batch tool-used flush failed: ${error instanceof Error ? error.message : String(error)}`,
            );
        }
    }

    /**
     * Flush único do TurnAccumulator ao fim do turno (Sprint 2 #2.10).
     *
     * Substitui N chamadas inline a addToolUsed + incrementToolFailure por:
     *   - 1 read + 1 write para a lista de ferramentas usadas
     *   - 1 UPDATE atômico por ferramenta única que falhou
     *
     * @param conversationId - ID da conversa
     * @param tenantId - ID do tenant
     * @param accumulator - acumulador preenchido durante o tool loop
     */
    async flushTurnAccumulator(
        conversationId: string,
        tenantId: string,
        accumulator: TurnAccumulator,
    ): Promise<void> {
        if (!accumulator.hasAnyData) return;

        try {
            // 1. Batch write das ferramentas usadas (1 read + 1 write)
            if (accumulator.toolsUsed.length > 0) {
                await this.addToolsUsedBatch(conversationId, tenantId, [...accumulator.toolsUsed]);
            }

            // 2. Um UPDATE atômico por ferramenta única que falhou
            for (const [toolName, count] of accumulator.failureCounts) {
                await this.stateRepo.incrementToolFailureBy(conversationId, toolName, count);
            }

            this.logger.debug(
                `[STATE_MANAGER] Turn flush: ${accumulator.toolsUsed.length} tools used, ` +
                    `${accumulator.failureCounts.size} unique failed tools for conversation ${conversationId}`,
            );
        } catch (error) {
            this.logger.error(
                `[STATE_MANAGER_ERROR] flushTurnAccumulator failed: ${error instanceof Error ? error.message : String(error)}`,
            );
        }
    }

    /** Ordem de serviço da conversa (ver session-order.ts), ou null se não houver. */
    async getOrder(conversationId: string): Promise<SessionOrder | null> {
        const state = await this.stateRepo.findByConversationId(conversationId);
        const raw = (state?.pendingData as ConversationPendingData | null)?.order;
        return isSessionOrder(raw) ? raw : null;
    }

    async saveOrder(conversationId: string, tenantId: string, order: SessionOrder): Promise<void> {
        await this.stateRepo.setPendingDataKey(conversationId, tenantId, 'order', {
            ...order,
            updatedAt: new Date().toISOString(),
        });
    }

    async clearOrder(conversationId: string): Promise<void> {
        await this.stateRepo.removePendingDataKey(conversationId, 'order');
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
     * Limpa o pendingFlow da conversa quando o fluxo termina (agendar, remarcar
     * ou cancelar). Chamado pelo FlowCompletedListener ao reagir a FLOW_COMPLETED.
     *
     * Se `expectedFlow` for informado, só limpa quando o pendingFlow atual da
     * conversa ainda for esse mesmo fluxo: um FLOW_COMPLETED que chega atrasado
     * (ex.: processado depois que o próximo turno já iniciou outro fluxo) não pode
     * apagar um pendingFlow mais novo.
     *
     * @param conversationId - ID da conversa
     * @param tenantId - ID do tenant
     * @param expectedFlow - fluxo que se espera estar pendente antes de limpar
     */
    async clearPendingFlow(
        conversationId: string,
        tenantId: string,
        expectedFlow?: ConversationFlow,
    ): Promise<void> {
        try {
            const state = await this.stateRepo.findByConversationId(conversationId);
            if (!state) {
                return;
            }

            if (expectedFlow !== undefined && state.pendingFlow !== expectedFlow) {
                this.logger.debug(
                    `[STATE_MANAGER] pendingFlow not cleared for conversation ${conversationId}: expected ${expectedFlow}, current is ${state.pendingFlow}`,
                );
                return;
            }

            await this.stateRepo.upsert(conversationId, tenantId, { pendingFlow: null });

            this.logger.debug(
                `[STATE_MANAGER] pendingFlow cleared for conversation ${conversationId}`,
            );
        } catch (error) {
            this.logger.error(
                `[STATE_MANAGER_ERROR] Failed to clear pending flow: ${error instanceof Error ? error.message : String(error)}`,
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
