import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { DomainEventEmitterService } from '../events/domain-event-emitter.service';
import type { TriggerType } from '../../domain/trigger.types';
import type { OutboundResult } from './outbound-orchestrator.service';
import { OutboundOrchestratorService } from './outbound-orchestrator.service';

const BATCH_SIZE = 50;

const REMINDER_TYPES: TriggerType[] = ['REMINDER_24H', 'REMINDER_2H', 'ACTIVE_CONFIRMATION'];

/** Reminders: short window (e.g. 15 min); others: 1 h. Beyond window → EXPIRED. */
const EXPIRY_TOLERANCE_MINUTES_REMINDER = 15;
const EXPIRY_TOLERANCE_MINUTES_OTHER = 60;

function getExpiryToleranceMinutes(type: string): number {
    return REMINDER_TYPES.includes(type as TriggerType)
        ? EXPIRY_TOLERANCE_MINUTES_REMINDER
        : EXPIRY_TOLERANCE_MINUTES_OTHER;
}

type SkipReason =
    | 'already_confirmed'
    | 'already_responded'
    | 'already_attended'
    | 'already_cancelled'
    | 'flow_evolved';

type TriggerTaskRow = {
    id: string;
    tenantId: string;
    contactId: string | null;
    appointmentId: string | null;
    type: string;
    scheduledFor: Date;
    payload: unknown;
    attempts: number;
    maxAttempts: number;
};

@Injectable()
export class TriggerExecutorService {
    private readonly logger = new Logger(TriggerExecutorService.name);
    private running = false;

    constructor(
        private readonly prisma: PrismaService,
        private readonly domainEventEmitter: DomainEventEmitterService,
        private readonly outboundOrchestrator: OutboundOrchestratorService,
    ) {}

    @Cron(CronExpression.EVERY_MINUTE)
    async executePendingTriggers(): Promise<void> {
        if (this.running) return;
        this.running = true;

        try {
            const tasks = await this.prisma.triggerTask.findMany({
                where: {
                    status: 'PENDING',
                    scheduledFor: { lte: new Date() },
                },
                orderBy: [{ priority: 'desc' }, { scheduledFor: 'asc' }],
                take: BATCH_SIZE,
            });

            for (const task of tasks) {
                await this.executeTask(task as TriggerTaskRow);
            }
        } catch (error) {
            this.logger.error(
                `Trigger executor cycle failed: ${error instanceof Error ? error.message : String(error)}`,
            );
        } finally {
            this.running = false;
        }
    }

    private async executeTask(task: {
        id: string;
        tenantId: string;
        contactId: string | null;
        appointmentId: string | null;
        type: string;
        scheduledFor: Date;
        payload: unknown;
        attempts: number;
        maxAttempts: number;
    }): Promise<void> {
        const now = new Date();
        const toleranceMs = getExpiryToleranceMinutes(task.type) * 60 * 1000;
        if (now.getTime() - task.scheduledFor.getTime() > toleranceMs) {
            await this.prisma.triggerTask.update({
                where: { id: task.id },
                data: { status: 'EXPIRED' },
            });
            this.domainEventEmitter.emit({
                type: 'TRIGGER_EXPIRED',
                tenantId: task.tenantId,
                contactId: task.contactId ?? undefined,
                occurredAt: now,
                payload: { triggerTaskId: task.id, type: task.type },
                source: 'SYSTEM',
            });
            return;
        }

        const skipReason = await this.checkShouldSkip(task);
        if (skipReason) {
            await this.prisma.triggerTask.update({
                where: { id: task.id },
                data: { status: 'SKIPPED' },
            });
            this.domainEventEmitter.emit({
                type: 'TRIGGER_SKIPPED',
                tenantId: task.tenantId,
                contactId: task.contactId ?? undefined,
                occurredAt: new Date(),
                payload: { triggerTaskId: task.id, type: task.type, reason: skipReason },
                source: 'SYSTEM',
            });
            return;
        }

        try {
            await this.prisma.triggerTask.update({
                where: { id: task.id },
                data: { status: 'RUNNING', attempts: { increment: 1 } },
            });

            let outboundResult: OutboundResult = { sent: true };
            if (task.contactId) {
                outboundResult = await this.outboundOrchestrator.send({
                    tenantId: task.tenantId,
                    contactId: task.contactId,
                    triggerType: task.type,
                    appointmentId: task.appointmentId ?? undefined,
                    payload: (task.payload as Record<string, unknown>) ?? undefined,
                    triggerTaskId: task.id,
                });
            }

            if (!outboundResult.sent) {
                const reason =
                    outboundResult.reason === 'contact_unavailable'
                        ? 'contact_blocked'
                        : outboundResult.reason;
                await this.prisma.triggerTask.update({
                    where: { id: task.id },
                    data: { status: 'SUPPRESSED' },
                });
                this.domainEventEmitter.emit({
                    type: 'TRIGGER_SUPPRESSED',
                    tenantId: task.tenantId,
                    contactId: task.contactId ?? undefined,
                    occurredAt: new Date(),
                    payload: { triggerTaskId: task.id, type: task.type, reason },
                    source: 'SYSTEM',
                });
                return;
            }

            await this.prisma.triggerTask.update({
                where: { id: task.id },
                data: { status: 'DONE', executedAt: new Date() },
            });

            this.domainEventEmitter.emit({
                type: 'TRIGGER_COMPLETED',
                tenantId: task.tenantId,
                contactId: task.contactId ?? undefined,
                occurredAt: new Date(),
                payload: { triggerTaskId: task.id, type: task.type },
                source: 'SYSTEM',
            });
        } catch (error) {
            const fullMessage = error instanceof Error ? error.message : String(error);
            this.logger.error(`Trigger ${task.id} (${task.type}) failed: ${fullMessage}`);
            const safeMessage = `Falha na execução do trigger (${task.type})`;

            const newAttempts = task.attempts + 1;
            if (newAttempts >= task.maxAttempts) {
                await this.prisma.triggerTask.update({
                    where: { id: task.id },
                    data: { status: 'FAILED', lastError: safeMessage },
                });

                this.domainEventEmitter.emit({
                    type: 'TRIGGER_FAILED',
                    tenantId: task.tenantId,
                    contactId: task.contactId ?? undefined,
                    occurredAt: new Date(),
                    payload: { triggerTaskId: task.id, type: task.type, error: safeMessage },
                    source: 'SYSTEM',
                });
            } else {
                await this.prisma.triggerTask.update({
                    where: { id: task.id },
                    data: { status: 'PENDING', lastError: safeMessage },
                });
            }
        }
    }

    private async checkShouldSkip(task: {
        appointmentId: string | null;
        type: string;
    }): Promise<SkipReason | null> {
        if (!task.appointmentId || !REMINDER_TYPES.includes(task.type as TriggerType)) {
            return null;
        }
        const appointment = await this.prisma.appointment.findUnique({
            where: { id: task.appointmentId },
            select: { status: true },
        });
        if (!appointment) return null;
        if (appointment.status === 'confirmed') return 'already_confirmed';
        if (appointment.status === 'finalized') return 'already_attended';
        if (appointment.status === 'cancelled') return 'already_cancelled';
        return null;
    }
}
