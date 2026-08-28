/**
 * Stats de dashboard pro card "WhatsApp conectado": conversas hoje, agendamentos
 * hoje e tempo médio de resposta, cada um com variação % vs. o dia anterior
 * completo. Cache de 60s em memória por tenant — essas agregações rodam sobre
 * DomainEvent/Message, que crescem com o tempo, e a tela não precisa de
 * real-time estrito.
 *
 * @module presencia/application
 * @author Presencia <@presencia.com.br>
 */
import { Injectable } from '@nestjs/common';
import { MetricsService } from './observability/metrics.service';

export interface WhatsAppDashboardStats {
    conversationsToday: number;
    conversationsDeltaPct: number | null;
    appointmentsToday: number;
    appointmentsDeltaPct: number | null;
    avgResponseTimeSeconds: number | null;
    avgResponseTimeDeltaPct: number | null;
}

const CACHE_TTL_MS = 60_000;

function calcDeltaPct(current: number, previous: number): number | null {
    if (!previous) return null;
    return Math.round(((current - previous) / previous) * 100);
}

@Injectable()
export class WhatsAppDashboardStatsService {
    private readonly cache = new Map<string, { data: WhatsAppDashboardStats; expiresAt: number }>();

    constructor(private readonly metricsService: MetricsService) {}

    async getStats(tenantId: string): Promise<WhatsAppDashboardStats> {
        const cached = this.cache.get(tenantId);
        if (cached && cached.expiresAt > Date.now()) return cached.data;

        const now = new Date();
        const startOfToday = new Date(now);
        startOfToday.setHours(0, 0, 0, 0);
        const startOfYesterday = new Date(startOfToday);
        startOfYesterday.setDate(startOfYesterday.getDate() - 1);
        const endOfYesterday = new Date(startOfToday.getTime() - 1);

        const [todayMetrics, yesterdayMetrics, todayResponse, yesterdayResponse] =
            await Promise.all([
                this.metricsService.getTenantMetrics(tenantId, { from: startOfToday, to: now }),
                this.metricsService.getTenantMetrics(tenantId, {
                    from: startOfYesterday,
                    to: endOfYesterday,
                }),
                this.metricsService.getResponseTimeStats(tenantId, {
                    from: startOfToday,
                    to: now,
                }),
                this.metricsService.getResponseTimeStats(tenantId, {
                    from: startOfYesterday,
                    to: endOfYesterday,
                }),
            ]);

        const avgResponseTimeDeltaPct =
            todayResponse.avgResponseTimeSeconds !== null &&
            yesterdayResponse.avgResponseTimeSeconds !== null
                ? calcDeltaPct(
                      todayResponse.avgResponseTimeSeconds,
                      yesterdayResponse.avgResponseTimeSeconds,
                  )
                : null;

        const data: WhatsAppDashboardStats = {
            conversationsToday: todayMetrics.totalConversations,
            conversationsDeltaPct: calcDeltaPct(
                todayMetrics.totalConversations,
                yesterdayMetrics.totalConversations,
            ),
            appointmentsToday: todayMetrics.totalAppointments,
            appointmentsDeltaPct: calcDeltaPct(
                todayMetrics.totalAppointments,
                yesterdayMetrics.totalAppointments,
            ),
            avgResponseTimeSeconds: todayResponse.avgResponseTimeSeconds,
            avgResponseTimeDeltaPct,
        };

        this.cache.set(tenantId, { data, expiresAt: Date.now() + CACHE_TTL_MS });
        return data;
    }
}
