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

    it('usa o início do dia em Brasília como "hoje", não a meia-noite UTC do servidor', async () => {
        // Servidor em produção roda em UTC; força isso mesmo que o TZ da máquina
        // local seja outro (ex.: America/Sao_Paulo mascararia o bug de setHours).
        const originalTz = process.env.TZ;
        process.env.TZ = 'UTC';
        // 22h30 de 25/09 em Brasília, mas já 26/09 em UTC.
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-09-26T01:30:00.000Z'));
        try {
            metricsService.getTenantMetrics.mockResolvedValue({
                totalConversations: 1,
                totalAppointments: 1,
            } as any);
            metricsService.getResponseTimeStats.mockResolvedValue({ avgResponseTimeSeconds: null });

            await service.getStats('t1');

            const [, todayPeriod] = metricsService.getTenantMetrics.mock.calls[0];
            const [, yesterdayPeriod] = metricsService.getTenantMetrics.mock.calls[1];
            // Início do dia de hoje em Brasília (25/09 00h em Brasília = 03h UTC),
            // não 26/09 00h UTC (que seria "hoje" pelo relógio do servidor).
            expect(todayPeriod.from.toISOString()).toBe('2026-09-25T03:00:00.000Z');
            expect(todayPeriod.to.toISOString()).toBe('2026-09-26T01:30:00.000Z');
            expect(yesterdayPeriod.from.toISOString()).toBe('2026-09-24T03:00:00.000Z');
            expect(yesterdayPeriod.to.toISOString()).toBe('2026-09-25T02:59:59.999Z');
        } finally {
            vi.useRealTimers();
            if (originalTz === undefined) {
                delete process.env.TZ;
            } else {
                process.env.TZ = originalTz;
            }
        }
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
