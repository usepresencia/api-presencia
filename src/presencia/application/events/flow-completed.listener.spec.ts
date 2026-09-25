import { FlowCompletedListener } from './flow-completed.listener';
import type { IDomainEvent } from '../../domain/domain-event.types';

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

        expect(stateManager.clearPendingFlow).toHaveBeenCalledWith('conv_1', 'tenant_1');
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
