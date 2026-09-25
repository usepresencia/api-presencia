import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { AGENDA_TIME_ZONE } from '@/shared/utils/agenda-clock';

const FALLBACK_REENGAGE_DAYS = 30;
const BATCH_SIZE = 100;

@Injectable()
export class ReengageScannerService {
    private readonly logger = new Logger(ReengageScannerService.name);

    constructor(private readonly prisma: PrismaService) {}

    @Cron('0 9 * * *', { timeZone: AGENDA_TIME_ZONE })
    async scanForReengage(): Promise<void> {
        try {
            const now = new Date();
            const cutoff30 = new Date(now.getTime() - FALLBACK_REENGAGE_DAYS * 24 * 60 * 60 * 1000);
            const monthKey = now.toISOString().slice(0, 7);

            const contacts = await this.prisma.contact.findMany({
                where: {
                    deletedAt: null,
                    isBlocked: false,
                    stage: { in: ['customer', 'loyal'] },
                    OR: [
                        { behaviorSnapshot: { isRecurrent: true } },
                        { lastInboundAt: { lt: cutoff30 } },
                    ],
                },
                include: { behaviorSnapshot: true },
                orderBy: { lastInboundAt: 'asc' },
                take: BATCH_SIZE,
            });

            let created = 0;
            for (const contact of contacts) {
                const key = `REENGAGE_30D:${contact.id}:${monthKey}`;

                const exists = await this.prisma.triggerTask.findUnique({
                    where: { idempotencyKey: key },
                });
                if (exists) continue;

                const snapshot = contact.behaviorSnapshot;

                if (
                    snapshot?.isRecurrent &&
                    snapshot.avgDaysBetweenVisits != null &&
                    snapshot.daysSinceLastVisit != null &&
                    snapshot.daysSinceLastVisit >= snapshot.avgDaysBetweenVisits
                ) {
                    await this.prisma.triggerTask.create({
                        data: {
                            tenantId: contact.tenantId,
                            contactId: contact.id,
                            type: 'REENGAGE_30D',
                            scheduledFor: now,
                            idempotencyKey: key,
                            priority: -1,
                            payload: {
                                reason: 'recurrence_overdue',
                                avgDaysBetweenVisits: snapshot.avgDaysBetweenVisits,
                                daysSinceLastVisit: snapshot.daysSinceLastVisit,
                            },
                        },
                    });
                    created++;
                    continue;
                }

                const lastVisitAt = snapshot?.lastVisitAt ?? null;
                const referenceDate = lastVisitAt ?? contact.lastInboundAt;
                if (!referenceDate) continue;

                const daysSince = Math.floor(
                    (now.getTime() - referenceDate.getTime()) / (24 * 60 * 60 * 1000),
                );
                if (daysSince >= FALLBACK_REENGAGE_DAYS) {
                    await this.prisma.triggerTask.create({
                        data: {
                            tenantId: contact.tenantId,
                            contactId: contact.id,
                            type: 'REENGAGE_30D',
                            scheduledFor: now,
                            idempotencyKey: key,
                            priority: -1,
                            payload: { reason: 'no_visit_30d', daysSince },
                        },
                    });
                    created++;
                }
            }

            if (created > 0) {
                this.logger.log(`Created ${created} REENGAGE_30D triggers`);
            }
        } catch (error) {
            this.logger.error(
                `Reengage scan failed: ${error instanceof Error ? error.message : String(error)}`,
            );
        }
    }
}
