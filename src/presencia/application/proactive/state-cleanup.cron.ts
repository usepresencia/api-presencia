/**
 * StateCleanupCronService
 *
 * Cron diário às 3h AM para remover estados de conversa obsoletos do banco.
 * Evita acúmulo ilimitado de ConversationState em produção.
 *
 * @module presencia/application/proactive
 * @author Agendaflow
 */
import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ConversationStateManagerService } from '../conversation-state-manager.service';
import { LlmSecurityMetricsService } from '../observability/llm-security-metrics.service';

@Injectable()
export class StateCleanupCronService {
    private readonly logger = new Logger(StateCleanupCronService.name);

    constructor(
        private readonly stateManager: ConversationStateManagerService,
        private readonly llmMetrics: LlmSecurityMetricsService,
    ) {}

    /**
     * Executa às 3h AM todo dia.
     * Deleta estados de conversa com updatedAt > 30 dias (padrão do cleanupOldStates).
     */
    @Cron(CronExpression.EVERY_DAY_AT_3AM)
    async runCleanup(): Promise<void> {
        this.logger.log('[STATE_CLEANUP_CRON]: Starting daily conversation state cleanup');
        try {
            const deletedCount = await this.stateManager.cleanupOldStates();

            this.logger.log(
                `[STATE_CLEANUP_CRON]: Cleanup complete — ${deletedCount} stale states removed`,
            );

            // Emitir métrica para observabilidade
            this.llmMetrics.recordCustomCounter('state.cleanup.deleted_count', deletedCount);
        } catch (error) {
            this.logger.error(
                `[STATE_CLEANUP_CRON]: Cleanup failed — ${error instanceof Error ? error.message : String(error)}`,
            );
        }
    }
}
