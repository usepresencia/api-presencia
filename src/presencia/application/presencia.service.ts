/**
 * Orquestração do Presencia: mensagens, intenções, ferramentas e políticas de comportamento.
 * @module presencia/application
 * @author Agendaflow <@agendaflow.com.br>
 */
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { IConversationalAiProvider } from '../domain/conversational-ai.provider';
import type { ChatMessage } from '../domain/conversational-ai.provider';
import type { IConversationRepository } from '../domain/conversation.repository.interface';
import type { IMessageRepository } from '../domain/message.repository.interface';
import type { IConversationStateRepository } from '../domain/conversation-state.types';
import type { MessageChannel } from '../domain/conversation.types';
import { GetPresenciaLevelService } from './entitlement/get-presencia-level.service';
import { PersonalityResolverService } from './personality/personality-resolver.service';
import { IntentDetectorService } from './intent/intent-detector.service';
import { type ToolsContext } from './tools/tools-registry.service';
import { PRESENCIA_TOOL_DEFINITIONS } from './tools/tools.definitions';
import { DomainEventEmitterService } from './events/domain-event-emitter.service';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { deriveBehaviorPolicy } from '../domain/behavior.types';
import type { Intent } from '../domain/intent-strategy';
import type { BehaviorPolicy } from '../domain/behavior.types';
import { LlmSecurityMetricsService } from './observability/llm-security-metrics.service';
import { GuardPolicyService } from './guards/guard-policy.service';
import { ContentGuardService } from './guards/content-guard.service';
// import { GuardEventType } from '@/presencia/domain/guards/guard-event.enum'; // Unused
import { ContentPostGuardService } from './guards/content-post-guard.service';
import { getGuardRefusalMessage } from '../config/guard-messages';
import type { PresenciaGuardPolicy } from '../domain/guard-policy.types';
import { PresenciaWebSocketGateway } from '../presentation/websocket.gateway';
import { PresenciaPoliciesService } from './presencia-policies.service';
import { ConversationStateManagerService } from './conversation-state-manager.service';
import { PresenciaSecurityService } from './presencia-security.service';
import { PresenciaHistoryService } from './presencia-history.service';
import { PresenciaToolsExecutorService } from './presencia-tools-executor.service';
import { PresenciaPromptBuilderService } from './presencia-prompt.builder.service';
import { TenantContextService } from './tenant-context.service';
import { TextRedactionService } from './helpers/text-redaction.service';
import { serializeError } from '@/shared/infrastructure/logging/safe-error.serializer';
import { EscalationOrchestratorService } from './escalation/escalation-orchestrator.service';
import { RedisService } from '@/shared/infrastructure/cache/redis.service';

const MAX_TOOL_ITERATIONS = 5;
const UNKNOWN_STREAK_THRESHOLD = 3;

@Injectable()
export class PresenciaService {
    private readonly logger = new Logger(PresenciaService.name);

    constructor(
        private readonly getPresenciaLevel: GetPresenciaLevelService,
        private readonly personalityResolver: PersonalityResolverService,
        private readonly intentDetector: IntentDetectorService,
        @Inject('IConversationalAiProvider')
        private readonly aiProvider: IConversationalAiProvider,
        @Inject('IConversationRepository')
        private readonly conversationRepo: IConversationRepository,
        @Inject('IMessageRepository')
        private readonly messageRepo: IMessageRepository,
        @Inject('IConversationStateRepository')
        private readonly conversationStateRepo: IConversationStateRepository,
        private readonly domainEventEmitter: DomainEventEmitterService,
        private readonly prisma: PrismaService,
        private readonly llmMetrics: LlmSecurityMetricsService,
        private readonly guardPolicyService: GuardPolicyService,
        private readonly contentGuard: ContentGuardService,
        private readonly contentPostGuard: ContentPostGuardService,
        private readonly policiesService: PresenciaPoliciesService,
        private readonly stateManager: ConversationStateManagerService,
        private readonly securityService: PresenciaSecurityService,
        private readonly historyService: PresenciaHistoryService,
        private readonly toolsExecutor: PresenciaToolsExecutorService,
        private readonly promptBuilder: PresenciaPromptBuilderService,
        private readonly tenantContextService: TenantContextService,
        private readonly textRedaction: TextRedactionService,
        private readonly wsGateway: PresenciaWebSocketGateway,
        private readonly escalationOrchestrator: EscalationOrchestratorService,
        private readonly redis: RedisService,
    ) {}

    async processMessage(params: {
        tenantId: string;
        conversationId: string;
        clientIdentifier: string;
        channel: MessageChannel;
        contentText: string;
        contentImageUrl?: string;
        contentAudioUrl?: string;
    }): Promise<string> {
        const { tenantId, conversationId, channel, contentText } = params;

        // BUG 4.1.1: Rate Limiting Anti-Abuso (10 reqs/minuto)
        const rateLimitKey = `rate_limit:ai:${conversationId}`;
        const reqCount = await this.redis.incr(rateLimitKey);
        if (reqCount === 1) {
            await this.redis.expire(rateLimitKey, 60); // 60 segundos
        }

        if (reqCount > 10) {
            this.logger.warn(
                `[RATE_LIMIT_EXCEEDED]: AI process blocked for ${conversationId} (req=${reqCount}/60s)`,
            );
            return ''; // Drop silencioso (ataque bloqueado mas mensagens continuam sendo salvas no banco)
        }

        // BUG 2.5: Redigir a mensagem do usuário UMA única vez no topo.
        // O original só é necessário para persistência no banco (já ocorrida no controller).
        // A versão redacted é usada em: security, guards, intentDetector, chatMessages, escalationContext.
        const redactedContent = this.textRedaction.redactAll(contentText);
        try {
            this.logger.debug(
                `[MESSAGE_RECEIVED]: Processing message for conversation ${conversationId} (tenant: ${tenantId}, channel: ${channel})`,
            );

            const guardPolicy: PresenciaGuardPolicy = this.guardPolicyService.getPolicyFor(
                tenantId,
                channel,
            );

            // Validar segurança da mensagem (prompt injection, PII, padrões perigosos)
            this.securityService.validateUserMessage(redactedContent, tenantId);

            const preGuardDecision = this.contentGuard.evaluateUserRequest(
                {
                    tenantId,
                    channel,
                    message: redactedContent,
                },
                guardPolicy,
            );
            if (preGuardDecision.decision === 'deny' && preGuardDecision.category) {
                this.logger.debug(
                    `[MESSAGE_BLOCKED_PRE_GUARD]: Message blocked by pre-guard (category: ${preGuardDecision.category})`,
                );
                const refusal = getGuardRefusalMessage(preGuardDecision.category);
                this.llmMetrics.recordGuardBlockedRequest(tenantId, preGuardDecision.category);

                await this.messageRepo.create(conversationId, {
                    sender: 'presencia',
                    channel,
                    contentText: refusal,
                });

                this.domainEventEmitter.emit({
                    type: 'MESSAGE_OUTBOUND_AI',
                    tenantId,
                    conversationId,
                    contactId: undefined,
                    occurredAt: new Date(),
                    payload: { intent: 'other', contentLength: refusal.length },
                    source: 'PRESENCIA',
                });

                return refusal;
            }
            const level = await this.getPresenciaLevel.getPresenciaLevel(tenantId);
            const profile = await this.personalityResolver.getActiveProfile(tenantId);
            const tenantContext = await this.tenantContextService.getTenantContext(tenantId);
            const policy = await this.policiesService.get(tenantId);

            const convState = await this.conversationStateRepo.findByConversationId(conversationId);
            if (convState?.pendingData?.escalated) {
                this.logger.warn(
                    `[MESSAGE_IGNORED_ESCALATED]: Conversation ${conversationId} is already escalated, ignoring message and silencing IA.`,
                );
                await this.conversationRepo.updatePresenciaEnabled(conversationId, false);
                this.wsGateway.emitPresenciaStatusChange(tenantId, conversationId, false);
                return '';
            }

            const history = await this.messageRepo.findManyByConversationId(conversationId, {
                limit: 30,
            });

            // BUG 2.4: Redigir recentMessages uma vez para uso em TODOS os contextos de escalation.
            // O caminho do escalationContext era separado e ignorado pelo redactSensitive do historyService.
            const redactedRecentMessages = history
                .slice(-5)
                .map(m => this.textRedaction.redactAll(`${m.sender}: ${m.contentText}`));

            const intent = await this.intentDetector.detect({
                conversationId,
                lastUserMessage: redactedContent, // BUG 2.5: usar versão redacted
                recentMessages: redactedRecentMessages,
                pendingFlow: convState?.pendingFlow ?? null,
            });

            await this.updateConversationState(conversationId, tenantId, intent, convState);

            const conversation = await this.conversationRepo.findById(conversationId);
            const contactId = conversation?.contactId ?? undefined;

            // Check for escalation trigger: repeated off-topic (unknownStreak threshold)
            const updatedConvState =
                await this.conversationStateRepo.findByConversationId(conversationId);
            if (updatedConvState && updatedConvState.unknownStreak >= UNKNOWN_STREAK_THRESHOLD) {
                this.logger.warn(
                    `[UNKNOWN_STREAK_THRESHOLD_HIT]: Unknown intent streak reached ${updatedConvState.unknownStreak}/${UNKNOWN_STREAK_THRESHOLD}, checking escalation`,
                );
                // BUG 3.1: delegado ao EscalationOrchestratorService
                const outcome = await this.escalationOrchestrator.execute({
                    trigger: 'unknown_streak',
                    tenantId,
                    conversationId,
                    contactId,
                    unknownStreak: updatedConvState.unknownStreak,
                    toolErrorCount: 0,
                    redactedRecentMessages: redactedRecentMessages.map(m =>
                        m.split(': ').slice(1).join(': '),
                    ),
                    policy,
                });
                if (outcome.escalated) {
                    return outcome.message ?? '';
                }
            }

            let behaviorPolicy: BehaviorPolicy = 'SMOOTH';
            if (contactId) {
                const snapshot = await this.prisma.contactBehaviorSnapshot.findUnique({
                    where: { contactId },
                    select: { reliabilityScore: true },
                });
                if (snapshot) {
                    behaviorPolicy = deriveBehaviorPolicy(snapshot.reliabilityScore as number);
                }
            }

            const flowForIntent = this.resolveFlowForIntent(intent, convState?.pendingFlow);
            const flowStatus: 'ACTIVE' | 'EXPIRED_OR_UNAVAILABLE' | null =
                convState?.pendingFlow != null && flowForIntent !== convState.pendingFlow
                    ? 'EXPIRED_OR_UNAVAILABLE'
                    : convState?.pendingFlow != null
                      ? 'ACTIVE'
                      : null;
            const flowContextPreviousFlow =
                flowStatus === 'EXPIRED_OR_UNAVAILABLE' ? (convState?.pendingFlow ?? null) : null;

            const systemPrompt = this.promptBuilder.buildSystemPrompt({
                tenantName: tenantContext.tenantName,
                supervisorName: tenantContext.supervisorName,
                policy,
                profile,
                intent,
                behaviorPolicy,
                pendingFlow: convState?.pendingFlow ?? null,
                flowStatus,
                flowContextPreviousFlow,
            });
            const temperature = profile.toneAdjustmentsByIntent[intent]?.temperature ?? 0.7;

            // Converter histórico para formato de chat usando HistoryService
            const chatMessages = this.historyService.toChatMessages(history, level, {
                limit: 30,
                includePresencia: true,
                redactSensitive: true,
            });

            const toolsContext: ToolsContext = {
                tenantId,
                contactId,
                conversationId,
            };

            let currentMessages: ChatMessage[] = [...chatMessages];
            let responseContent = '';
            let iterations = 0;
            let toolErrorCount = 0;

            this.logger.debug(
                `[AI_PROVIDER_CALL]: Calling AI provider with ${chatMessages.length} messages and ${PRESENCIA_TOOL_DEFINITIONS.length} tools available`,
            );

            while (iterations < MAX_TOOL_ITERATIONS) {
                iterations++;
                const response = await this.aiProvider.chat({
                    messages: currentMessages,
                    tools: PRESENCIA_TOOL_DEFINITIONS,
                    systemPrompt,
                    temperature,
                });
                responseContent = response.content;

                if (!response.toolCalls?.length) {
                    this.logger.debug(
                        `[AI_RESPONSE_FINAL]: AI returned final response (no tool calls needed)`,
                    );
                    break;
                }

                this.logger.debug(
                    `[TOOL_CALLS_DETECTED]: AI requested ${response.toolCalls.length} tool calls (iteration ${iterations}/${MAX_TOOL_ITERATIONS})`,
                );

                const toolResults: {
                    toolCallId: string;
                    content: string;
                    isError?: boolean;
                    name: string;
                }[] = [];
                for (const tc of response.toolCalls) {
                    try {
                        // Execute with automatic retry and fallback strategies
                        const toolResult = await this.toolsExecutor.executeWithRetry(
                            tc,
                            toolsContext,
                        );

                        // Convert ToolResult format to expected result format
                        const isError = toolResult.status === 'error';
                        const content =
                            toolResult.status === 'success'
                                ? typeof toolResult.data === 'string'
                                    ? toolResult.data
                                    : JSON.stringify(toolResult.data || '')
                                : toolResult.message || '';

                        toolResults.push({
                            toolCallId: tc.id,
                            content,
                            isError,
                            name: tc.name,
                        });

                        // Track tool execution in state
                        await this.stateManager.addToolUsed(conversationId, tenantId, tc.name);

                        if (isError) {
                            toolErrorCount++;
                            // Track tool failure for escalation detection
                            await this.stateManager.incrementToolFailure(
                                conversationId,
                                tenantId,
                                tc.name,
                            );
                        }
                    } catch (toolError) {
                        // If tool execution completely fails, log and treat as error
                        this.logger.error(
                            `[TOOL_EXECUTION_ERROR]: Tool "${tc.name}" failed: ${
                                toolError instanceof Error ? toolError.message : String(toolError)
                            }`,
                        );

                        toolResults.push({
                            toolCallId: tc.id,
                            content: `Erro ao executar ferramenta "${tc.name}": falha técnica interna.`,
                            isError: true,
                            name: tc.name,
                        });

                        // Track tool execution and failure
                        await this.stateManager.addToolUsed(conversationId, tenantId, tc.name);
                        toolErrorCount++;
                        await this.stateManager.incrementToolFailure(
                            conversationId,
                            tenantId,
                            tc.name,
                        );
                    }
                }

                currentMessages = [
                    ...currentMessages,
                    {
                        role: 'assistant',
                        content: response.content || '',
                        toolCalls: response.toolCalls,
                    },
                    ...response.toolCalls.map(tc => {
                        const tr = toolResults.find(r => r.toolCallId === tc.id);
                        return {
                            role: 'tool' as const,
                            name: tr?.name ?? tc.name,
                            toolCallId: tc.id,
                            // BUG 2.2: erros já são saneados na origem (tools-registry.service.ts)
                            // Não é necessário redactPII redundante aqui
                            content: tr?.content ?? '',
                        };
                    }),
                ];
            }

            if (iterations >= MAX_TOOL_ITERATIONS) {
                this.logger.error(
                    `[TOOL_LOOP_EXHAUSTED]: Reached MAX_TOOL_ITERATIONS. Forcing escalation.`,
                );
                // BUG 3.1: delegado ao EscalationOrchestratorService (trigger forçado)
                const outcome = await this.escalationOrchestrator.execute({
                    trigger: 'tool_loop_exhausted',
                    tenantId,
                    conversationId,
                    contactId,
                    unknownStreak: convState?.unknownStreak ?? 0,
                    toolErrorCount,
                    redactedRecentMessages: redactedRecentMessages.map(m =>
                        m.split(': ').slice(1).join(': '),
                    ),
                    policy,
                });
                return outcome.message ?? '';
            }

            // Check for escalation triggers after tool errors
            if (toolErrorCount > 0) {
                this.logger.warn(
                    `[TOOL_ERRORS_DETECTED]: ${toolErrorCount} tool errors detected, checking escalation triggers`,
                );
                // BUG 3.1: delegado ao EscalationOrchestratorService
                const outcome = await this.escalationOrchestrator.execute({
                    trigger: 'tool_error',
                    tenantId,
                    conversationId,
                    contactId,
                    unknownStreak: convState?.unknownStreak ?? 0,
                    toolErrorCount,
                    redactedRecentMessages: redactedRecentMessages.map(m =>
                        m.split(': ').slice(1).join(': '),
                    ),
                    policy,
                });
                if (outcome.escalated) {
                    return outcome.message ?? '';
                }
            }

            // NOTA: não aplicamos redactPII na resposta da IA ao cliente.
            // Redação cega quebra respostas legítimas (horários, preços, IDs) e cria
            // segurança falsa. A defesa correta fica em:
            //   - redação do input do usuário antes de enviar ao LLM
            //   - sanitização de erros de tools antes de voltar ao LLM
            //   - contentPostGuard validando categorias proibidas na saída
            this.logger.debug(
                `[MESSAGE_VALIDATION_POST_GUARD]: Validating AI response with post-guard (${responseContent.length} chars)`,
            );
            const postGuardResult = this.contentPostGuard.validateLLMResponse(
                {
                    tenantId,
                    channel,
                    intent,
                },
                responseContent,
                guardPolicy,
            );

            if (postGuardResult.ok || !postGuardResult.category) {
                this.logger.debug(
                    `[MESSAGE_GENERATION_COMPLETE]: AI response validated successfully (${responseContent.length} chars)`,
                );
                return responseContent;
            }

            this.logger.error(
                `[MESSAGE_BLOCKED_POST_GUARD]: Response blocked by post-guard (category: ${postGuardResult.category})`,
            );
            this.llmMetrics.recordGuardBlockedResponse(
                tenantId,
                postGuardResult.category as NonNullable<typeof postGuardResult.category>,
            );
            return getGuardRefusalMessage(
                postGuardResult.category as NonNullable<typeof postGuardResult.category>,
            );
        } catch (error) {
            this.logger.error(
                `[MESSAGE_PROCESSING_ERROR]: Failed to process message`,
                serializeError(error),
            );

            // Persist error message as response from Presencia
            const errorMessage =
                'Desculpe, tivemos um problema técnico momentâneo. Por favor, tente novamente.';
            try {
                await this.messageRepo.create(conversationId, {
                    sender: 'presencia',
                    channel,
                    contentText: errorMessage,
                });
            } catch (persistError) {
                this.logger.error(
                    `[MESSAGE_PERSISTENCE_ERROR]: Failed to persist error message: ${
                        persistError instanceof Error ? persistError.message : String(persistError)
                    }`,
                );
            }

            // Return fallback message
            return errorMessage;
        }
    }

    private async updateConversationState(
        conversationId: string,
        tenantId: string,
        intent: Intent,
        currentState: { pendingFlow: string | null; unknownStreak: number } | null,
    ): Promise<void> {
        const unknownStreak = intent === 'other' ? (currentState?.unknownStreak ?? 0) + 1 : 0;

        const flowForIntent = this.resolveFlowForIntent(intent, currentState?.pendingFlow);
        const previousFlow = currentState?.pendingFlow ?? null;

        if (previousFlow != null && previousFlow !== flowForIntent) {
            const reason =
                flowForIntent == null
                    ? intent === 'farewell'
                        ? 'farewell'
                        : intent === 'greeting'
                          ? 'greeting'
                          : 'unknown_streak'
                    : 'switched_intent';
            const conversation = await this.conversationRepo.findById(conversationId);
            this.domainEventEmitter.emit({
                type: 'FLOW_ABANDONED',
                tenantId,
                conversationId,
                contactId: conversation?.contactId ?? undefined,
                occurredAt: new Date(),
                payload: {
                    flow: previousFlow,
                    reason,
                    ...(flowForIntent != null && { newFlow: flowForIntent }),
                },
                source: 'PRESENCIA',
            });
        }

        if (unknownStreak >= UNKNOWN_STREAK_THRESHOLD) {
            this.logger.warn(
                `Conversation ${conversationId} hit unknown streak threshold (${unknownStreak})`,
            );
        }

        await this.conversationStateRepo.upsert(conversationId, tenantId, {
            lastIntent: intent,
            pendingFlow: flowForIntent as
                | import('../domain/conversation-state.types').ConversationFlow
                | null,
            unknownStreak,
        });
    }

    private resolveFlowForIntent(
        intent: Intent,
        currentFlow: string | null | undefined,
    ): string | null {
        switch (intent) {
            case 'booking':
                return 'BOOKING';
            case 'reschedule':
                return 'RESCHEDULE';
            case 'cancel':
                return 'CANCEL';
            case 'confirmation':
                return currentFlow ?? null;
            case 'farewell':
            case 'greeting':
                return null;
            default:
                return currentFlow ?? null;
        }
    }
}
