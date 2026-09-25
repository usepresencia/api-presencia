import { ConversationStateManagerService } from './conversation-state-manager.service';
import { TurnAccumulator } from './turn-accumulator';
import type { IConversationStateRepository } from '../domain/conversation-state.types';
import { emptyOrder } from '../domain/session-order';

const makeState = (overrides: Record<string, unknown> = {}) => ({
    id: 'state-1',
    conversationId: 'conv-1',
    tenantId: 'tenant-1',
    lastIntent: null,
    pendingFlow: null,
    pendingData: null,
    unknownStreak: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
});

const makeRepo = (
    overrides: Partial<IConversationStateRepository> = {},
): IConversationStateRepository => ({
    findByConversationId: vi.fn().mockResolvedValue(makeState()),
    upsert: vi.fn().mockResolvedValue(makeState()),
    incrementToolFailure: vi.fn().mockResolvedValue(undefined),
    incrementToolFailureBy: vi.fn().mockResolvedValue(undefined),
    deleteOlderThan: vi.fn().mockResolvedValue(0),
    setPendingDataKey: vi.fn().mockResolvedValue(undefined),
    removePendingDataKey: vi.fn().mockResolvedValue(undefined),
    ...overrides,
});

describe('ConversationStateManagerService', () => {
    describe('incrementToolFailure', () => {
        it('delegates to repo.incrementToolFailure sem fazer read prévio (atomic)', async () => {
            const repo = makeRepo();
            const service = new ConversationStateManagerService(repo);

            await service.incrementToolFailure('conv-1', 'tenant-1', 'list_appointments');

            // Deve chamar o método atômico do repositório
            expect(repo.incrementToolFailure).toHaveBeenCalledOnce();
            expect(repo.incrementToolFailure).toHaveBeenCalledWith('conv-1', 'list_appointments');

            // NÃO deve ter feito um read antes (race condition eliminada)
            expect(repo.findByConversationId).not.toHaveBeenCalled();

            // NÃO deve ter chamado upsert (não há write separado)
            expect(repo.upsert).not.toHaveBeenCalled();
        });

        it('não propaga erro — swallows e loga', async () => {
            const repo = makeRepo({
                incrementToolFailure: vi.fn().mockRejectedValue(new Error('db timeout')),
            });
            const service = new ConversationStateManagerService(repo);

            // Não deve lançar
            await expect(
                service.incrementToolFailure('conv-1', 'tenant-1', 'create_appointment'),
            ).resolves.toBeUndefined();
        });

        it('passa toolName corretamente ao repo', async () => {
            const repo = makeRepo();
            const service = new ConversationStateManagerService(repo);

            await service.incrementToolFailure('conv-abc', 'tenant-x', 'cancel_appointment');

            expect(repo.incrementToolFailure).toHaveBeenCalledWith(
                'conv-abc',
                'cancel_appointment',
            );
        });
    });

    describe('addToolUsed', () => {
        it('adiciona ferramenta às toolsUsed quando estado existe', async () => {
            const existingState = makeState({
                pendingData: { toolsUsed: ['old_tool'] },
            });
            const repo = makeRepo({
                findByConversationId: vi.fn().mockResolvedValue(existingState),
            });
            const service = new ConversationStateManagerService(repo);

            await service.addToolUsed('conv-1', 'tenant-1', 'new_tool');

            expect(repo.upsert).toHaveBeenCalledWith(
                'conv-1',
                'tenant-1',
                expect.objectContaining({
                    pendingData: expect.objectContaining({
                        toolsUsed: expect.arrayContaining(['new_tool', 'old_tool']),
                    }),
                }),
            );
        });

        it('é no-op quando estado não existe', async () => {
            const repo = makeRepo({
                findByConversationId: vi.fn().mockResolvedValue(null),
            });
            const service = new ConversationStateManagerService(repo);

            await service.addToolUsed('conv-1', 'tenant-1', 'some_tool');

            expect(repo.upsert).not.toHaveBeenCalled();
        });

        it('mantém no máximo 5 ferramentas (janela deslizante)', async () => {
            const existingState = makeState({
                pendingData: {
                    toolsUsed: ['t1', 't2', 't3', 't4', 't5'],
                },
            });
            const repo = makeRepo({
                findByConversationId: vi.fn().mockResolvedValue(existingState),
            });
            const service = new ConversationStateManagerService(repo);

            await service.addToolUsed('conv-1', 'tenant-1', 'new_tool');

            const call = (repo.upsert as ReturnType<typeof vi.fn>).mock.calls[0][2];
            expect(call.pendingData.toolsUsed).toHaveLength(5);
            expect(call.pendingData.toolsUsed[0]).toBe('new_tool');
        });
    });

    describe('flushTurnAccumulator', () => {
        it('é no-op quando accumulator está vazio', async () => {
            const repo = makeRepo();
            const service = new ConversationStateManagerService(repo);
            const acc = new TurnAccumulator();

            await service.flushTurnAccumulator('conv-1', 'tenant-1', acc);

            expect(repo.upsert).not.toHaveBeenCalled();
            expect(repo.incrementToolFailureBy).not.toHaveBeenCalled();
        });

        it('chama addToolsUsedBatch (1 read+write) para todas as ferramentas do turno', async () => {
            const repo = makeRepo();
            const service = new ConversationStateManagerService(repo);
            const acc = new TurnAccumulator();
            acc.trackToolUsed('list_appointments');
            acc.trackToolUsed('create_appointment');
            acc.trackToolUsed('list_appointments'); // repetida

            await service.flushTurnAccumulator('conv-1', 'tenant-1', acc);

            // Deve ter feito apenas 1 read (findByConversationId)
            expect(repo.findByConversationId).toHaveBeenCalledOnce();
            // E apenas 1 upsert para todas as ferramentas
            expect(repo.upsert).toHaveBeenCalledOnce();
        });

        it('chama incrementToolFailureBy uma vez por ferramenta única com count acumulado', async () => {
            const repo = makeRepo();
            const service = new ConversationStateManagerService(repo);
            const acc = new TurnAccumulator();
            acc.trackToolUsed('tool_a');
            acc.trackToolFailure('tool_a'); // falha 1
            acc.trackToolUsed('tool_a');
            acc.trackToolFailure('tool_a'); // falha 2
            acc.trackToolUsed('tool_b');
            acc.trackToolFailure('tool_b'); // falha 1 de tool_b

            await service.flushTurnAccumulator('conv-1', 'tenant-1', acc);

            // tool_a: 2 falhas em 1 chamada
            expect(repo.incrementToolFailureBy).toHaveBeenCalledWith('conv-1', 'tool_a', 2);
            // tool_b: 1 falha em 1 chamada
            expect(repo.incrementToolFailureBy).toHaveBeenCalledWith('conv-1', 'tool_b', 1);
            // Total: 2 chamadas (não 3)
            expect(repo.incrementToolFailureBy).toHaveBeenCalledTimes(2);
        });

        it('não propaga erro do repo — swallows e loga', async () => {
            const repo = makeRepo({
                findByConversationId: vi.fn().mockRejectedValue(new Error('db down')),
            });
            const service = new ConversationStateManagerService(repo);
            const acc = new TurnAccumulator();
            acc.trackToolUsed('some_tool');

            await expect(
                service.flushTurnAccumulator('conv-1', 'tenant-1', acc),
            ).resolves.toBeUndefined();
        });
    });

    describe('clearPendingFlow', () => {
        it('limpa pendingFlow quando o estado existe', async () => {
            const repo = makeRepo();
            const service = new ConversationStateManagerService(repo);

            await service.clearPendingFlow('conv-1', 'tenant-1');

            expect(repo.upsert).toHaveBeenCalledWith('conv-1', 'tenant-1', {
                pendingFlow: null,
            });
        });

        it('é no-op quando o estado não existe', async () => {
            const repo = makeRepo({
                findByConversationId: vi.fn().mockResolvedValue(null),
            });
            const service = new ConversationStateManagerService(repo);

            await service.clearPendingFlow('conv-1', 'tenant-1');

            expect(repo.upsert).not.toHaveBeenCalled();
        });

        it('não propaga erro do repo, engole e loga', async () => {
            const repo = makeRepo({
                findByConversationId: vi.fn().mockRejectedValue(new Error('db fora')),
            });
            const service = new ConversationStateManagerService(repo);

            await expect(service.clearPendingFlow('conv-1', 'tenant-1')).resolves.toBeUndefined();
        });

        it('com expectedFlow informado, não limpa se o pendingFlow atual já mudou (fluxo mais novo)', async () => {
            const repo = makeRepo({
                findByConversationId: vi
                    .fn()
                    .mockResolvedValue(makeState({ pendingFlow: 'RESCHEDULE' })),
            });
            const service = new ConversationStateManagerService(repo);

            await service.clearPendingFlow('conv-1', 'tenant-1', 'BOOKING');

            expect(repo.upsert).not.toHaveBeenCalled();
        });

        it('com expectedFlow informado, limpa quando bate com o pendingFlow atual', async () => {
            const repo = makeRepo({
                findByConversationId: vi
                    .fn()
                    .mockResolvedValue(makeState({ pendingFlow: 'BOOKING' })),
            });
            const service = new ConversationStateManagerService(repo);

            await service.clearPendingFlow('conv-1', 'tenant-1', 'BOOKING');

            expect(repo.upsert).toHaveBeenCalledWith('conv-1', 'tenant-1', {
                pendingFlow: null,
            });
        });
    });

    describe('markEscalated', () => {
        it('persiste escalation reason no pendingData', async () => {
            const repo = makeRepo();
            const service = new ConversationStateManagerService(repo);

            await service.markEscalated('conv-1', 'tenant-1', 'legal_threat');

            expect(repo.upsert).toHaveBeenCalledWith(
                'conv-1',
                'tenant-1',
                expect.objectContaining({
                    pendingData: expect.objectContaining({
                        escalated: true,
                        escalationReason: 'legal_threat',
                    }),
                }),
            );
        });
    });
});

/** Repositório em memória que imita o jsonb_set: só mexe na chave pedida. */
function makeMemoryRepo(): IConversationStateRepository {
    let state: ReturnType<typeof makeState> | null = null;
    const ensure = (conversationId: string, tenantId: string) => {
        state ??= makeState({ conversationId, tenantId, pendingData: null });
        return state;
    };
    return {
        findByConversationId: vi.fn(async () => state),
        upsert: vi.fn(async (conversationId, tenantId, data) => {
            const s = ensure(conversationId, tenantId);
            state = { ...s, ...data } as typeof s;
            return state;
        }),
        incrementToolFailure: vi.fn(),
        incrementToolFailureBy: vi.fn(),
        deleteOlderThan: vi.fn(),
        setPendingDataKey: vi.fn(async (conversationId, tenantId, key, value) => {
            const s = ensure(conversationId, tenantId);
            state = { ...s, pendingData: { ...(s.pendingData ?? {}), [key]: value } };
        }),
        removePendingDataKey: vi.fn(async (_conversationId, key) => {
            if (!state?.pendingData) return;
            const { [key]: _removed, ...rest } = state.pendingData as Record<string, unknown>;
            state = { ...state, pendingData: rest };
        }),
    };
}

describe('ConversationStateManagerService: ordem de serviço', () => {
    const order = {
        ...emptyOrder(new Date('2026-09-25T00:00:00Z')),
        items: [
            {
                serviceId: 's1',
                name: 'Coleta ou entrega',
                price: 10,
                durationMinutes: 15,
                occupiesSchedule: true,
                quantity: 1,
            },
        ],
        professionalProfileId: 'p1',
    };

    it('saveOrder grava só a chave order, e getOrder lê de volta', async () => {
        const service = new ConversationStateManagerService(makeMemoryRepo());
        await service.saveOrder('conv-1', 'tenant-1', order);
        await expect(service.getOrder('conv-1')).resolves.toMatchObject({
            items: order.items,
            professionalProfileId: 'p1',
        });
    });

    it('a ordem sobrevive a escalação, limpeza de estado e flush de tools do turno', async () => {
        const service = new ConversationStateManagerService(makeMemoryRepo());
        await service.saveOrder('conv-1', 'tenant-1', order);

        await service.markEscalated('conv-1', 'tenant-1', 'data_not_found');
        await service.clearState('conv-1', 'tenant-1');
        const acc = new TurnAccumulator();
        acc.trackToolUsed('add_order_item');
        await service.flushTurnAccumulator('conv-1', 'tenant-1', acc);

        await expect(service.getOrder('conv-1')).resolves.toMatchObject({ items: order.items });
    });

    it('clearOrder remove só a ordem', async () => {
        const repo = makeMemoryRepo();
        const service = new ConversationStateManagerService(repo);
        await service.saveOrder('conv-1', 'tenant-1', order);
        await service.markEscalated('conv-1', 'tenant-1', 'x');

        await service.clearOrder('conv-1');

        await expect(service.getOrder('conv-1')).resolves.toBeNull();
        const state = await repo.findByConversationId('conv-1');
        expect(state?.pendingData).toMatchObject({ escalated: true });
    });

    it('getOrder devolve null para lixo em pendingData.order', async () => {
        const repo = makeRepo({
            findByConversationId: vi
                .fn()
                .mockResolvedValue(makeState({ pendingData: { order: { items: 'x' } } })),
        });
        await expect(
            new ConversationStateManagerService(repo).getOrder('conv-1'),
        ).resolves.toBeNull();
    });
});
