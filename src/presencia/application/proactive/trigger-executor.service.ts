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
                try {
                    await this.executeTask(task as TriggerTaskRow);
                } catch (error) {
                    // Uma tarefa com erro inesperado não interrompe o resto do lote
                    this.logger.error(
                        `Trigger ${task.id} aborted: ${error instanceof Error ? error.message : String(error)}`,
                    );
                }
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
            // Gravacao condicional: se a tarefa ja nao esta mais PENDING com
            // esse mesmo scheduledFor (foi cancelada ou remarcada entre a
            // leitura do lote e essa checagem), nao marca EXPIRED por cima.
            const expiredResult = await this.prisma.triggerTask.updateMany({
                where: { id: task.id, status: 'PENDING', scheduledFor: task.scheduledFor },
                data: { status: 'EXPIRED' },
            });
            if (expiredResult.count === 1) {
                this.domainEventEmitter.emit({
                    type: 'TRIGGER_EXPIRED',
                    tenantId: task.tenantId,
                    contactId: task.contactId ?? undefined,
                    occurredAt: now,
                    payload: { triggerTaskId: task.id, type: task.type },
                    source: 'SYSTEM',
                });
            }
            return;
        }

        // Claim atomico: so segue com o envio se esse updateMany atingir
        // exatamente essa linha, ainda PENDING com o mesmo scheduledFor lido
        // no lote. Se outra coisa mudou a tarefa nesse meio tempo (cancelamento
        // ou remarcacao), count vem 0 e nao faz mais nada com ela.
        const claimResult = await this.prisma.triggerTask.updateMany({
            where: { id: task.id, status: 'PENDING', scheduledFor: task.scheduledFor },
            data: { status: 'RUNNING', attempts: { increment: 1 } },
        });
        if (claimResult.count !== 1) {
            return;
        }

        try {
            // Dentro do try: falha ao ler o agendamento segue o mesmo caminho
            // de erro do envio (retry condicional), sem deixar a tarefa RUNNING.
            const skipReason = await this.checkShouldSkip(task);
            if (skipReason) {
                // Condicional ao mesmo par (status RUNNING, scheduledFor antigo):
                // se a tarefa foi reativada (remarcada) entre o claim e essa
                // checagem, o executor perdeu a condicao e nao sobrescreve o novo
                // agendamento com SKIPPED.
                const skippedResult = await this.prisma.triggerTask.updateMany({
                    where: { id: task.id, status: 'RUNNING', scheduledFor: task.scheduledFor },
                    data: { status: 'SKIPPED' },
                });
                if (skippedResult.count === 1) {
                    this.domainEventEmitter.emit({
                        type: 'TRIGGER_SKIPPED',
                        tenantId: task.tenantId,
                        contactId: task.contactId ?? undefined,
                        occurredAt: new Date(),
                        payload: { triggerTaskId: task.id, type: task.type, reason: skipReason },
                        source: 'SYSTEM',
                    });
                }
                return;
            }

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

            // Toda gravacao de resultado a partir daqui e condicional ao par
            // (status RUNNING, scheduledFor antigo): se uma remarcacao
            // reativou a tarefa pra outro horario enquanto o envio estava em
            // andamento, o executor perdeu a condicao e o resultado do envio
            // velho nao sobrescreve o novo agendamento.
            if (!outboundResult.sent) {
                const reason =
                    outboundResult.reason === 'contact_unavailable'
                        ? 'contact_blocked'
                        : outboundResult.reason;
                const suppressedResult = await this.prisma.triggerTask.updateMany({
                    where: { id: task.id, status: 'RUNNING', scheduledFor: task.scheduledFor },
                    data: { status: 'SUPPRESSED' },
                });
                if (suppressedResult.count === 1) {
                    this.domainEventEmitter.emit({
                        type: 'TRIGGER_SUPPRESSED',
                        tenantId: task.tenantId,
                        contactId: task.contactId ?? undefined,
                        occurredAt: new Date(),
                        payload: { triggerTaskId: task.id, type: task.type, reason },
                        source: 'SYSTEM',
                    });
                } else {
                    this.logLostCondition(task, 'SUPPRESSED');
                }
                return;
            }

            const doneResult = await this.prisma.triggerTask.updateMany({
                where: { id: task.id, status: 'RUNNING', scheduledFor: task.scheduledFor },
                data: { status: 'DONE', executedAt: new Date() },
            });

            if (doneResult.count === 1) {
                this.domainEventEmitter.emit({
                    type: 'TRIGGER_COMPLETED',
                    tenantId: task.tenantId,
                    contactId: task.contactId ?? undefined,
                    occurredAt: new Date(),
                    payload: { triggerTaskId: task.id, type: task.type },
                    source: 'SYSTEM',
                });
            } else {
                this.logLostCondition(task, 'DONE');
            }
        } catch (error) {
            const fullMessage = error instanceof Error ? error.message : String(error);
            this.logger.error(`Trigger ${task.id} (${task.type}) failed: ${fullMessage}`);
            const safeMessage = `Falha na execução do trigger (${task.type})`;

            const newAttempts = task.attempts + 1;
            if (newAttempts >= task.maxAttempts) {
                const failedResult = await this.prisma.triggerTask.updateMany({
                    where: { id: task.id, status: 'RUNNING', scheduledFor: task.scheduledFor },
                    data: { status: 'FAILED', lastError: safeMessage },
                });

                if (failedResult.count === 1) {
                    this.domainEventEmitter.emit({
                        type: 'TRIGGER_FAILED',
                        tenantId: task.tenantId,
                        contactId: task.contactId ?? undefined,
                        occurredAt: new Date(),
                        payload: { triggerTaskId: task.id, type: task.type, error: safeMessage },
                        source: 'SYSTEM',
                    });
                }
            } else {
                await this.prisma.triggerTask.updateMany({
                    where: { id: task.id, status: 'RUNNING', scheduledFor: task.scheduledFor },
                    data: { status: 'PENDING', lastError: safeMessage },
                });
            }
        }
    }

    /**
     * Envio feito, mas a gravação do resultado não achou a tarefa ainda RUNNING com
     * o scheduledFor antigo (foi reativada por remarcação durante o envio).
     */
    private logLostCondition(task: { id: string; type: string }, status: string): void {
        this.logger.warn(
            `Trigger ${task.id} (${task.type}): envio concluído mas ${status} não foi gravado; tarefa reativada durante o envio`,
        );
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
