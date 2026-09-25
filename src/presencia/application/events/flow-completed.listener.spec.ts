import { FlowCompletedListener } from './flow-completed.listener';
import type { IDomainEvent } from '../../domain/domain-event.types';
import { ConversationStateManagerService } from '../conversation-state-manager.service';
import type { IConversationStateRepository } from '../../domain/conversation-state.types';

describe('FlowCompletedListener', () => {
    let stateManager: { clearPendingFlow: ReturnType<typeof vi.fn> };
    let listener: FlowCompletedListener;

    function event(overrides: Partial<IDomainEvent>): IDomainEvent {
        return {
            type: 'FLOW_COMPLETED',
            tenantId: 'tenant_1',
            conversationId: 'conv_1',
            contactId: 'contact_1',
            occurredAt: new Date('2026-09-25T15:00:00.000Z'),
            payload: { flow: 'BOOKING' },
            source: 'PRESENCIA',
            ...overrides,
        };
    }

    beforeEach(() => {
        stateManager = { clearPendingFlow: vi.fn().mockResolvedValue(undefined) };
        listener = new FlowCompletedListener(stateManager as never);
    });

    it('limpa o pendingFlow da conversa quando o fluxo termina', async () => {
        await listener.handle(event({}));

        expect(stateManager.clearPendingFlow).toHaveBeenCalledWith('conv_1', 'tenant_1', 'BOOKING');
    });

    it('ignora eventos de outros tipos', async () => {
        await listener.handle(event({ type: 'APPOINTMENT_CREATED' }));

        expect(stateManager.clearPendingFlow).not.toHaveBeenCalled();
    });

    it('ignora FLOW_COMPLETED sem conversationId', async () => {
        await listener.handle(event({ conversationId: undefined }));

        expect(stateManager.clearPendingFlow).not.toHaveBeenCalled();
    });
});

describe('FlowCompletedListener: não apaga um pendingFlow mais novo (integração com o manager real)', () => {
    function event(overrides: Partial<IDomainEvent>): IDomainEvent {
        return {
            type: 'FLOW_COMPLETED',
            tenantId: 'tenant_1',
            conversationId: 'conv_1',
            contactId: 'contact_1',
            occurredAt: new Date('2026-09-25T15:00:00.000Z'),
            payload: { flow: 'BOOKING' },
            source: 'PRESENCIA',
            ...overrides,
        };
    }

    function makeRepo(pendingFlow: 'BOOKING' | 'RESCHEDULE' | 'CANCEL' | null) {
        const state = {
            id: 'state-1',
            conversationId: 'conv_1',
            tenantId: 'tenant_1',
            lastIntent: null,
            pendingFlow,
            pendingData: null,
            unknownStreak: 0,
            createdAt: new Date(),
            updatedAt: new Date(),
        };
        const repo: IConversationStateRepository = {
            findByConversationId: vi.fn().mockResolvedValue(state),
            upsert: vi.fn().mockResolvedValue(state),
            incrementToolFailure: vi.fn(),
            incrementToolFailureBy: vi.fn(),
            deleteOlderThan: vi.fn(),
            setPendingDataKey: vi.fn(),
            removePendingDataKey: vi.fn(),
        };
        return repo;
    }

    it('um FLOW_COMPLETED atrasado de BOOKING não apaga um pendingFlow de RESCHEDULE já iniciado', async () => {
        const repo = makeRepo('RESCHEDULE');
        const listener = new FlowCompletedListener(new ConversationStateManagerService(repo));

        await listener.handle(event({ payload: { flow: 'BOOKING' } }));

        expect(repo.upsert).not.toHaveBeenCalled();
    });

    it('um FLOW_COMPLETED do fluxo que de fato está pendente limpa normalmente', async () => {
        const repo = makeRepo('BOOKING');
        const listener = new FlowCompletedListener(new ConversationStateManagerService(repo));

        await listener.handle(event({ payload: { flow: 'BOOKING' } }));

        expect(repo.upsert).toHaveBeenCalledWith('conv_1', 'tenant_1', { pendingFlow: null });
    });
});
