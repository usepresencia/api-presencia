import { describe, it, expect, vi, beforeEach } from 'vitest';
import { WhatsAppDashboardStatsService } from './whatsapp-dashboard-stats.service';
import type { MetricsService } from './observability/metrics.service';

describe('WhatsAppDashboardStatsService', () => {
    let metricsService: {
        getTenantMetrics: ReturnType<typeof vi.fn>;
        getResponseTimeStats: ReturnType<typeof vi.fn>;
    };
    let service: WhatsAppDashboardStatsService;

    beforeEach(() => {
        metricsService = {
            getTenantMetrics: vi.fn(),
            getResponseTimeStats: vi.fn(),
        };
        service = new WhatsAppDashboardStatsService(metricsService as unknown as MetricsService);
    });

    it('calcula conversationsDeltaPct e appointmentsDeltaPct comparando hoje com ontem', async () => {
        metricsService.getTenantMetrics
            .mockResolvedValueOnce({ totalConversations: 47, totalAppointments: 8 } as any) // hoje
            .mockResolvedValueOnce({ totalConversations: 40, totalAppointments: 10 } as any); // ontem
        metricsService.getResponseTimeStats.mockResolvedValue({ avgResponseTimeSeconds: null });

        const stats = await service.getStats('t1');

        expect(stats.conversationsToday).toBe(47);
        expect(stats.conversationsDeltaPct).toBe(18);
        expect(stats.appointmentsToday).toBe(8);
        expect(stats.appointmentsDeltaPct).toBe(-20);
    });

    it('devolve deltaPct null quando o valor de ontem é zero', async () => {
        metricsService.getTenantMetrics
            .mockResolvedValueOnce({ totalConversations: 5, totalAppointments: 0 } as any)
            .mockResolvedValueOnce({ totalConversations: 0, totalAppointments: 0 } as any);
        metricsService.getResponseTimeStats.mockResolvedValue({ avgResponseTimeSeconds: null });

        const stats = await service.getStats('t1');

        expect(stats.conversationsDeltaPct).toBeNull();
        expect(stats.appointmentsDeltaPct).toBeNull();
    });

    it('avgResponseTimeDeltaPct é null quando falta dado de hoje ou de ontem', async () => {
        metricsService.getTenantMetrics.mockResolvedValue({
            totalConversations: 1,
            totalAppointments: 1,
        } as any);
        metricsService.getResponseTimeStats
            .mockResolvedValueOnce({ avgResponseTimeSeconds: 90 }) // hoje
            .mockResolvedValueOnce({ avgResponseTimeSeconds: null }); // ontem

        const stats = await service.getStats('t1');

        expect(stats.avgResponseTimeSeconds).toBe(90);
        expect(stats.avgResponseTimeDeltaPct).toBeNull();
    });

    it('usa cache por 60s: segunda chamada no período não bate no MetricsService de novo', async () => {
        metricsService.getTenantMetrics.mockResolvedValue({
            totalConversations: 1,
            totalAppointments: 1,
        } as any);
        metricsService.getResponseTimeStats.mockResolvedValue({ avgResponseTimeSeconds: null });

        await service.getStats('t1');
        await service.getStats('t1');

        expect(metricsService.getTenantMetrics).toHaveBeenCalledTimes(2); // só a 1ª chamada
    });
});
