/**
 * FlowCompletedListener
 *
 * Limpa o `pendingFlow` da conversa quando um fluxo (agendar, remarcar ou
 * cancelar) termina. Antes deste listener, `FLOW_COMPLETED` era emitido por
 * BasicsToolsProvider e OrderToolsProvider mas ninguém reagia ao evento, e o
 * pendingFlow ficava preso indefinidamente na conversa.
 *
 * @module presencia/application/events
 */
import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { DOMAIN_EVENT_TOPIC, type IDomainEvent } from '../../domain/domain-event.types';
import { ConversationStateManagerService } from '../conversation-state-manager.service';
import type { ConversationFlow } from '../../domain/conversation-state.types';

@Injectable()
export class FlowCompletedListener {
    private readonly logger = new Logger(FlowCompletedListener.name);

    constructor(private readonly stateManager: ConversationStateManagerService) {}

    @OnEvent(DOMAIN_EVENT_TOPIC, { async: true })
    async handle(event: IDomainEvent): Promise<void> {
        if (event.type !== 'FLOW_COMPLETED' || !event.conversationId) return;

        try {
            const expectedFlow = event.payload.flow as ConversationFlow | undefined;
            await this.stateManager.clearPendingFlow(
                event.conversationId,
                event.tenantId,
                expectedFlow,
            );
        } catch (error) {
            // clearPendingFlow já engole e loga os próprios erros; este catch é
            // só uma rede de segurança pra nunca derrubar o fluxo de agendamento.
            this.logger.error(
                `[FLOW_COMPLETED_LISTENER_ERROR]: Failed to clear pending flow for conversation ${event.conversationId}: ${
                    error instanceof Error ? error.message : String(error)
                }`,
            );
        }
    }
}
