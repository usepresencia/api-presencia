/**
 * Orquestração do Presencia: mensagens, intenções, ferramentas e políticas de comportamento.
 * @module presencia/application
 * @author Presencia <@presencia.com.br>
 */
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { IConversationalAiProvider } from '../domain/conversational-ai.provider';
import type { ChatMessage, SystemSegment } from '../domain/conversational-ai.provider';
import type { TenantPolicyWithRelations } from '../domain/presencia-policy.types';
import type { IConversationRepository } from '../domain/conversation.repository.interface';
import type { IMessageRepository } from '../domain/message.repository.interface';
import type { IConversationStateRepository } from '../domain/conversation-state.types';
import type { MessageChannel } from '../domain/conversation.types';
import { isSessionOrder } from '../domain/session-order';
import { GetPresenciaLevelService } from './entitlement/get-presencia-level.service';
import { PersonalityResolverService } from './personality/personality-resolver.service';
import { IntentDetectorService } from './intent/intent-detector.service';
import { type ToolsContext } from './tools/tools-registry.service';
import { PRESENCIA_TOOL_DEFINITIONS } from './tools/tools.definitions';
import { replyToMessageArgsSchema } from './tools/tools.schemas';
import { DomainEventEmitterService } from './events/domain-event-emitter.service';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { deriveBehaviorPolicy } from '../domain/behavior.types';
import type { Intent } from '../domain/intent-strategy';
import type { BehaviorPolicy } from '../domain/behavior.types';
import type { BehaviorContext } from './presencia-prompt.builder.service';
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
import { toolPayloadReportsFailure } from './helpers/tool-payload.util';
import { serializeError } from '@/shared/infrastructure/logging/safe-error.serializer';
import { EscalationOrchestratorService } from './escalation/escalation-orchestrator.service';
import { OuvidoriaIngestBridgeService } from './ouvidoria/ouvidoria-ingest-bridge.service';
import { RedisService } from '@/shared/infrastructure/cache/redis.service';
import { TurnAccumulator } from './turn-accumulator';
import { PostLLMGuard } from '../domain/guards/post-llm.guard';
import { FactualGroundingService } from './guards/factual-grounding.service';
import {
    testPatterns,
    IDENTITY_CHALLENGE_PATTERNS_TEST,
    LEGAL_THREAT_PATTERNS_TEST,
    ABUSIVE_LANGUAGE_PATTERNS_TEST,
} from '../domain/guards/patterns';
import {
    shouldSendEscalationReminder,
    pickEscalationReminderMessage,
} from './helpers/escalation-reminder.util';
import { agendaNow } from '@/shared/utils/agenda-clock';

const MAX_TOOL_ITERATIONS = 5;
const UNKNOWN_STREAK_THRESHOLD = 3;
/** Sprint 2 #2.8 — deadline global por turno (AI + tool loop). */
const TURN_TIMEOUT_MS = 30_000;
const OUVIDORIA_RATE_LIMIT_PER_MINUTE = 10;

/** Intenções que dependem de dados das tools: a primeira chamada do turno é obrigada a consultar. */
const DATA_INTENTS: Intent[] = ['booking', 'reschedule', 'cancel', 'confirmation', 'inquiry'];

/** Tempo mínimo restante no deadline do turno para tentar de novo após grounding reprovado. */
const GROUNDING_RETRY_MIN_REMAINING_MS = 10_000;

/** Tools que gravam dados: se alguma teve sucesso, o turno não pode ser refeito. */
const WRITE_TOOLS = [
    'submit_order',
    'confirm_appointment',
    'cancel_appointment',
    'reschedule_appointment',
    'submit_review',
    'update_contact_name',
];

// Task 7 (Round 3, achado Minor): mesmos marcadores que message-splitter.util.ts
// reconhece pra montar bolhas de resposta citada. Duplicados aqui (não
// exportados do splitter) só pra neutralizar linhas que coincidam com eles
// antes de embutir conteúdo da IA no retorno final — ver escapeReplyMarkerLines.
const REPLY_MARKER_LINE_PATTERN = /^---REPLY:.+?---$/;
const NO_REPLY_MARKER_LINE = '---NO_REPLY---';

/**
 * Neutraliza, dentro de `text`, qualquer linha que coincida exatamente com um
 * dos marcadores técnicos usados por `splitIntoResponseBubbles` para separar
 * respostas citadas (---REPLY:<wamid>---) e o bloco de texto livre final
 * (---NO_REPLY---). Sem isso, se a IA reproduzir essa sequência literal no
 * conteúdo (acidente ou tentativa de prompt injection), o parser do lado do
 * consumidor interpretaria como um marcador de verdade e corromperia o
 * agrupamento/citação das bolhas. Insere um caractere zero-width (U+200B) no
 * início da linha — imperceptível na renderização do WhatsApp, mas suficiente
 * pra quebrar o match exato (`line.trim() === NO_REPLY_MARKER` /
 * `REPLY_MARKER_PATTERN.test(line.trim())`) do parser.
 */
function escapeReplyMarkerLines(text: string): string {
    if (!text) return text;
    return text
        .split('\n')
        .map(line => {
            const trimmed = line.trim();
            if (trimmed === NO_REPLY_MARKER_LINE || REPLY_MARKER_LINE_PATTERN.test(trimmed)) {
                // eslint-disable-next-line no-irregular-whitespace -- U+200B intencional, ver comentário da função
                return `​${line}`;
            }
            return line;
        })
        .join('\n');
}

function buildGroundingRetryNote(claims: string[], actionTool?: string): string {
    if (actionTool) {
        return `Sua resposta anterior disse ${claims.join(', ')} sem executar a ação. Use a ferramenta ${actionTool} com os dados já combinados na conversa e só confirme ao cliente o que ela retornar.`;
    }
    return `Sua resposta anterior citou ${claims.join(', ')} sem consultar as ferramentas. Consulte as ferramentas adequadas e use apenas os dados que elas retornarem.`;
}

/**
 * Tool que conclui a ação afirmada ("agendei" → submit_order). Na nova tentativa,
 * `tool_choice: any` deixava o modelo cumprir a exigência com uma tool de leitura
 * (list_services) e repetir a afirmação; a tool da ação é o que prova o que ele disse.
 */
function actionToolForClaims(actionClaims: string[]): string | undefined {
    for (const claim of actionClaims) {
        if (/^remar/.test(claim)) return 'reschedule_appointment';
        if (/^(agend|marc|marq)/.test(claim)) return 'submit_order';
        if (/^confirm/.test(claim)) return 'confirm_appointment';
        if (/^cancel/.test(claim)) return 'cancel_appointment';
    }
    return undefined;
}

/** Dados do turno compartilhados pelas tentativas de geração (ver runGenerationAttempt). */
interface GenerationContext {
    tenantId: string;
    conversationId: string;
    contactId: string | undefined;
    channel: MessageChannel;
    intent: Intent;
    policy: TenantPolicyWithRelations;
    guardPolicy: PresenciaGuardPolicy;
    convState: { unknownStreak?: number } | null;
    redactedRecentMessages: string[];
    systemSegments: SystemSegment[];
    temperature: number;
    chatMessages: ChatMessage[];
    toolsContext: ToolsContext;
    burstWindow: { index: number; sender: string; text: string; wamid?: string }[] | undefined;
    groundingReference: string[];
}

interface GenerationAttemptOptions {
    attempt: 1 | 2;
    firstToolChoice: 'auto' | 'any' | { name: string };
    /** Date.now() + TURN_TIMEOUT_MS, calculado uma vez por turno. */
    deadline: number;
    extraSystemNote?: string;
}

type GenerationAttemptOutcome =
    | { kind: 'reply'; message: string }
    | { kind: 'exit'; message: string }
    | {
          kind: 'ungrounded';
          ungroundedClaims: string[];
          /** Subconjunto de ações afirmadas sem a tool de ação ("agendei", "cancelei"). */
          actionClaims: string[];
          /** O que o fluxo devolve se o orquestrador decidir não escalar. */
          fallbackContent: string;
          /** Alguma tool de escrita teve sucesso nesta tentativa. */
          wroteData: boolean;
      };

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
        private readonly postLlmGuard: PostLLMGuard,
        private readonly factualGrounding: FactualGroundingService,
        private readonly config: ConfigService,
        private readonly ouvidoriaBridge: OuvidoriaIngestBridgeService,
    ) {}

    /**
     * Ponto único de entrada pra mensagens de cliente: decide entre
     * silêncio (pausa manual), lembrete com cooldown (desabilitado por
     * escalação), ou processamento normal. Bloqueio incondicional pro
     * tenant de alertas da plataforma vem primeiro — nunca depende de
     * autoReplyEnabled/presenciaEnabled, é uma trava de segurança
     * independente contra cross-tenant.
     */
    async handleIncomingMessage(params: {
        tenantId: string;
        conversationId: string;
        clientIdentifier: string;
        channel: MessageChannel;
        contentText: string;
        contentImageUrl?: string;
        contentAudioUrl?: string;
        autoReplyEnabled: boolean;
        presenciaEnabled: boolean;
        replyToExternalId?: string;
        contactNome?: string;
        mediaId?: string;
        mediaKind?: 'image' | 'audio';
    }): Promise<string> {
        const { tenantId, conversationId, autoReplyEnabled, presenciaEnabled, ...rest } = params;

        const platformAlertsTenantId = this.config.get<string>('PLATFORM_ALERTS_TENANT_ID');
        if (platformAlertsTenantId && tenantId === platformAlertsTenantId) {
            this.logger.debug(
                `[PLATFORM_ALERTS_TENANT_SKIP]: Mensagem no tenant de alertas da plataforma (${conversationId}) nunca gera resposta de IA.`,
            );
            return '';
        }

        if (!autoReplyEnabled) {
            return '';
        }

        // Tenants com plano "ouvidoria" não usam a Persona genérica de agendamento:
        // a mensagem vai pro pipeline de classificação de reclamações do
        // ouvidoria-municipal, que decide o setor e cria a Task. Checagem por
        // `plan`, não por `isActive`: um entitlement suspenso/inadimplente não
        // deve fazer a prefeitura cair na Lucy (agendamento de serviços), só
        // silencia. Sem try/catch aqui, uma falha no banco derrubava a
        // mensagem inteira sem nenhuma resposta ao cidadão.
        let entitlement: { plan: string; isActive: boolean } | null = null;
        try {
            entitlement = await this.prisma.entitlement.findUnique({ where: { tenantId } });
        } catch (error) {
            this.logger.error(
                `[OUVIDORIA_ROUTING]: Falha ao consultar entitlement do tenant ${tenantId}: ${
                    error instanceof Error ? error.message : String(error)
                }`,
            );
        }
        if (entitlement?.plan === 'ouvidoria') {
            if (!entitlement.isActive) {
                this.logger.warn(
                    `[OUVIDORIA_ENTITLEMENT_INACTIVE]: tenant ${tenantId} tem plano ouvidoria mas entitlement inativo. Nenhuma resposta será gerada.`,
                );
                return '';
            }
            // Canal "app" é o sandbox de teste da própria plataforma AgendaFlow
            // (autenticado, não é como o cidadão fala com a prefeitura). Não
            // faz sentido registrar isso como reclamação real nem gravar um
            // userId interno como se fosse telefone de contato no Firestore.
            if (rest.channel !== 'whatsapp') {
                this.logger.debug(
                    `[OUVIDORIA_UNSUPPORTED_CHANNEL]: canal "${rest.channel}" ignorado para tenant ouvidoria ${tenantId}.`,
                );
                return '';
            }

            // Rate limit próprio (sem policiesService/aiRateLimitPerMinute, que
            // são conceitos da Persona genérica): cada mensagem de ouvidoria
            // dispara Meta Graph API + Cloudinary + 1-2 chamadas à OpenAI, então
            // o custo de abuso é real mesmo sem nenhuma "tool" envolvida.
            const rateLimitKey = `rate_limit:ai:${conversationId}`;
            const reqCount = await this.redis.throttledIncr(rateLimitKey, 60);
            if (reqCount > OUVIDORIA_RATE_LIMIT_PER_MINUTE) {
                this.logger.warn(
                    `[OUVIDORIA_RATE_LIMIT_EXCEEDED]: tenant ${tenantId} (req=${reqCount}/${OUVIDORIA_RATE_LIMIT_PER_MINUTE} por 60s)`,
                );
                return 'Estou recebendo muitas mensagens em pouco tempo. Por favor, aguarde um momento antes de continuar.';
            }

            // O debounce de rajada no controller descarta o processamento de
            // mensagens intermediárias assumindo que "a próxima mensagem vai
            // reler tudo do banco", o que é verdade pro processMessage (Persona
            // genérica, lê o histórico completo), mas falso aqui: sem isso, o
            // bridge só veria o texto da última mensagem da rajada, perdendo
            // o resto (ex.: "tem um buraco na Rua X" seguido, 2s depois, de
            // "perto do mercado" chegaria só como "perto do mercado").
            const contentText = await this.aggregateUnansweredClientText(
                conversationId,
                rest.contentText,
            );

            return this.ouvidoriaBridge.handleIncomingMessage({
                tenantId,
                clientIdentifier: rest.clientIdentifier,
                contentText,
                contactNome: rest.contactNome,
                mediaId: rest.mediaId,
                mediaKind: rest.mediaKind,
            });
        }

        if (!presenciaEnabled) {
            return this.buildEscalationReminderIfDue(tenantId, conversationId);
        }

        return this.processMessage({ tenantId, conversationId, ...rest });
    }

    /**
     * Manda um lembrete variado se o cooldown de 30min já passou desde o
     * último lembrete (ou desde a escalação, se nenhum lembrete foi
     * mandado ainda). Persiste o novo timestamp em pendingData pra
     * controlar o próximo cooldown. Retorna '' quando ainda dentro do
     * cooldown (silêncio, evita spam).
     */
    /**
     * Reconstrói o texto combinado de todas as mensagens do cidadão ainda não
     * respondidas nesta conversa (mesma lógica de burstStart usada em
     * processMessage), pra compensar mensagens que o debounce de rajada do
     * controller pulou. `fallbackContentText` cobre o caso de erro na leitura
     * do histórico ou conversa sem nenhuma mensagem "client" (não deveria
     * acontecer, mas nunca deixa o texto vazio).
     */
    private async aggregateUnansweredClientText(
        conversationId: string,
        fallbackContentText: string,
    ): Promise<string> {
        try {
            const history = await this.messageRepo.findManyByConversationId(conversationId, {
                limit: 30,
            });

            let burstStart = history.length;
            for (let i = history.length - 1; i >= 0; i--) {
                if (history[i].sender === 'client') {
                    burstStart = i;
                } else {
                    break;
                }
            }
            const unanswered = history
                .slice(burstStart)
                .map(m => m.contentText)
                .filter(text => text.trim().length > 0);

            return unanswered.length > 0 ? unanswered.join('\n') : fallbackContentText;
        } catch (error) {
            this.logger.error(
                `[OUVIDORIA_BURST_AGGREGATION]: Falha ao reconstruir histórico da conversa ${conversationId}: ${
                    error instanceof Error ? error.message : String(error)
                }`,
            );
            return fallbackContentText;
        }
    }

    private async buildEscalationReminderIfDue(
        tenantId: string,
        conversationId: string,
    ): Promise<string> {
        const state = await this.conversationStateRepo.findByConversationId(conversationId);
        const pendingData = (state?.pendingData as Record<string, unknown> | null) ?? {};
        const lastReminderAt = pendingData.lastEscalationReminderAt as string | undefined;
        const escalatedAt = pendingData.escalatedAt as string | undefined;

        if (!shouldSendEscalationReminder(lastReminderAt, escalatedAt)) {
            return '';
        }

        const reminder = pickEscalationReminderMessage();
        await this.conversationStateRepo.upsert(conversationId, tenantId, {
            pendingData: { ...pendingData, lastEscalationReminderAt: new Date().toISOString() },
        });
        return reminder;
    }

    async processMessage(params: {
        tenantId: string;
        conversationId: string;
        clientIdentifier: string;
        channel: MessageChannel;
        contentText: string;
        contentImageUrl?: string;
        contentAudioUrl?: string;
        replyToExternalId?: string;
    }): Promise<string> {
        const { tenantId, conversationId, channel, contentText } = params;

        // Load policy early to resolve configurable rate limit threshold.
        // Cached via Redis (TTL 10min) so this is cheap on hot paths.
        const earlyPolicy = await this.policiesService.get(tenantId).catch(() => null);
        const rateLimitThreshold = (earlyPolicy?.operational as any)?.aiRateLimitPerMinute ?? 10;

        // Rate Limiting Anti-Abuso (janela deslizante de 60s, threshold por tenant).
        // Sprint 2 #2.7: throttledIncr usa Lua script atômico — elimina race condition
        // entre INCR e EXPIRE que podia deixar a chave sem TTL.
        const rateLimitKey = `rate_limit:ai:${conversationId}`;
        const reqCount = await this.redis.throttledIncr(rateLimitKey, 60);

        if (reqCount > rateLimitThreshold) {
            this.logger.warn(
                `[RATE_LIMIT_EXCEEDED]: AI process blocked for ${conversationId} (req=${reqCount}/${rateLimitThreshold} per 60s)`,
            );
            // Sprint 2 #2.7b: mensagem polida ao invés de drop silencioso.
            // Persiste + emite evento para que a UI saia do estado "digitando...".
            const throttleMsg =
                'Estou recebendo muitas mensagens em pouco tempo. Por favor, aguarde um momento antes de continuar.';

            await this.messageRepo.create(conversationId, {
                sender: 'presencia',
                channel,
                contentText: throttleMsg,
            });

            this.domainEventEmitter.emit({
                type: 'MESSAGE_OUTBOUND_AI',
                tenantId,
                conversationId,
                contactId: undefined,
                occurredAt: new Date(),
                payload: { intent: 'other', contentLength: throttleMsg.length },
                source: 'PRESENCIA',
            });

            return throttleMsg;
        }

        // BUG 2.5: Redigir a mensagem do usuário UMA única vez no topo.
        // O original só é necessário para persistência no banco (já ocorrida no controller).
        // A versão redacted é usada em: security, guards, intentDetector, chatMessages, escalationContext.
        const redactedContent = this.textRedaction.redactAll(contentText);
        try {
            this.logger.debug(
                `[MESSAGE_RECEIVED]: Processing message for conversation ${conversationId} (tenant: ${tenantId}, channel: ${channel})`,
            );

            // Sprint 2 #2.2b: buscar policy do tenant cedo para derivar opt-out de guard categories
            const policy = await this.policiesService.get(tenantId);

            const guardPolicy: PresenciaGuardPolicy = this.guardPolicyService.getPolicyFor(
                tenantId,
                channel,
                policy,
            );

            // Sprint 2 #2.3b: bloquear quando isSecure=false (prompt injection, padrões perigosos)
            const securityResult = this.securityService.validateUserMessage(
                redactedContent,
                tenantId,
            );
            if (!securityResult.isSecure) {
                this.logger.warn(
                    `[MESSAGE_BLOCKED_SECURITY]: Message blocked for tenant ${tenantId} ` +
                        `(injection=${securityResult.hasPromptInjection}, patterns=${securityResult.detectedPatterns.join(',')})`,
                );
                const refusal = securityResult.hasPromptInjection
                    ? 'Desculpe, não consigo processar essa mensagem. Posso ajudar com algo relacionado aos nossos serviços?'
                    : 'Entendo sua frustração. Vou chamar meu supervisor para ajudá-lo melhor.';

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
            // Três lookups independentes por tenantId, sem dependência entre
            // si — em paralelo em vez de somar a latência dos três em série.
            const [level, profile, tenantContext] = await Promise.all([
                this.getPresenciaLevel.getPresenciaLevel(tenantId),
                this.personalityResolver.getActiveProfile(tenantId),
                this.tenantContextService.getTenantContext(tenantId),
            ]);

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

            const BURST_CONTEXT_WINDOW = 4;
            let burstStart = history.length;
            for (let i = history.length - 1; i >= 0; i--) {
                if (history[i].sender === 'client') {
                    burstStart = i;
                } else {
                    break;
                }
            }
            const unansweredClientMessages = history.slice(burstStart);
            const contextStart = Math.max(0, burstStart - BURST_CONTEXT_WINDOW);
            const burstWindowMessages = history.slice(contextStart);
            // Round 4 fix (I2): wamid só existe em mensagens do canal whatsapp
            // (metadata.externalId vem do webhook da Meta). No canal app/sandbox
            // nenhuma mensagem tem wamid — sem esse gate, reply_to_message ficava
            // disponível mas sempre citando um canal sem wamid nenhum (índice
            // válido, wamid sempre ausente), um cenário sem saída limpa. Restringe
            // a computação de burstWindow (e, por consequência, a seção do prompt
            // que lista a rajada) ao canal whatsapp.
            const burstWindow =
                channel === 'whatsapp' && unansweredClientMessages.length >= 2
                    ? burstWindowMessages.map((m, i) => ({
                          index: i + 1,
                          sender: m.sender,
                          // Round 4 fix (I3): mesma redação de PII aplicada ao resto do
                          // histórico/prompt (textRedaction.redactAll) — sem isso, o
                          // texto cru da rajada reintroduzia CPF/e-mail/telefone que a
                          // política de redação remove em todo o resto do fluxo.
                          text: this.textRedaction.redactAll(m.contentText),
                          wamid: (m.metadata as { externalId?: string } | undefined)?.externalId,
                      }))
                    : undefined;

            let quotedContext:
                | { senderLabel: 'client' | 'presencia' | 'professional'; text: string }
                | undefined;
            if (params.replyToExternalId) {
                const quotedMessage = await this.messageRepo.findByConversationIdAndExternalId(
                    conversationId,
                    params.replyToExternalId,
                );
                if (quotedMessage) {
                    quotedContext = {
                        senderLabel: quotedMessage.sender,
                        // Round 4 fix (I3): mesma redação de PII do resto do prompt.
                        text: this.textRedaction.redactAll(quotedMessage.contentText),
                    };
                }
            }

            // BUG 2.4: Redigir recentMessages uma vez para uso em TODOS os contextos de escalation.
            // O caminho do escalationContext era separado e ignorado pelo redactSensitive do historyService.
            const redactedRecentMessages = history
                .slice(-5)
                .map(m => this.textRedaction.redactAll(`${m.sender}: ${m.contentText}`));

            const detectedIntent = await this.intentDetector.detect({
                conversationId,
                lastUserMessage: redactedContent, // BUG 2.5: usar versão redacted
                recentMessages: redactedRecentMessages,
                pendingFlow: convState?.pendingFlow ?? null,
            });

            const conversation = await this.conversationRepo.findById(conversationId);
            const contactId = conversation?.contactId ?? undefined;

            const intent = await this.adjustIntentForActiveFlow(
                detectedIntent,
                convState?.pendingFlow ?? null,
                contactId,
            );

            // updateConversationState já upsertou o novo unknownStreak — reusar
            // o valor de retorno evita reconsultar a mesma linha que acabou de
            // ser gravada.
            const updatedConvState = await this.updateConversationState(
                conversationId,
                tenantId,
                intent,
                convState,
            );

            // Check for escalation trigger: repeated off-topic (unknownStreak threshold)
            // Pergunta de identidade ("você é robô?") nunca deve cair no fallback técnico
            // de escalação — a persona já tem instrução própria pra responder isso.
            // Exceção: se a mesma mensagem também contém ameaça legal ou linguagem
            // abusiva, o gatilho de escalação (que avalia esses dois padrões
            // internamente) não pode ser suprimido só porque um desafio de
            // identidade também apareceu no texto (ex.: "vocês são péssimos, vou
            // processar vocês, você é um robô?").
            const isIdentityChallenge =
                testPatterns(redactedContent, IDENTITY_CHALLENGE_PATTERNS_TEST) &&
                !testPatterns(redactedContent, LEGAL_THREAT_PATTERNS_TEST) &&
                !testPatterns(redactedContent, ABUSIVE_LANGUAGE_PATTERNS_TEST);
            if (
                updatedConvState.unknownStreak >= UNKNOWN_STREAK_THRESHOLD &&
                !isIdentityChallenge
            ) {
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
            let behaviorContext: BehaviorContext | null = null;
            let clientName: string | null = null;
            if (contactId) {
                // Duas consultas independentes por contactId — em paralelo em
                // vez de somar a latência das duas em série.
                const [contactRecord, snapshot] = await Promise.all([
                    this.prisma.contact.findUnique({
                        where: { id: contactId },
                        select: { name: true },
                    }),
                    this.prisma.contactBehaviorSnapshot.findUnique({
                        where: { contactId },
                        select: {
                            reliabilityScore: true,
                            isRecurrent: true,
                            lastVisitAt: true,
                            daysSinceLastVisit: true,
                            noShowRate: true,
                            lifetimeValue: true,
                            recentCancellations: true,
                        },
                    }),
                ]);
                clientName = contactRecord?.name ?? null;

                if (snapshot) {
                    behaviorPolicy = deriveBehaviorPolicy(snapshot.reliabilityScore as number);
                    behaviorContext = {
                        isRecurrent: snapshot.isRecurrent,
                        lastVisitAt: snapshot.lastVisitAt,
                        daysSinceLastVisit: snapshot.daysSinceLastVisit,
                        noShowRate: snapshot.noShowRate,
                        lifetimeValue: snapshot.lifetimeValue,
                        recentCancellations: (snapshot.recentCancellations ?? []) as Array<{
                            date: string;
                            reason: string | null;
                        }>,
                    };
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

            const sessionOrder = convState?.pendingData?.order;

            const systemSegments = this.promptBuilder.buildSystemSegments({
                tenantName: tenantContext.tenantName,
                supervisorName: tenantContext.supervisorName,
                catalog: tenantContext.catalog,
                policy,
                profile,
                intent,
                behaviorPolicy,
                behaviorContext,
                clientName,
                pendingFlow: convState?.pendingFlow ?? null,
                flowStatus,
                flowContextPreviousFlow,
                order: isSessionOrder(sessionOrder) ? sessionOrder : null,
                burstWindow: burstWindow?.map(({ index, sender, text }) => ({
                    index,
                    sender,
                    text,
                })),
                quotedContext,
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

            const ctx: GenerationContext = {
                tenantId,
                conversationId,
                contactId,
                channel,
                intent,
                policy,
                guardPolicy,
                convState,
                redactedRecentMessages,
                systemSegments,
                temperature,
                chatMessages,
                toolsContext,
                burstWindow,
                groundingReference: this.promptBuilder.buildGroundingReference(
                    policy,
                    tenantContext.catalog,
                ),
            };
            const deadline = Date.now() + TURN_TIMEOUT_MS;

            const first = await this.runGenerationAttempt(ctx, {
                attempt: 1,
                firstToolChoice: DATA_INTENTS.includes(intent) ? 'any' : 'auto',
                deadline,
            });
            if (first.kind !== 'ungrounded') {
                return first.message;
            }

            // Autocorreção: o modelo citou dado sem respaldo. Uma nova tentativa com
            // tool obrigatória, a partir do histórico original, antes de escalar.
            const remainingMs = deadline - Date.now();
            if (first.wroteData || remainingMs < GROUNDING_RETRY_MIN_REMAINING_MS) {
                this.logGroundingRetry(ctx, 'skipped', first.ungroundedClaims);
                return this.escalateUngrounded(ctx, first.fallbackContent);
            }

            const actionTool = actionToolForClaims(first.actionClaims);
            const second = await this.runGenerationAttempt(ctx, {
                attempt: 2,
                firstToolChoice: actionTool ? { name: actionTool } : 'any',
                deadline,
                extraSystemNote: buildGroundingRetryNote(first.ungroundedClaims, actionTool),
            });
            if (second.kind === 'reply') {
                this.logGroundingRetry(ctx, 'recovered', first.ungroundedClaims);
                return second.message;
            }
            this.logGroundingRetry(ctx, 'failed', first.ungroundedClaims);
            if (second.kind === 'exit') {
                return second.message;
            }
            return this.escalateUngrounded(ctx, second.fallbackContent);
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

    /**
     * Uma tentativa de gerar a resposta do turno: loop de tools, guards e grounding.
     * Pode rodar duas vezes por turno (ver autocorreção em processMessage).
     */
    private async runGenerationAttempt(
        ctx: GenerationContext,
        opts: GenerationAttemptOptions,
    ): Promise<GenerationAttemptOutcome> {
        const {
            tenantId,
            conversationId,
            contactId,
            channel,
            intent,
            policy,
            guardPolicy,
            convState,
            redactedRecentMessages,
            temperature,
            chatMessages,
            toolsContext,
            burstWindow,
        } = ctx;
        const systemSegments: SystemSegment[] = opts.extraSystemNote
            ? [...ctx.systemSegments, { text: opts.extraSystemNote }]
            : ctx.systemSegments;

        let currentMessages: ChatMessage[] = [...chatMessages];
        let responseContent = '';
        let iterations = 0;
        let toolErrorCount = 0;
        let dataNotFoundCount = 0;
        // Sprint 3 anti-hallucination: acumula conteúdo de tool results bem-sucedidos do turno.
        // Usado pelo PostLLMGuard e FactualGroundingService para grounding factual.
        const turnToolResults: string[] = [];
        // Nomes das tools que tiveram sucesso neste turno — usado só pra claims de
        // "ação concluída" (agendei/confirmei/cancelei), que precisam de uma tool de
        // ação real rodando AGORA, não de correspondência textual (ver grounding abaixo).
        const successfulToolNames = new Set<string>();
        // Tools chamadas nesta tentativa, com ou sem sucesso: uma tool de escrita que
        // lançou exceção pode ter gravado antes de falhar, então também bloqueia refazer o turno.
        const attemptedToolNames = new Set<string>();
        // Task 7: respostas estruturadas via reply_to_message, acumuladas fora do
        // fluxo normal de tool results — codificadas no retorno final com marcador
        // ---REPLY:<wamid>--- quando presentes.
        const structuredReplies: {
            messageIndex: number;
            content: string;
            wamid: string | null;
        }[] = [];
        // Round 4 fix (I1): distingue "a rodada terminou porque a IA deu uma
        // resposta final de texto livre genuína" (break original, abaixo) de
        // "a rodada terminou porque foi só reply_to_message" (early-break do
        // Round 1). Só a primeira situação autoriza anexar responseContent —
        // caso contrário um preâmbulo incidental que a IA às vezes manda junto
        // com os tool_use calls (ex.: "Vou responder cada uma:") vazaria como
        // bolha extra, mesmo nunca tendo chegado ao cliente antes desta feature.
        let endedViaFreeTextRound = false;

        this.logger.debug(
            `[AI_PROVIDER_CALL]: Calling AI provider with ${chatMessages.length} messages and ${PRESENCIA_TOOL_DEFINITIONS.length} tools available`,
        );

        // Sprint 2 #2.10 — acumula tracking em memória; flush único pós-loop.
        // As chamadas inline de addToolUsed/incrementToolFailure (N por iteração)
        // são substituídas por trackToolUsed/trackToolFailure (sem await).
        const turnAccumulator = new TurnAccumulator();

        // Sprint 2 #2.8 — deadline global de 30s cobrindo aiProvider.chat + tool loop inteiro.
        // As variáveis acima (responseContent, iterations, toolErrorCount) são mutadas
        // dentro do IIFE via closure — sem necessidade de refatorar em método separado.
        let turnTimedOut = false;
        let timeoutOutcomeMessage: string | undefined;

        const turnLoopPromise = (async () => {
            while (iterations < MAX_TOOL_ITERATIONS) {
                iterations++;
                const toolChoice = iterations === 1 ? opts.firstToolChoice : 'auto';
                if (toolChoice !== 'auto') {
                    const forced = typeof toolChoice === 'object' ? toolChoice.name : toolChoice;
                    this.logger.debug(
                        `[TOOL_CHOICE_FORCED]: intent=${intent} attempt=${opts.attempt} tool=${forced}`,
                    );
                }
                const response = await this.aiProvider.chat({
                    messages: currentMessages,
                    tools: PRESENCIA_TOOL_DEFINITIONS,
                    systemPrompt: systemSegments,
                    temperature,
                    toolChoice,
                });
                responseContent = response.content;

                if (!response.toolCalls?.length) {
                    this.logger.debug(
                        `[AI_RESPONSE_FINAL]: AI returned final response (no tool calls needed)`,
                    );
                    endedViaFreeTextRound = true;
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
                    if (tc.name === 'reply_to_message') {
                        const parsed = replyToMessageArgsSchema.safeParse(tc.arguments);
                        const target =
                            parsed.success && burstWindow
                                ? burstWindow[parsed.data.messageIndex - 1]
                                : undefined;

                        if (parsed.success && target) {
                            // Round 4 fix (I2): antes, um target sem wamid (mensagem
                            // antiga sem metadata.externalId) simplesmente pulava o
                            // push — o tool_result ainda dizia 'ok' pra IA, que achava
                            // que tinha respondido, mas a resposta nunca ia pro
                            // structuredReplies. Se outras tool calls da mesma rodada
                            // tivessem wamid, o early-break disparava e essa resposta
                            // específica sumia sem chegar ao cliente. Agora sempre
                            // empurra (wamid null vira bloco ---NO_REPLY--- no Step 6).
                            structuredReplies.push({
                                messageIndex: parsed.data.messageIndex,
                                content: parsed.data.content,
                                wamid: target.wamid ?? null,
                            });
                            toolResults.push({
                                toolCallId: tc.id,
                                content: 'ok',
                                name: tc.name,
                            });
                            successfulToolNames.add(tc.name);
                        } else {
                            toolResults.push({
                                toolCallId: tc.id,
                                content:
                                    'Erro: messageIndex inválido ou fora do range da lista mostrada.',
                                isError: true,
                                name: tc.name,
                            });
                            toolErrorCount++;
                            turnAccumulator.trackToolFailure(tc.name);
                        }
                        turnAccumulator.trackToolUsed(tc.name);
                        continue;
                    }

                    attemptedToolNames.add(tc.name);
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

                        // Sprint 2 #2.10: acumular em memória (sem await); flush pós-loop
                        turnAccumulator.trackToolUsed(tc.name);

                        if (isError) {
                            toolErrorCount++;
                            turnAccumulator.trackToolFailure(tc.name);
                        } else {
                            // Sprint 3: acumular resultado para grounding factual pós-resposta
                            turnToolResults.push(content);
                            // Resultado com success:false ou error é resposta de negócio
                            // (falta horário, horário ocupado), não prova de ação feita.
                            if (!toolPayloadReportsFailure(content)) {
                                successfulToolNames.add(tc.name);
                            }
                            if (
                                toolResult.status === 'fallback' &&
                                (toolResult.data as any)?.status === 'fallback_data_not_found'
                            ) {
                                dataNotFoundCount++;
                            }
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

                        // Sprint 2 #2.10: acumular em memória
                        turnAccumulator.trackToolUsed(tc.name);
                        toolErrorCount++;
                        turnAccumulator.trackToolFailure(tc.name);
                    }
                }

                const allToolCallsAreReplyToMessage = response.toolCalls.every(
                    tc => tc.name === 'reply_to_message',
                );
                if (allToolCallsAreReplyToMessage && structuredReplies.length > 0) {
                    break;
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
        })(); // fecha IIFE do turn loop

        try {
            await Promise.race([
                turnLoopPromise,
                new Promise<never>((_, reject) =>
                    setTimeout(
                        () => reject(new Error('TURN_TIMEOUT')),
                        Math.max(0, opts.deadline - Date.now()),
                    ),
                ),
            ]);
        } catch (err: unknown) {
            if (err instanceof Error && err.message === 'TURN_TIMEOUT') {
                this.logger.error(
                    `[TURN_TIMEOUT]: Turn exceeded ${TURN_TIMEOUT_MS / 1000}s for conversation ${conversationId}, forcing escalation`,
                );
                const outcome = await this.escalationOrchestrator.execute({
                    trigger: 'turn_timeout',
                    tenantId,
                    conversationId,
                    contactId,
                    unknownStreak: convState?.unknownStreak ?? 0,
                    toolErrorCount,
                    dataNotFoundCount,
                    redactedRecentMessages: redactedRecentMessages.map(m =>
                        m.split(': ').slice(1).join(': '),
                    ),
                    policy,
                });
                turnTimedOut = true;
                timeoutOutcomeMessage = outcome.message ?? '';
            } else {
                throw err;
            }
        }

        if (turnTimedOut) {
            return { kind: 'exit', message: timeoutOutcomeMessage! };
        }

        // Sprint 2 #2.10 — flush único pós-loop: 1–2 round-trips ao invés de N×2
        await this.stateManager.flushTurnAccumulator(conversationId, tenantId, turnAccumulator);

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
                dataNotFoundCount,
                redactedRecentMessages: redactedRecentMessages.map(m =>
                    m.split(': ').slice(1).join(': '),
                ),
                policy,
            });
            return { kind: 'exit', message: outcome.message ?? '' };
        }

        // Check for escalation triggers after tool errors or data-not-found
        if (toolErrorCount > 0 || dataNotFoundCount > 0) {
            this.logger.warn(
                `[TOOL_ERRORS_DETECTED]: ${toolErrorCount} tool errors, ${dataNotFoundCount} data-not-found — checking escalation triggers`,
            );
            // BUG 3.1: delegado ao EscalationOrchestratorService
            const outcome = await this.escalationOrchestrator.execute({
                trigger: 'tool_error',
                tenantId,
                conversationId,
                contactId,
                unknownStreak: convState?.unknownStreak ?? 0,
                toolErrorCount,
                dataNotFoundCount,
                redactedRecentMessages: redactedRecentMessages.map(m =>
                    m.split(': ').slice(1).join(': '),
                ),
                policy,
            });
            if (outcome.escalated) {
                return { kind: 'exit', message: outcome.message ?? '' };
            }
        }

        // NOTA: não aplicamos redactPII na resposta da IA ao cliente.
        // Redação cega quebra respostas legítimas (horários, preços, IDs) e cria
        // segurança falsa. A defesa correta fica em:
        //   - redação do input do usuário antes de enviar ao LLM
        //   - sanitização de erros de tools antes de voltar ao LLM
        //   - contentPostGuard validando categorias proibidas na saída
        // Task 7: quando a IA usou reply_to_message, responseContent não reflete
        // o conteúdo final (a rodada terminou antecipadamente sem resposta livre) —
        // os guards precisam avaliar o conteúdo concatenado das respostas
        // estruturadas, sem os marcadores técnicos de citação.
        // Round 2 fix: structuredReplies e responseContent não são mutuamente
        // exclusivos — uma rodada mista (reply_to_message + outra tool na mesma
        // rodada) seguida de uma rodada de texto livre final deixa AMBOS
        // populados. Os guards precisam avaliar tudo que será mandado ao cliente.
        const guardCheckContent =
            structuredReplies.length > 0
                ? [
                      ...structuredReplies.map(r => r.content),
                      ...(responseContent ? [responseContent] : []),
                  ].join('\n\n')
                : responseContent;

        this.logger.debug(
            // Minor fix (Round 3): loga o tamanho do conteúdo efetivamente
            // avaliado pelo guard (guardCheckContent), não o de responseContent
            // isolado — divergem quando há structuredReplies.
            `[MESSAGE_VALIDATION_POST_GUARD]: Validating AI response with post-guard (${guardCheckContent.length} chars)`,
        );
        const postGuardResult = this.contentPostGuard.validateLLMResponse(
            {
                tenantId,
                channel,
                intent,
            },
            guardCheckContent,
            guardPolicy,
        );

        if (postGuardResult.ok || !postGuardResult.category) {
            // Sprint 3: PostLLMGuard — detecta revelação de IA e alucinação por padrão
            const postLlmResult = await this.postLlmGuard.validateResponse(
                guardCheckContent,
                turnToolResults,
                policy.content ?? null,
            );
            if (postLlmResult.isSanitized) {
                this.logger.warn(
                    `[HALLUCINATION_BLOCKED]: PostLLMGuard sanitizou resposta (issues=${postLlmResult.issues.join(',')})`,
                );
                const hallucinationType = postLlmResult.issues.includes('ai_reveal')
                    ? 'ai_reveal'
                    : postLlmResult.issues.includes('hallucination')
                      ? 'factual_grounding'
                      : 'forbidden_topic';
                this.llmMetrics.recordHallucinationBlocked(tenantId, hallucinationType);

                if (postLlmResult.issues.includes('hallucination')) {
                    // Alucinação factual → escalar
                    const hallucinationOutcome = await this.escalationOrchestrator.execute({
                        trigger: 'post_guard_violation',
                        tenantId,
                        conversationId,
                        contactId,
                        unknownStreak: 0,
                        toolErrorCount: 0,
                        redactedRecentMessages: [],
                        policy,
                    });
                    if (hallucinationOutcome.escalated) {
                        return { kind: 'exit', message: hallucinationOutcome.message ?? '' };
                    }
                }

                responseContent = postLlmResult.response;

                // Task 7 fix: a sanitização do PostLLMGuard opera sobre o texto
                // concatenado (guardCheckContent) sem preservar fronteiras entre
                // respostas individuais — não é seguro remapear o texto sanitizado
                // de volta pros structuredReplies. Abandona o formato de citação
                // pra essa rodada: o Step 6 cai no `return responseContent;` (já
                // sanitizado), garantindo que a sanitização nunca é ignorada.
                if (postLlmResult.isSanitized && structuredReplies.length > 0) {
                    structuredReplies.length = 0;
                }
            }

            // Round 2 fix: guardCheckContent é um const computado ANTES da
            // sanitização do PostLLMGuard — se isSanitized reatribuiu
            // responseContent (e possivelmente esvaziou structuredReplies, acima),
            // extractClaims precisa ver o conteúdo efetivo pós-sanitização, não o
            // congelado. contentPostGuard/postLlmGuard acima continuam usando
            // guardCheckContent (pré-sanitização) de propósito — são eles que
            // decidem se sanitiza, usar a própria saída deles como entrada seria
            // circular.
            const buildFinalContent = (): string => {
                if (structuredReplies.length > 0) {
                    const replyBlocks = structuredReplies
                        .map(r =>
                            r.wamid
                                ? `---REPLY:${r.wamid}---\n${escapeReplyMarkerLines(r.content)}`
                                : `---NO_REPLY---\n${escapeReplyMarkerLines(r.content)}`,
                        )
                        .join('\n');
                    return endedViaFreeTextRound && responseContent
                        ? `${replyBlocks}\n---NO_REPLY---\n${escapeReplyMarkerLines(responseContent)}`
                        : replyBlocks;
                } else {
                    return escapeReplyMarkerLines(responseContent);
                }
            };

            const groundingContent =
                structuredReplies.length > 0
                    ? [
                          ...structuredReplies.map(r => r.content),
                          ...(responseContent ? [responseContent] : []),
                      ].join('\n\n')
                    : responseContent;

            // Sprint 3: FactualGroundingService — verifica se claims na resposta têm respaldo de tools
            const claims = this.factualGrounding.extractClaims(groundingContent);
            // Uma claim também está ancorada se a própria IA já disse a mesma
            // coisa antes nesta conversa (ex.: listou preços, cliente escolhe um
            // tamanho, IA só confirma o valor — sem precisar rechamar a tool).
            // Isso não abre brecha pra hallucination "grudar": um turno com
            // grounding falho nunca persiste o texto original em Message (vira
            // ESCALATION_REPLY antes de salvar, ver bloco logo abaixo), então só
            // entra em chatMessages o que já foi validado quando dito a primeira vez.
            const priorAssistantTexts = chatMessages
                .filter(m => m.role === 'assistant')
                .map(m => m.content);
            const groundingResult = this.factualGrounding.groundResponse(
                claims,
                [...turnToolResults, ...priorAssistantTexts],
                ctx.groundingReference,
            );
            // Claims de ação concluída (agendei/confirmei/cancelei/remarquei) são
            // checadas à parte, e de propósito NUNCA aceitam respaldo de turno
            // anterior: "a IA já falou 9h antes" não prova que um agendamento foi
            // criado agora. Só a tool de ação correspondente ter rodado com sucesso
            // NESTE turno conta. Sem essa checagem separada, o respaldo cross-turno
            // acima (pensado pra preço/prazo/horário sugerido) deixava a IA afirmar
            // "Agendei às 9h" sem nunca ter chamado submit_order, só porque
            // "9h" já tinha aparecido numa sugestão anterior dela mesma.
            const actionClaims = this.factualGrounding.extractActionClaims(groundingContent);
            const actionToolSucceeded = [
                'submit_order',
                'confirm_appointment',
                'cancel_appointment',
                'reschedule_appointment',
            ].some(name => successfulToolNames.has(name));
            const actionGroundingResult = this.factualGrounding.groundActionClaims(
                actionClaims,
                actionToolSucceeded,
            );
            const isGrounded = groundingResult.grounded && actionGroundingResult.grounded;
            const allUngroundedClaims = [
                ...groundingResult.ungroundedClaims,
                ...actionGroundingResult.ungroundedClaims,
            ];
            if (!isGrounded) {
                this.logger.warn(
                    `[HALLUCINATION_GROUNDING]: Claims sem respaldo (${allUngroundedClaims.join(', ')})`,
                );
                this.llmMetrics.recordHallucinationBlocked(tenantId, 'factual_grounding');
                return {
                    kind: 'ungrounded',
                    ungroundedClaims: allUngroundedClaims,
                    actionClaims: actionGroundingResult.ungroundedClaims,
                    fallbackContent: buildFinalContent(),
                    wroteData: WRITE_TOOLS.some(name => attemptedToolNames.has(name)),
                };
            }

            // Round 2 fix: uma rodada mista (reply_to_message + outra tool)
            // seguida de uma rodada de texto livre final deixa responseContent
            // com conteúdo real (resposta à pergunta que precisou da outra
            // tool) — não é seguro descartá-lo só porque structuredReplies
            // também está populado. Anexa como bloco final.
            // Round 3 fix: o bloco extra precisa do marcador ---NO_REPLY---
            // (message-splitter.util.ts) pra não ser fundido no corpo do
            // último bloco ---REPLY:...--- pelo parser — sem isso ele saía
            // citando a pergunta errada.
            // Round 4 fix (I1): só anexa responseContent quando a rodada
            // terminou pelo break ORIGINAL (endedViaFreeTextRound) — resposta
            // final de texto livre genuína. O early-break do Round 1 (só
            // reply_to_message) nunca seta a flag, então um preâmbulo
            // incidental que a IA manda junto com os tool_use calls não vaza
            // mais como bolha extra.
            // Round 4 fix (I2): cada structuredReplies[i] pode ter wamid null
            // (mensagem citada sem metadata.externalId) — o bloco usa
            // ---NO_REPLY--- em vez de ---REPLY:<wamid>--- nesse caso,
            // preservando a resposta em vez de descartá-la silenciosamente.
            // Minor fix (Round 3 / M3): neutraliza qualquer linha de
            // r.content ou responseContent que coincida literalmente com um
            // dos marcadores técnicos, pra não corromper o parsing de
            // splitIntoResponseBubbles do lado do consumidor (ver
            // escapeReplyMarkerLines acima) — inclusive no caminho SEM
            // citação (else abaixo).
            const finalContent = buildFinalContent();

            this.logger.debug(
                // Minor fix (Round 3): loga o tamanho do conteúdo efetivamente
                // retornado (finalContent), não o de responseContent isolado —
                // divergem quando há structuredReplies.
                `[MESSAGE_GENERATION_COMPLETE]: AI response validated successfully (${finalContent.length} chars)`,
            );
            return { kind: 'reply', message: finalContent };
        }

        // Sprint 2 #2.2c: escalar ao invés de retornar refusal silencioso
        this.logger.error(
            `[MESSAGE_BLOCKED_POST_GUARD]: Response blocked by post-guard (category: ${postGuardResult.category}), escalating`,
        );
        this.llmMetrics.recordGuardBlockedResponse(
            tenantId,
            postGuardResult.category as NonNullable<typeof postGuardResult.category>,
        );

        const postGuardOutcome = await this.escalationOrchestrator.execute({
            trigger: 'post_guard_violation',
            tenantId,
            conversationId,
            contactId,
            unknownStreak: 0,
            toolErrorCount: 0,
            redactedRecentMessages: [],
            policy,
            blockedCategory: postGuardResult.category,
        });
        if (postGuardOutcome.escalated) {
            return { kind: 'exit', message: postGuardOutcome.message ?? '' };
        }
        return {
            kind: 'exit',
            message: getGuardRefusalMessage(
                postGuardResult.category as NonNullable<typeof postGuardResult.category>,
            ),
        };
    }

    private logGroundingRetry(
        ctx: GenerationContext,
        outcome: 'recovered' | 'failed' | 'skipped',
        claims: string[],
    ): void {
        this.logger.warn(
            `[GROUNDING_RETRY]: outcome=${outcome} claims=${claims.join(', ')} conversation=${ctx.conversationId}`,
        );
        this.llmMetrics.recordGroundingRetry(ctx.tenantId, outcome);
    }

    /** Escalação por grounding reprovado. Sem escalação, devolve o conteúdo da tentativa (comportamento anterior). */
    private async escalateUngrounded(
        ctx: GenerationContext,
        fallbackContent: string,
    ): Promise<string> {
        const outcome = await this.escalationOrchestrator.execute({
            trigger: 'hallucination_detected',
            tenantId: ctx.tenantId,
            conversationId: ctx.conversationId,
            contactId: ctx.contactId,
            unknownStreak: 0,
            toolErrorCount: 0,
            redactedRecentMessages: [],
            policy: ctx.policy,
        });
        return outcome.escalated ? (outcome.message ?? '') : fallbackContent;
    }

    /**
     * Dentro de um agendamento novo (fluxo BOOKING), o classificador às vezes lê
     * "preciso que seja à tarde" como `reschedule`. Remarcar só faz sentido com um
     * agendamento futuro do contato; sem ele, é ajuste do agendamento em andamento.
     */
    private async adjustIntentForActiveFlow(
        intent: Intent,
        pendingFlow: string | null,
        contactId: string | undefined,
    ): Promise<Intent> {
        if (intent !== 'reschedule' || pendingFlow !== 'BOOKING') {
            return intent;
        }
        const futureAppointments = contactId
            ? await this.prisma.appointment.count({
                  where: {
                      contactId,
                      status: { in: ['pending', 'confirmed'] },
                      dateTime: { gt: agendaNow() },
                  },
              })
            : 0;
        if (futureAppointments > 0) {
            return intent;
        }
        this.logger.debug(
            `[INTENT_ADJUSTED]: reschedule -> booking (fluxo BOOKING sem agendamento futuro)`,
        );
        return 'booking';
    }

    private async updateConversationState(
        conversationId: string,
        tenantId: string,
        intent: Intent,
        currentState: { pendingFlow: string | null; unknownStreak: number } | null,
    ): Promise<{ unknownStreak: number }> {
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

        return { unknownStreak };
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
