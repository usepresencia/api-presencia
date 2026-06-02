import { Module, OnModuleInit } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { ScheduleModule } from '@nestjs/schedule';
import { PrismaModule } from '@/shared/infrastructure/persistence/prisma.module';
import { AgendaPersistenceModule } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import { AuthModule } from '@/shared/presentation/auth/auth.module';
import { AvailabilityModule } from '@/shared/application/availability/availability.module';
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
import {
    ToolsRegistryService,
    LIST_APPOINTMENTS_FOR_TENANT_PORT,
} from './application/tools/tools-registry.service';
import { PresenciaService } from './application/presencia.service';
import { ChannelProviderRegistry } from './application/channel-provider.registry';
import { DomainEventEmitterService } from './application/events/domain-event-emitter.service';
import { DomainEventPersistenceListener } from './application/events/domain-event-persistence.listener';
import { ContactLifecycleListener } from './application/events/contact-lifecycle.listener';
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
import { MetricsController } from './presentation/metrics.controller';
import { ConversationPrismaRepository } from './infrastructure/persistence/conversation.prisma.repository';
import { MessagePrismaRepository } from './infrastructure/persistence/message.prisma.repository';
import { ConversationStatePrismaRepository } from './infrastructure/persistence/conversation-state.prisma.repository';
import { GetPresenciaLevelPrismaAdapter } from './infrastructure/persistence/entitlement.prisma.adapter';
import { ListAppointmentsPrismaAdapter } from './infrastructure/persistence/list-appointments.prisma.adapter';
import { OpenAIProvider } from './infrastructure/ai/openai.provider';
import { WhatsAppChannelProvider } from './infrastructure/channels/whatsapp/whatsapp-channel.provider';
import { WhatsAppConnectionPrismaRepository } from './infrastructure/persistence/whatsapp-connection.prisma.repository';
import { TenantIsolationGuard } from '@/shared/infrastructure/auth/tenant-isolation.guard';
import { TenantEntitlementGuard } from '@/shared/infrastructure/auth/tenant-entitlement.guard';
import { ProfessionalGuard } from '@/shared/infrastructure/auth/professional.guard';
import { WhatsappWebhookController } from './presentation/whatsapp-webhook.controller';
import { FacebookMetaWebhookController } from './presentation/facebook-meta-webhook.controller';
import { ChatController } from './presentation/chat.controller';
import { AssistantController } from './presentation/assistant.controller';
import { WhatsappConnectionsController } from './presentation/whatsapp-connections.controller';
import { PresenciaWebSocketGateway } from './presentation/websocket.gateway';
import { AssistantProfileService } from './application/assistant/assistant-profile.service';
import { WhatsAppConnectionsService } from './application/whatsapp-connections.service';
import { FacebookComplianceService } from './application/facebook-compliance.service';
import { GoogleCalendarWebhookController } from '@/integrations/google/google-calendar-webhook.controller';
import { GoogleOAuthService } from '@/integrations/google/google-oauth.service';
import { GoogleCalendarService } from '@/integrations/google/google-calendar.service';
import { GoogleCalendarSyncListener } from '@/integrations/google/google-calendar-sync.listener';
import { AppointmentNotificationService } from '@/shared/application/notifications/appointment-notification.service';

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
    ],
    controllers: [
        WhatsappWebhookController,
        FacebookMetaWebhookController,
        ChatController,
        AssistantController,
        WhatsappConnectionsController,
        MetricsController,
        GoogleCalendarWebhookController,
    ],
    providers: [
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
            useClass: OpenAIProvider,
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
        FacebookComplianceService,
        ChannelProviderRegistry,
        WhatsAppChannelProvider,
        PresenciaService,
        PresenciaWebSocketGateway,
        AssistantProfileService,
        DomainEventEmitterService,
        AppointmentNotificationService,
        DomainEventPersistenceListener,
        ContactLifecycleListener,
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
        LlmSecurityMetricsService,
        GuardPolicyService,
        ContentGuardService,
        ContentPostGuardService,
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
