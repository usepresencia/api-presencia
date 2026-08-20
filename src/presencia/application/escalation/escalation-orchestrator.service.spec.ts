import { EscalationOrchestratorService } from './escalation-orchestrator.service';
import type { EscalationTriggerInput } from './escalation-orchestrator.service';
import type { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import type { IConversationRepository } from '@/presencia/domain/conversation.repository.interface';
import type { PresenciaEscalationDetectorService } from '../presencia-escalation.detector.service';
import type { PresenciaEscalationNotificationService } from '../presencia-escalation-notification.service';
import type { ConversationStateManagerService } from '../conversation-state-manager.service';
import type { PresenciaWebSocketGateway } from '@/presencia/presentation/websocket.gateway';
import type { TenantPolicyWithRelations } from '@/presencia/domain/presencia-policy.types';

function makeService() {
    const escalationLogCreate = vi.fn().mockResolvedValue({ id: 'real-log-id-123' });
    const prisma = {
        contact: {
            findUnique: vi.fn().mockResolvedValue({ name: 'Cliente', phoneE164: '+5511999999999' }),
        },
        escalationLog: { create: escalationLogCreate },
    } as unknown as PrismaService;

    const conversationRepo = {
        updatePresenciaEnabled: vi.fn().mockResolvedValue(undefined),
    } as unknown as IConversationRepository;

    const escalationDetector = {
        detectAndEscalate: vi.fn().mockResolvedValue({ detected: false }),
    } as unknown as PresenciaEscalationDetectorService;

    const notifyAdmin = vi.fn().mockResolvedValue(undefined);
    const escalationNotification = {
        notifyAdmin,
    } as unknown as PresenciaEscalationNotificationService;

    const stateManager = {
        markEscalated: vi.fn().mockResolvedValue(undefined),
    } as unknown as ConversationStateManagerService;

    const wsGateway = {
        emitPresenciaStatusChange: vi.fn(),
    } as unknown as PresenciaWebSocketGateway;

    const service = new EscalationOrchestratorService(
        prisma,
        conversationRepo,
        escalationDetector,
        escalationNotification,
        stateManager,
        wsGateway,
    );

    return { service, escalationLogCreate, notifyAdmin, conversationRepo };
}

const BASE_INPUT: Omit<EscalationTriggerInput, 'trigger'> = {
    tenantId: 't1',
    conversationId: 'conv-1',
    contactId: 'contact-1',
    unknownStreak: 0,
    toolErrorCount: 0,
    redactedRecentMessages: [],
    policy: {} as TenantPolicyWithRelations,
};

describe('EscalationOrchestratorService — triggers forçados', () => {
    // Antes do fix, esses 4 triggers passavam um escalationLogId em string fixa
    // ('fallback', 'post-guard', 'hallucination', 'turn-timeout') para
    // notifyAdmin, que tentava fazer UPDATE numa EscalationLog com esse id —
    // sempre inexistente — e lançava. A conversa ficava com presenciaEnabled
    // travado em false, sem nenhuma EscalationLog real para resolver.
    const cases: Array<{
        trigger: EscalationTriggerInput['trigger'];
        extra?: Partial<EscalationTriggerInput>;
    }> = [
        { trigger: 'post_guard_violation', extra: { blockedCategory: 'legal' } },
        { trigger: 'hallucination_detected' },
        { trigger: 'turn_timeout' },
        { trigger: 'tool_loop_exhausted' },
    ];

    it.each(cases)(
        '$trigger cria uma EscalationLog real e usa o id real no notifyAdmin',
        async ({ trigger, extra }) => {
            const { service, escalationLogCreate, notifyAdmin, conversationRepo } = makeService();

            const result = await service.execute({ ...BASE_INPUT, trigger, ...extra });

            expect(result.escalated).toBe(true);
            expect(escalationLogCreate).toHaveBeenCalledTimes(1);
            expect(escalationLogCreate).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({ tenantId: 't1', conversationId: 'conv-1' }),
                }),
            );

            const notifyCall = notifyAdmin.mock.calls[0][0];
            expect(notifyCall.escalationLogId).toBe('real-log-id-123');
            expect(notifyCall.escalationLogId).not.toBe('fallback');
            expect(notifyCall.escalationLogId).not.toBe('post-guard');
            expect(notifyCall.escalationLogId).not.toBe('hallucination');
            expect(notifyCall.escalationLogId).not.toBe('turn-timeout');

            expect(conversationRepo.updatePresenciaEnabled).toHaveBeenCalledWith('conv-1', false);
        },
    );
});
