import { Module, OnModuleInit } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { PrismaModule } from '@/shared/infrastructure/persistence/prisma.module';
import { AgendaPersistenceModule } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import { AuthModule } from '@/shared/presentation/auth/auth.module';
import { GuardLoggingInterceptor } from './infrastructure/interceptors/guard-logging.interceptor';
import { PatternMatcherHelper } from './domain/guards/pattern-matcher.helper';
import { AIDetectionPatterns } from './domain/guards/ai-detection.patterns';
import { AvailabilityModule } from '@/shared/application/availability/availability.module';
import { MediaModule } from '@/shared/application/media/media.module';
import {
    GetPresenciaLevelService,
    GET_PRESENCIA_LEVEL_PORT,
} from './application/entitlement/get-presencia-level.service';
import { PersonalityResolverService } from './application/personality/personality-resolver.service';
import { EnsureDefaultAssistantProfileService } from './application/personality/ensure-default-assistant-profile.service';
import { ProfileStrategyFactory } from './application/personality/profile-strategy.factory';
import { TenantProvisionedListener } from './application/personality/tenant-provisioned.listener';
import { AIIntentStrategy } from './application/intent/ai-intent.strategy';
import { IntentDetectorService } from './application/intent/intent-detector.service';
import { ToolsRegistryService } from './application/tools/tools-registry.service';
import { LIST_APPOINTMENTS_FOR_TENANT_PORT } from './infrastructure/tools/basics-tools.provider';
import { PresenciaService } from './application/presencia.service';
import { OuvidoriaIngestBridgeService } from './application/ouvidoria/ouvidoria-ingest-bridge.service';
import { ChannelProviderRegistry } from './application/channel-provider.registry';
import { DomainEventEmitterService } from './application/events/domain-event-emitter.service';
import { DomainEventPersistenceListener } from './application/events/domain-event-persistence.listener';
import { ContactLifecycleListener } from './application/events/contact-lifecycle.listener';
import { AutomationActivityListener } from './application/events/automation-activity.listener';
import { FlowCompletedListener } from './application/events/flow-completed.listener';
import { ScoreCalculatorService } from './application/behavioral/score-calculator.service';
import { BehaviorSnapshotListener } from './application/behavioral/snapshot-updater.service';
import { TriggerEvaluationListener } from './application/proactive/trigger-evaluator.service';
import { TriggerExecutorService } from './application/proactive/trigger-executor.service';
import { OutboundOrchestratorService } from './application/proactive/outbound-orchestrator.service';
import { ReengageScannerService } from './application/proactive/reengage-scanner.service';
import { FrequencyControlService } from './application/notifications/frequency-control.service';
import { TemplateResolverService } from './application/notifications/template-resolver.service';
import { NotificationDeliveryService } from './application/notifications/notification-delivery.service';
import { MetricsService } from './application/observability/metrics.service';
import { LlmSecurityMetricsService } from './application/observability/llm-security-metrics.service';
import { GuardPolicyService } from './application/guards/guard-policy.service';
import { ContentGuardService } from './application/guards/content-guard.service';
import { ContentPostGuardService } from './application/guards/content-post-guard.service';
import { PostLLMGuard } from './domain/guards/post-llm.guard';
import { FactualGroundingService } from './application/guards/factual-grounding.service';
import { MetricsController } from './presentation/metrics.controller';
import { ConversationPrismaRepository } from './infrastructure/persistence/conversation.prisma.repository';
import { MessagePrismaRepository } from './infrastructure/persistence/message.prisma.repository';
import { ConversationStatePrismaRepository } from './infrastructure/persistence/conversation-state.prisma.repository';
import { GetPresenciaLevelPrismaAdapter } from './infrastructure/persistence/entitlement.prisma.adapter';
import { ListAppointmentsPrismaAdapter } from './infrastructure/persistence/list-appointments.prisma.adapter';
import { OpenAIProvider } from './infrastructure/ai/openai.provider';
import { ClaudeProvider } from './infrastructure/ai/claude.provider';
import { WhatsAppChannelProvider } from './infrastructure/channels/whatsapp/whatsapp-channel.provider';
import { WhatsAppConnectionPrismaRepository } from './infrastructure/persistence/whatsapp-connection.prisma.repository';
import { TenantIsolationGuard } from '@/shared/infrastructure/auth/tenant-isolation.guard';
import { TenantEntitlementGuard } from '@/shared/infrastructure/auth/tenant-entitlement.guard';
import { ProfessionalGuard } from '@/shared/infrastructure/auth/professional.guard';
import { PlatformAccessGuard } from '@/shared/infrastructure/auth/platform-access.guard';
import { WhatsappWebhookController } from './presentation/whatsapp-webhook.controller';
import { FacebookMetaWebhookController } from './presentation/facebook-meta-webhook.controller';
import { ChatController } from './presentation/chat.controller';
import { AssistantController } from './presentation/assistant.controller';
import { WhatsappConnectionsController } from './presentation/whatsapp-connections.controller';
import { WhatsappEvolutionWebhookController } from './presentation/whatsapp-evolution-webhook.controller';
import { WhatsAppTemplatesController } from './presentation/whatsapp-templates.controller';
import { PresenciaWebSocketGateway } from './presentation/websocket.gateway';
import { AssistantProfileService } from './application/assistant/assistant-profile.service';
import { WhatsAppConnectionsService } from './application/whatsapp-connections.service';
import { WhatsAppDashboardStatsService } from './application/whatsapp-dashboard-stats.service';
import { MetaWhatsAppClient } from './infrastructure/channels/whatsapp/meta-whatsapp.client';
import { MetaWhatsAppTransport } from './infrastructure/channels/whatsapp/meta-whatsapp.transport';
import { WhatsAppTransportFactory } from './application/whatsapp-transport.factory';
import { WhatsAppInboundMessageService } from './application/whatsapp-inbound-message.service';
import { EvolutionWhatsAppClient } from './infrastructure/channels/whatsapp/evolution-whatsapp.client';
import { EvolutionWhatsAppTransport } from './infrastructure/channels/whatsapp/evolution-whatsapp.transport';
import { WhatsAppActivationService } from './application/whatsapp-activation.service';
import { WhatsAppEvolutionActivationService } from './application/whatsapp-evolution-activation.service';
import { WhatsAppHealthSnapshotCronService } from './application/whatsapp-health-snapshot.cron';
import { EncryptionService } from '@/shared/infrastructure/crypto/encryption.service';
import { FacebookComplianceService } from './application/facebook-compliance.service';
import { GoogleCalendarWebhookController } from '@/integrations/google/google-calendar-webhook.controller';
import { GoogleOAuthService } from '@/integrations/google/google-oauth.service';
import { GoogleCalendarService } from '@/integrations/google/google-calendar.service';
import { GoogleCalendarSyncListener } from '@/integrations/google/google-calendar-sync.listener';
import { AppointmentNotificationService } from '@/shared/application/notifications/appointment-notification.service';
import { PresenciaPoliciesService } from './application/presencia-policies.service';
import { PresenciaEscalationDetectorService } from './application/presencia-escalation.detector.service';
import { PresenciaEscalationNotificationService } from './application/presencia-escalation-notification.service';
import { EscalationAdminService } from './application/escalation-admin.service';
import { EscalationAdminController } from './presentation/escalation-admin.controller';
import { PolicyAdminController } from './presentation/policy-admin.controller';
import { BasicsToolsProvider } from './infrastructure/tools/basics-tools.provider';
import { AdvancedToolsProvider } from './infrastructure/tools/advanced-tools.provider';
import { OrderToolsProvider } from './infrastructure/tools/order-tools.provider';
import { FallbackStrategiesService } from './application/fallback-strategies.service';
import { PresenciaToolsExecutorService } from './application/presencia-tools-executor.service';
import { ConversationStateManagerService } from './application/conversation-state-manager.service';
import {
    PatternMatchingService,
    TextRedactionService,
    DomainEventMapperService,
    ToolExecutionErrorConverterService,
} from './application/helpers';
import { PresenciaSecurityService } from './application/presencia-security.service';
import { PresenciaHistoryService } from './application/presencia-history.service';
import { PresenciaPromptBuilderService } from './application/presencia-prompt.builder.service';
import { TenantContextService } from './application/tenant-context.service';
import { MetaSignatureGuard } from './presentation/guards/meta-signature.guard';
import { EscalationOrchestratorService } from './application/escalation/escalation-orchestrator.service';
import { StateCleanupCronService } from './application/proactive/state-cleanup.cron';
import { WhatsAppTokenExpiredListener } from './application/events/whatsapp-token-expired.listener';
import { RedisCacheModule } from '@/shared/infrastructure/cache/redis-cache.module';
import { WhatsAppWindowService } from './application/whatsapp-window.service';

const CONVERSATION_REPOSITORY = Symbol('IConversationRepository');
const MESSAGE_REPOSITORY = Symbol('IMessageRepository');
const WHATSAPP_CONNECTION_REPOSITORY = Symbol('IWhatsAppConnectionRepository');
const CONVERSATION_STATE_REPOSITORY = Symbol('IConversationStateRepository');

@Module({
    imports: [
        ConfigModule,
        EventEmitterModule.forRoot(),
        ScheduleModule.forRoot(),
        PrismaModule,
        AgendaPersistenceModule,
        AuthModule,
        AvailabilityModule,
        RedisCacheModule,
        MediaModule,
    ],
    controllers: [
        WhatsappWebhookController,
        FacebookMetaWebhookController,
        ChatController,
        AssistantController,
        WhatsappConnectionsController,
        WhatsappEvolutionWebhookController,
        WhatsAppTemplatesController,
        MetricsController,
        GoogleCalendarWebhookController,
        EscalationAdminController,
        PolicyAdminController,
    ],
    providers: [
        // ========== HELPERS REUTILIZÁVEIS ==========
        PatternMatchingService,
        TextRedactionService,
        DomainEventMapperService,
        ToolExecutionErrorConverterService,

        // Guard utilities (shared across guards)
        PatternMatcherHelper,
        AIDetectionPatterns,
        {
            provide: APP_INTERCEPTOR,
            useClass: GuardLoggingInterceptor,
        },
        GetPresenciaLevelService,
        {
            provide: GET_PRESENCIA_LEVEL_PORT,
            useClass: GetPresenciaLevelPrismaAdapter,
        },
        PersonalityResolverService,
        EnsureDefaultAssistantProfileService,
        ProfileStrategyFactory,
        TenantProvisionedListener,
        AIIntentStrategy,
        {
            provide: 'IIntentStrategy',
            useExisting: AIIntentStrategy,
        },
        IntentDetectorService,
        {
            provide: 'IConversationalAiProvider',
            useFactory: (config: ConfigService) => {
                const provider = config.get<string>('AI_PROVIDER') ?? 'openai';
                if (provider === 'anthropic') {
                    return new ClaudeProvider(config);
                }
                return new OpenAIProvider(config);
            },
            inject: [ConfigService],
        },
        ToolsRegistryService,
        {
            provide: LIST_APPOINTMENTS_FOR_TENANT_PORT,
            useClass: ListAppointmentsPrismaAdapter,
        },
        {
            provide: CONVERSATION_REPOSITORY,
            useClass: ConversationPrismaRepository,
        },
        {
            provide: 'IConversationRepository',
            useExisting: CONVERSATION_REPOSITORY,
        },
        {
            provide: MESSAGE_REPOSITORY,
            useClass: MessagePrismaRepository,
        },
        {
            provide: 'IMessageRepository',
            useExisting: MESSAGE_REPOSITORY,
        },
        {
            provide: WHATSAPP_CONNECTION_REPOSITORY,
            useClass: WhatsAppConnectionPrismaRepository,
        },
        {
            provide: 'IWhatsAppConnectionRepository',
            useExisting: WHATSAPP_CONNECTION_REPOSITORY,
        },
        {
            provide: CONVERSATION_STATE_REPOSITORY,
            useClass: ConversationStatePrismaRepository,
        },
        {
            provide: 'IConversationStateRepository',
            useExisting: CONVERSATION_STATE_REPOSITORY,
        },
        WhatsAppConnectionsService,
        WhatsAppDashboardStatsService,
        EncryptionService,
        MetaWhatsAppClient,
        MetaWhatsAppTransport,
        WhatsAppTransportFactory,
        WhatsAppInboundMessageService,
        WhatsAppActivationService,
        EvolutionWhatsAppClient,
        EvolutionWhatsAppTransport,
        WhatsAppEvolutionActivationService,
        FacebookComplianceService,
        ChannelProviderRegistry,
        WhatsAppChannelProvider,
        OuvidoriaIngestBridgeService,
        PresenciaService,
        PresenciaPromptBuilderService,
        TenantContextService,
        PresenciaWebSocketGateway,
        AssistantProfileService,
        DomainEventEmitterService,
        AppointmentNotificationService,
        DomainEventPersistenceListener,
        ContactLifecycleListener,
        AutomationActivityListener,
        FlowCompletedListener,
        ScoreCalculatorService,
        BehaviorSnapshotListener,
        TriggerEvaluationListener,
        TriggerExecutorService,
        OutboundOrchestratorService,
        ReengageScannerService,
        FrequencyControlService,
        TemplateResolverService,
        NotificationDeliveryService,
        MetricsService,
        GoogleOAuthService,
        GoogleCalendarService,
        GoogleCalendarSyncListener,
        TenantIsolationGuard,
        TenantEntitlementGuard,
        ProfessionalGuard,
        PlatformAccessGuard,
        LlmSecurityMetricsService,
        GuardPolicyService,
        ContentGuardService,
        ContentPostGuardService,
        PostLLMGuard,
        FactualGroundingService,
        PresenciaPoliciesService,
        PresenciaEscalationDetectorService,
        PresenciaEscalationNotificationService,
        EscalationAdminService,
        BasicsToolsProvider,
        AdvancedToolsProvider,
        OrderToolsProvider,
        FallbackStrategiesService,
        PresenciaToolsExecutorService,
        ConversationStateManagerService,
        PresenciaSecurityService,
        PresenciaHistoryService,
        MetaSignatureGuard,
        EscalationOrchestratorService,
        StateCleanupCronService,
        WhatsAppHealthSnapshotCronService,
        WhatsAppTokenExpiredListener,
        WhatsAppWindowService,
    ],
    exports: [
        PresenciaService,
        ChannelProviderRegistry,
        PresenciaWebSocketGateway,
        DomainEventEmitterService,
        EnsureDefaultAssistantProfileService,
    ],
})
export class PresenciaModule implements OnModuleInit {
    constructor(
        private readonly channelRegistry: ChannelProviderRegistry,
        private readonly whatsappProvider: WhatsAppChannelProvider,
    ) {}

    onModuleInit(): void {
        this.channelRegistry.register(this.whatsappProvider);
    }
}
