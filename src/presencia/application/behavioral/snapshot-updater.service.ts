import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { DOMAIN_EVENT_TOPIC, type IDomainEvent } from '../../domain/domain-event.types';
import { ScoreCalculatorService } from './score-calculator.service';

const APPOINTMENT_EVENTS = new Set([
    'APPOINTMENT_COMPLETED',
    'APPOINTMENT_CONFIRMED',
    'APPOINTMENT_NO_SHOW',
    'APPOINTMENT_CANCELLED',
    'APPOINTMENT_RESCHEDULED',
    'PROFESSIONAL_SIGNAL',
]);

@Injectable()
export class BehaviorSnapshotListener {
    private readonly logger = new Logger(BehaviorSnapshotListener.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly scoreCalculator: ScoreCalculatorService,
    ) {}

    @OnEvent(DOMAIN_EVENT_TOPIC, { async: true })
    async handle(event: IDomainEvent): Promise<void> {
        if (!APPOINTMENT_EVENTS.has(event.type)) return;
        if (!event.contactId) return;

        try {
            if (event.type === 'PROFESSIONAL_SIGNAL') {
                await this.handleProfessionalSignal(event);
                return;
            }
            await this.handleAppointmentEvent(event);
        } catch (error) {
            this.logger.error(
                `Failed to update behavior snapshot for contact ${event.contactId}: ${error instanceof Error ? error.message : String(error)}`,
            );
        }
    }

    private async handleAppointmentEvent(event: IDomainEvent): Promise<void> {
        const contactId = event.contactId!;
        const tenantId = event.tenantId;

        const incrementData = this.resolveIncrements(event.type);
        if (!incrementData) return;

        const snapshot = await this.prisma.contactBehaviorSnapshot.upsert({
            where: { contactId },
            create: {
                tenantId,
                contactId,
                ...incrementData,
                totalAppointments: incrementData.totalAppointments ?? 0,
                completedCount: incrementData.completedCount ?? 0,
                cancelledCount: incrementData.cancelledCount ?? 0,
                noShowCount: incrementData.noShowCount ?? 0,
                rescheduledCount: incrementData.rescheduledCount ?? 0,
                confirmedOnTimeCount: incrementData.confirmedOnTimeCount ?? 0,
                ...(event.type === 'APPOINTMENT_COMPLETED' ? { lastVisitAt: new Date() } : {}),
            },
            update: {
                ...(incrementData.totalAppointments
                    ? { totalAppointments: { increment: incrementData.totalAppointments } }
                    : {}),
                ...(incrementData.completedCount
                    ? { completedCount: { increment: incrementData.completedCount } }
                    : {}),
                ...(incrementData.cancelledCount
                    ? { cancelledCount: { increment: incrementData.cancelledCount } }
                    : {}),
                ...(incrementData.noShowCount
                    ? { noShowCount: { increment: incrementData.noShowCount } }
                    : {}),
                ...(incrementData.rescheduledCount
                    ? { rescheduledCount: { increment: incrementData.rescheduledCount } }
                    : {}),
                ...(incrementData.confirmedOnTimeCount
                    ? { confirmedOnTimeCount: { increment: incrementData.confirmedOnTimeCount } }
                    : {}),
                ...(event.type === 'APPOINTMENT_COMPLETED' ? { lastVisitAt: new Date() } : {}),
            },
        });

        const scores = this.scoreCalculator.calculate({
            totalAppointments: snapshot.totalAppointments,
            completedCount: snapshot.completedCount,
            cancelledCount: snapshot.cancelledCount,
            noShowCount: snapshot.noShowCount,
            rescheduledCount: snapshot.rescheduledCount,
            confirmedOnTimeCount: snapshot.confirmedOnTimeCount,
        });

        const daysSinceLastVisit = snapshot.lastVisitAt
            ? Math.floor((Date.now() - snapshot.lastVisitAt.getTime()) / (1000 * 60 * 60 * 24))
            : null;

        const recurrenceData = await this.computeRecurrence(contactId);

        await this.prisma.contactBehaviorSnapshot.update({
            where: { contactId },
            data: {
                ...scores,
                daysSinceLastVisit,
                ...recurrenceData,
            },
        });
    }

    private async handleProfessionalSignal(event: IDomainEvent): Promise<void> {
        const contactId = event.contactId!;
        const tenantId = event.tenantId;
        const signals = (event.payload.signals as string[]) ?? [];

        const data: Record<string, unknown> = {};

        for (const signal of signals) {
            switch (signal) {
                case 'on_time':
                    data.confirmedOnTimeCount = { increment: 1 };
                    break;
                case 'great_client':
                    break;
                default:
                    break;
            }
        }

        if (Object.keys(data).length > 0) {
            await this.prisma.contactBehaviorSnapshot.upsert({
                where: { contactId },
                create: { tenantId, contactId },
                update: data,
            });
        }

        if (signals.includes('great_client')) {
            const snapshot = await this.prisma.contactBehaviorSnapshot.findUnique({
                where: { contactId },
            });
            if (snapshot) {
                const newScore = this.scoreCalculator.applyGreatClientBonus(
                    snapshot.reliabilityScore as number,
                );
                await this.prisma.contactBehaviorSnapshot.update({
                    where: { contactId },
                    data: { reliabilityScore: newScore },
                });
            }
        }
    }

    private async computeRecurrence(
        contactId: string,
    ): Promise<{ isRecurrent: boolean; avgDaysBetweenVisits: number | null }> {
        const appointments = await this.prisma.appointment.findMany({
            where: { contactId, status: 'finalized' },
            orderBy: { dateTime: 'asc' },
            select: { dateTime: true },
            take: 50,
        });

        if (appointments.length < 3) {
            return { isRecurrent: false, avgDaysBetweenVisits: null };
        }

        const intervals: number[] = [];
        for (let i = 1; i < appointments.length; i++) {
            const diffDays =
                (appointments[i].dateTime.getTime() - appointments[i - 1].dateTime.getTime()) /
                (1000 * 60 * 60 * 24);
            intervals.push(diffDays);
        }

        const avg = intervals.reduce((s, v) => s + v, 0) / intervals.length;
        const variance = intervals.reduce((s, v) => s + (v - avg) ** 2, 0) / intervals.length;
        const stdDev = Math.sqrt(variance);

        const isRecurrent = stdDev < 7;
        return {
            isRecurrent,
            avgDaysBetweenVisits: Math.round(avg * 10) / 10,
        };
    }

    private resolveIncrements(type: string) {
        switch (type) {
            case 'APPOINTMENT_COMPLETED':
                return { totalAppointments: 1, completedCount: 1 } as Record<string, number>;
            case 'APPOINTMENT_CONFIRMED':
                return { confirmedOnTimeCount: 1 } as Record<string, number>;
            case 'APPOINTMENT_NO_SHOW':
                return { totalAppointments: 1, noShowCount: 1 } as Record<string, number>;
            case 'APPOINTMENT_CANCELLED':
                return { cancelledCount: 1 } as Record<string, number>;
            case 'APPOINTMENT_RESCHEDULED':
                return { rescheduledCount: 1 } as Record<string, number>;
            default:
                return null;
        }
    }
}
