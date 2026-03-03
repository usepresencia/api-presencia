import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { LlmSecurityMetricsService } from './llm-security-metrics.service';

export interface TenantMetrics {
    bookingCompletionRate: number;
    noShowRate: number;
    avgTimeToBookMinutes: number | null;
    activeConfirmationSuccessRate: number;
    triggerConversionRate: number;
    avgUnknownStreak: number;
    totalConversations: number;
    totalAppointments: number;
    totalTriggersFired: number;
    totalTriggersCompleted: number;
    llmToolCalls: number;
    llmToolCallErrors: number;
    llmSuspectedPromptInjections: number;
    llmGuardBlockedRequests: number;
    llmGuardBlockedResponses: number;
}

export interface MetricsPeriod {
    from: Date;
    to: Date;
}

@Injectable()
export class MetricsService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly llmMetrics: LlmSecurityMetricsService,
    ) {}

    async getTenantMetrics(tenantId: string, period: MetricsPeriod): Promise<TenantMetrics> {
        const [appointmentStats, triggerStats, conversationCount, avgUnknownStreak] =
            await Promise.all([
                this.getAppointmentStats(tenantId, period),
                this.getTriggerStats(tenantId, period),
                this.getConversationCount(tenantId, period),
                this.getAvgUnknownStreak(tenantId),
            ]);

        const totalAppts = appointmentStats.created;
        const completedAppts = appointmentStats.completed;
        const noShows = appointmentStats.noShow;

        const llmSnapshot = this.llmMetrics.snapshot(tenantId);

        return {
            bookingCompletionRate: totalAppts > 0 ? completedAppts / totalAppts : 0,
            noShowRate: totalAppts > 0 ? noShows / totalAppts : 0,
            avgTimeToBookMinutes: null,
            activeConfirmationSuccessRate:
                triggerStats.confirmationsFired > 0
                    ? triggerStats.confirmationsSucceeded / triggerStats.confirmationsFired
                    : 0,
            triggerConversionRate:
                triggerStats.totalFired > 0
                    ? triggerStats.totalCompleted / triggerStats.totalFired
                    : 0,
            avgUnknownStreak,
            totalConversations: conversationCount,
            totalAppointments: totalAppts,
            totalTriggersFired: triggerStats.totalFired,
            totalTriggersCompleted: triggerStats.totalCompleted,
            llmToolCalls: llmSnapshot.toolCalls,
            llmToolCallErrors: llmSnapshot.toolCallErrors,
            llmSuspectedPromptInjections: llmSnapshot.suspectedInjections,
            llmGuardBlockedRequests: llmSnapshot.guardBlockedRequests.total,
            llmGuardBlockedResponses: llmSnapshot.guardBlockedResponses.total,
        };
    }

    private async getAppointmentStats(tenantId: string, period: MetricsPeriod) {
        const [created, completed, noShow] = await Promise.all([
            this.prisma.domainEvent.count({
                where: {
                    tenantId,
                    type: 'APPOINTMENT_CREATED',
                    occurredAt: { gte: period.from, lte: period.to },
                },
            }),
            this.prisma.domainEvent.count({
                where: {
                    tenantId,
                    type: 'APPOINTMENT_COMPLETED',
                    occurredAt: { gte: period.from, lte: period.to },
                },
            }),
            this.prisma.domainEvent.count({
                where: {
                    tenantId,
                    type: 'APPOINTMENT_NO_SHOW',
                    occurredAt: { gte: period.from, lte: period.to },
                },
            }),
        ]);

        return { created, completed, noShow };
    }

    private async getTriggerStats(tenantId: string, period: MetricsPeriod) {
        const [totalFired, totalCompleted, confirmationsFired, confirmationsSucceeded] =
            await Promise.all([
                this.prisma.triggerTask.count({
                    where: {
                        tenantId,
                        status: { in: ['DONE', 'FAILED'] },
                        updatedAt: { gte: period.from, lte: period.to },
                    },
                }),
                this.prisma.triggerTask.count({
                    where: {
                        tenantId,
                        status: 'DONE',
                        updatedAt: { gte: period.from, lte: period.to },
                    },
                }),
                this.prisma.triggerTask.count({
                    where: {
                        tenantId,
                        type: 'ACTIVE_CONFIRMATION',
                        status: { in: ['DONE', 'FAILED'] },
                        updatedAt: { gte: period.from, lte: period.to },
                    },
                }),
                this.prisma.triggerTask.count({
                    where: {
                        tenantId,
                        type: 'ACTIVE_CONFIRMATION',
                        status: 'DONE',
                        updatedAt: { gte: period.from, lte: period.to },
                    },
                }),
            ]);

        return { totalFired, totalCompleted, confirmationsFired, confirmationsSucceeded };
    }

    private async getConversationCount(tenantId: string, period: MetricsPeriod): Promise<number> {
        return this.prisma.domainEvent.count({
            where: {
                tenantId,
                type: 'MESSAGE_INBOUND',
                occurredAt: { gte: period.from, lte: period.to },
            },
        });
    }

    private async getAvgUnknownStreak(tenantId: string): Promise<number> {
        const result = await this.prisma.conversationState.aggregate({
            where: { tenantId },
            _avg: { unknownStreak: true },
        });
        return result._avg.unknownStreak ?? 0;
    }
}
