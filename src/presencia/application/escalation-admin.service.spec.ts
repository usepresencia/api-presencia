import { EscalationAdminService } from './escalation-admin.service';
import type { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import type { IConversationStateRepository } from '../domain/conversation-state.types';
import type { PresenciaWebSocketGateway } from '../presentation/websocket.gateway';

const BASE_ESCALATION = {
    id: 'esc-1',
    tenantId: 't1',
    conversationId: 'conv-1',
    contactName: 'Cliente',
    contactPhone: '+5511999999999',
    reason: 'repeated_off_topic',
    priority: 'medium',
    context: null,
    createdAt: new Date('2026-08-10T15:37:02.000Z'),
    notificationSentAt: null,
    resolvedAt: null as Date | null,
    resolutionNotes: null as string | null,
};

function makeService(opts: {
    conversation?: { id: string } | null;
    pendingData?: Record<string, unknown> | null;
    conversationUpdateImpl?: () => Promise<unknown>;
}) {
    const escalationLogUpdate = vi.fn().mockResolvedValue({});
    const conversationFindUnique = vi
        .fn()
        .mockResolvedValue(opts.conversation === undefined ? { id: 'conv-1' } : opts.conversation);
    const conversationUpdate = vi.fn(opts.conversationUpdateImpl ?? (() => Promise.resolve({})));
    const conversationStateFindUnique = vi
        .fn()
        .mockResolvedValue(
            opts.pendingData === undefined ? null : { pendingData: opts.pendingData },
        );
    const conversationStateUpsert = vi.fn().mockResolvedValue({});

    const tx = {
        escalationLog: { update: escalationLogUpdate },
        conversation: { findUnique: conversationFindUnique, update: conversationUpdate },
        conversationState: {
            findUnique: conversationStateFindUnique,
            upsert: conversationStateUpsert,
        },
    };

    const transaction = vi.fn((cb: (tx: unknown) => Promise<unknown>) => cb(tx));

    // Primeira chamada (fora da transação): busca a escalação a resolver.
    // Segunda chamada (dentro de getEscalationDetail, após a transação): já resolvida.
    const escalationLogFindUnique = vi
        .fn()
        .mockResolvedValueOnce({ ...BASE_ESCALATION })
        .mockResolvedValue({
            ...BASE_ESCALATION,
            resolvedAt: new Date('2026-08-13T00:08:22.000Z'),
        });

    const messageFindMany = vi.fn().mockResolvedValue([]);

    const prisma = {
        escalationLog: { findUnique: escalationLogFindUnique },
        message: { findMany: messageFindMany },
        $transaction: transaction,
    } as unknown as PrismaService;

    const conversationStateRepo = {
        findByConversationId: vi.fn(),
        upsert: vi.fn(),
    } as unknown as IConversationStateRepository;

    const wsGateway = {
        emitPresenciaStatusChange: vi.fn(),
    } as unknown as PresenciaWebSocketGateway;

    const service = new EscalationAdminService(prisma, conversationStateRepo, wsGateway);

    return {
        service,
        transaction,
        escalationLogUpdate,
        conversationFindUnique,
        conversationUpdate,
        conversationStateFindUnique,
        conversationStateUpsert,
        wsGateway,
    };
}

describe('EscalationAdminService.resolveEscalation', () => {
    it('marca a escalação como resolvida e reativa a Presencia atomicamente', async () => {
        const {
            service,
            transaction,
            escalationLogUpdate,
            conversationUpdate,
            conversationStateUpsert,
            wsGateway,
        } = makeService({
            pendingData: { escalated: true, escalationReplied: true, toolsUsed: ['agenda'] },
        });

        await service.resolveEscalation('t1', 'esc-1', { notes: 'ok' });

        expect(transaction).toHaveBeenCalledTimes(1);
        expect(escalationLogUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'esc-1' },
                data: expect.objectContaining({ resolutionNotes: 'ok' }),
            }),
        );
        expect(conversationUpdate).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'conv-1' },
                data: { presenciaEnabled: true },
            }),
        );

        // As chaves de escalação somem do pendingData; o resto (toolsUsed) é preservado.
        const upsertCall = conversationStateUpsert.mock.calls[0][0];
        expect(upsertCall.update.pendingData).toEqual({ toolsUsed: ['agenda'] });
        expect(upsertCall.create.pendingData).toEqual({ toolsUsed: ['agenda'] });

        expect(wsGateway.emitPresenciaStatusChange).toHaveBeenCalledWith('t1', 'conv-1', true);
    });

    it('propaga o erro sem deixar estado parcial quando a reativação falha dentro da transação', async () => {
        // Antes do fix, resolvedAt era escrito numa chamada separada e sobrevivia
        // mesmo se a atualização de presenciaEnabled falhasse depois — a escalação
        // ficava marcada como resolvida no log, mas a conversa nunca reativava.
        // Com $transaction, uma falha em qualquer escrita precisa rejeitar a
        // operação inteira (o Postgres real faz rollback de tudo, inclusive do
        // resolvedAt).
        const { service, transaction, escalationLogUpdate } = makeService({
            conversationUpdateImpl: () => Promise.reject(new Error('db indisponível')),
        });

        await expect(service.resolveEscalation('t1', 'esc-1', {})).rejects.toThrow(
            'db indisponível',
        );

        expect(transaction).toHaveBeenCalledTimes(1);
        // A escrita de resolvedAt roda dentro do mesmo callback de transação
        // que a atualização da conversa — se o mock de $transaction fosse um
        // Postgres real, essa escrita seria revertida junto com a falha.
        expect(escalationLogUpdate).toHaveBeenCalledTimes(1);
    });

    it('não reativa a Presencia quando a conversa não existe mais', async () => {
        const { service, conversationUpdate, wsGateway } = makeService({ conversation: null });

        await service.resolveEscalation('t1', 'esc-1', {});

        expect(conversationUpdate).not.toHaveBeenCalled();
        expect(wsGateway.emitPresenciaStatusChange).not.toHaveBeenCalled();
    });
});
