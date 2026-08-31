import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ConversationPrismaRepository } from './conversation.prisma.repository';
import type { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';

describe('ConversationPrismaRepository', () => {
    let repo: ConversationPrismaRepository;
    let prisma: { conversation: { findMany: ReturnType<typeof vi.fn> } };

    beforeEach(() => {
        prisma = { conversation: { findMany: vi.fn().mockResolvedValue([]) } };
        repo = new ConversationPrismaRepository(prisma as unknown as PrismaService);
    });

    describe('findManyByTenantId', () => {
        it('ordena por updatedAt desc com id desc como desempate determinístico', async () => {
            // Sem um critério de desempate, conversas com updatedAt empatado (comum
            // em conversas antigas nunca tocadas de novo — updatedAt == createdAt)
            // voltam em ordem não-determinística do Postgres a cada consulta, o que
            // fazia a lista "embaralhar" a cada refetch (ex.: ao abrir uma conversa,
            // que remonta a sidebar e força um refetch imediato).
            await repo.findManyByTenantId('tenant_1');

            expect(prisma.conversation.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
                }),
            );
        });

        it('exclui conversas soft-deletadas', async () => {
            await repo.findManyByTenantId('tenant_1');

            expect(prisma.conversation.findMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { tenantId: 'tenant_1', deletedAt: null },
                }),
            );
        });
    });
});
