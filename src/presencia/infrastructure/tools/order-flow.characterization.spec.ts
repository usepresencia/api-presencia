import { OrderToolsProvider } from './order-tools.provider';
import { ConversationStateManagerService } from '../../application/conversation-state-manager.service';
import type { IConversationStateRepository } from '../../domain/conversation-state.types';

/**
 * Caso de produção de 2026-09-24/25 (Lavanderia Sol): o cliente pediu coleta e
 * lavagem, a conversa foi escalada e retomada, e só a coleta foi agendada (R$ 10
 * gravados, R$ 50 prometidos). Com a ordem na sessão, os dois itens sobrevivem.
 */
function memoryStateRepo(): IConversationStateRepository {
    let state: {
        id: string;
        conversationId: string;
        tenantId: string;
        lastIntent: string | null;
        pendingFlow: null;
        pendingData: Record<string, unknown> | null;
        unknownStreak: number;
        createdAt: Date;
        updatedAt: Date;
    } | null = null;
    const ensure = (conversationId: string, tenantId: string) => {
        state ??= {
            id: 's1',
            conversationId,
            tenantId,
            lastIntent: null,
            pendingFlow: null,
            pendingData: null,
            unknownStreak: 0,
            createdAt: new Date(),
            updatedAt: new Date(),
        };
        return state;
    };
    return {
        findByConversationId: async () => state as never,
        upsert: async (conversationId, tenantId, data) => {
            state = { ...ensure(conversationId, tenantId), ...(data as object) } as never;
            return state as never;
        },
        incrementToolFailure: async () => undefined,
        incrementToolFailureBy: async () => undefined,
        deleteOlderThan: async () => 0,
        setPendingDataKey: async (conversationId, tenantId, key, value) => {
            const s = ensure(conversationId, tenantId);
            state = { ...s, pendingData: { ...(s.pendingData ?? {}), [key]: value } };
        },
        removePendingDataKey: async (_conversationId, key) => {
            if (!state?.pendingData) return;
            const { [key]: _removed, ...rest } = state.pendingData;
            state = { ...state, pendingData: rest };
        },
    };
}

it('coleta + lavagem com escalação no meio vira um agendamento de 2 itens e R$ 50', async () => {
    const stateManager = new ConversationStateManagerService(memoryStateRepo());
    const appointmentRepo = { save: vi.fn().mockResolvedValue('appt_1') };
    const provider = new OrderToolsProvider(
        {
            findManyByTenantId: vi.fn().mockResolvedValue([
                {
                    id: 's-coleta',
                    name: 'Coleta ou entrega',
                    durationMinutes: 15,
                    occupiesSchedule: true,
                    professionalProfileId: 'p1',
                    getPriceValue: () => 10,
                },
                {
                    id: 's-lavagem',
                    name: 'Lavagem de Edredom Casal',
                    durationMinutes: 2880,
                    occupiesSchedule: false,
                    professionalProfileId: 'p1',
                    getPriceValue: () => 40,
                },
            ]),
        } as never,
        { findById: vi.fn().mockResolvedValue({ displayName: 'Lavanderia Sol' }) } as never,
        appointmentRepo as never,
        {
            getAvailableSlots: vi
                .fn()
                .mockResolvedValue({
                    standardStarts: [],
                    quickFitStarts: ['2099-09-29T15:00:00.000Z'],
                }),
        } as never,
        stateManager,
        { emit: vi.fn() } as never,
    );
    const context = { tenantId: 't1', contactId: 'c1', conversationId: 'conv-1' };

    await provider.addOrderItem({ serviceId: 's-coleta' }, context);
    await provider.addOrderItem({ serviceId: 's-lavagem' }, context);
    await provider.setOrderDetails({ address: 'Guimarães Rosa, 598, Jardim Europa' }, context);

    // Escalação e retomada, como em produção.
    await stateManager.markEscalated('conv-1', 't1', 'data_not_found');
    await stateManager.clearState('conv-1', 't1');

    await provider.setOrderDetails({ dateTime: '2099-09-29T15:00:00Z' }, context);
    const result = JSON.parse(await provider.submitOrder(context));

    expect(result.success).toBe(true);
    const entity = appointmentRepo.save.mock.calls[0][0];
    expect(entity.items.map((i: { nameSnapshot: string }) => i.nameSnapshot)).toEqual([
        'Coleta ou entrega',
        'Lavagem de Edredom Casal',
    ]);
    expect(entity.totalPrice.getValue()).toBe(50);
    expect(entity.serviceDurationSnapshot).toBe(15);
});
