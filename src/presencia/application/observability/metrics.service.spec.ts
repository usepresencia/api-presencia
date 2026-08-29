import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MetricsService } from './metrics.service';
import type { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import type { LlmSecurityMetricsService } from './llm-security-metrics.service';

function msg(
    conversationId: string,
    sender: 'client' | 'presencia' | 'professional',
    createdAt: Date,
) {
    return { conversationId, sender, createdAt };
}

describe('MetricsService.getResponseTimeStats', () => {
    let prisma: { message: { findMany: ReturnType<typeof vi.fn> } };
    let service: MetricsService;
    const period = {
        from: new Date('2026-01-01T00:00:00Z'),
        to: new Date('2026-01-02T00:00:00Z'),
    };

    beforeEach(() => {
        prisma = { message: { findMany: vi.fn().mockResolvedValue([]) } };
        service = new MetricsService(
            prisma as unknown as PrismaService,
            {} as unknown as LlmSecurityMetricsService,
        );
    });

    it('devolve null sem mensagens', async () => {
        const result = await service.getResponseTimeStats('t1', period);
        expect(result).toEqual({ avgResponseTimeSeconds: null });
    });

    it('calcula o delta de um par client -> presencia', async () => {
        prisma.message.findMany.mockResolvedValue([
            msg('c1', 'client', new Date('2026-01-01T10:00:00Z')),
            msg('c1', 'presencia', new Date('2026-01-01T10:01:30Z')),
        ]);
        const result = await service.getResponseTimeStats('t1', period);
        expect(result.avgResponseTimeSeconds).toBe(90);
    });

    it('ignora pares com mais de 24h de intervalo', async () => {
        prisma.message.findMany.mockResolvedValue([
            msg('c1', 'client', new Date('2026-01-01T00:00:00Z')),
            msg('c1', 'presencia', new Date('2026-01-02T02:00:00Z')),
        ]);
        const result = await service.getResponseTimeStats('t1', period);
        expect(result.avgResponseTimeSeconds).toBeNull();
    });

    it('ignora pares fora de ordem client->presencia (ex.: presencia->client)', async () => {
        prisma.message.findMany.mockResolvedValue([
            msg('c1', 'presencia', new Date('2026-01-01T10:00:00Z')),
            msg('c1', 'client', new Date('2026-01-01T10:01:00Z')),
        ]);
        const result = await service.getResponseTimeStats('t1', period);
        expect(result.avgResponseTimeSeconds).toBeNull();
    });

    it('ignora pares atravessando conversas diferentes', async () => {
        prisma.message.findMany.mockResolvedValue([
            msg('c1', 'client', new Date('2026-01-01T10:00:00Z')),
            msg('c2', 'presencia', new Date('2026-01-01T10:01:00Z')),
        ]);
        const result = await service.getResponseTimeStats('t1', period);
        expect(result.avgResponseTimeSeconds).toBeNull();
    });

    it('tira a média de múltiplos pares em múltiplas conversas', async () => {
        prisma.message.findMany.mockResolvedValue([
            msg('c1', 'client', new Date('2026-01-01T10:00:00Z')),
            msg('c1', 'presencia', new Date('2026-01-01T10:01:00Z')), // 60s
            msg('c2', 'client', new Date('2026-01-01T11:00:00Z')),
            msg('c2', 'presencia', new Date('2026-01-01T11:02:00Z')), // 120s
        ]);
        const result = await service.getResponseTimeStats('t1', period);
        expect(result.avgResponseTimeSeconds).toBe(90);
    });
});
