import { Inject, Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { type TriggerType } from '@prisma/client';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { DOMAIN_EVENT_TOPIC, type IDomainEvent } from '../../domain/domain-event.types';
import { DomainEventEmitterService } from '../events/domain-event-emitter.service';
import { USER_NOTIFICATION_PREFERENCES_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type { IUserNotificationPreferencesRepository } from '@/shared/model/repositories/user-notification-preferences.repository.interface';
import { agendaNow, agendaToInstant } from '@/shared/utils/agenda-clock';
import type { TriggerStatus } from '../../domain/trigger.types';

/**
 * Estados terminais de TriggerTask (nem PENDING nem RUNNING): uma tarefa nesse
 * estado nao vai mais ser processada pra essa idempotencyKey a menos que seja
 * reativada explicitamente.
 */
const TERMINAL_TRIGGER_STATUSES: readonly TriggerStatus[] = [
    'DONE',
    'FAILED',
    'CANCELLED',
    'SKIPPED',
    'SUPPRESSED',
    'EXPIRED',
];

type CancellationReason =
    | 'appointment_cancelled'
    | 'appointment_no_show'
    | 'appointment_rescheduled'
    | 'appointment_completed';

@Injectable()
export class TriggerEvaluationListener {
    private readonly logger = new Logger(TriggerEvaluationListener.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly domainEventEmitter: DomainEventEmitterService,
        @Inject(USER_NOTIFICATION_PREFERENCES_REPOSITORY)
        private readonly userPrefsRepo: IUserNotificationPreferencesRepository,
    ) {}

    @OnEvent(DOMAIN_EVENT_TOPIC, { async: true })
    async handle(event: IDomainEvent): Promise<void> {
        try {
            switch (event.type) {
                case 'APPOINTMENT_CREATED':
                    await this.onAppointmentCreated(event);
                    break;
                case 'APPOINTMENT_COMPLETED':
                    await this.onAppointmentCompleted(event);
                    break;
                case 'APPOINTMENT_CANCELLED':
                    await this.cancelPendingTasksForAppointment(
                        event.appointmentId,
                        'appointment_cancelled',
                    );
                    break;
                case 'APPOINTMENT_NO_SHOW':
                    await this.cancelPendingTasksForAppointment(
                        event.appointmentId,
                        'appointment_no_show',
                    );
                    break;
                case 'APPOINTMENT_RESCHEDULED':
                    await this.onAppointmentRescheduled(event);
                    break;
                default:
                    break;
            }
        } catch (error) {
            this.logger.error(
                `Trigger evaluation failed for ${event.type}: ${error instanceof Error ? error.message : String(error)}`,
            );
        }
    }

    private async onAppointmentCreated(event: IDomainEvent): Promise<void> {
        const appointmentId = event.appointmentId;
        const dateTime = event.payload.dateTime as string | undefined;
        if (!appointmentId || !dateTime) return;

        const appointment = await this.prisma.appointment.findUnique({
            where: { id: appointmentId },
            select: {
                professionalProfile: {
                    select: { userId: true },
                },
            },
        });
        const userId = appointment?.professionalProfile?.userId;

        let allowReminders = true;
        if (userId) {
            const prefs = await this.userPrefsRepo.findByUserId(userId as string);
            allowReminders = prefs?.receiveRemindersOnConfirm ?? true;
        }

        const appointmentDate = new Date(dateTime);
        // appointmentDate e horario de agenda (parede de Brasilia como UTC); os
        // lembretes sao TriggerTask.scheduledFor, comparado com instante real.
        const appointmentInstant = agendaToInstant(appointmentDate);

        const reminder24h = new Date(appointmentInstant.getTime() - 24 * 60 * 60 * 1000);
        const reminder2h = new Date(appointmentInstant.getTime() - 2 * 60 * 60 * 1000);
        const now = new Date();

        const tasks: Array<{
            tenantId: string;
            contactId: string | null;
            appointmentId: string;
            type: TriggerType;
            scheduledFor: Date;
            idempotencyKey: string;
            payload: object;
        }> = [];

        if (allowReminders && reminder24h > now) {
            tasks.push({
                tenantId: event.tenantId,
                contactId: event.contactId ?? null,
                appointmentId,
                type: 'REMINDER_24H',
                scheduledFor: reminder24h,
                idempotencyKey: `REMINDER_24H:${appointmentId}`,
                payload: { dateTime, appointmentId },
            });
        }

        if (allowReminders && reminder2h > now) {
            tasks.push({
                tenantId: event.tenantId,
                contactId: event.contactId ?? null,
                appointmentId,
                type: 'REMINDER_2H',
                scheduledFor: reminder2h,
                idempotencyKey: `REMINDER_2H:${appointmentId}`,
                payload: { dateTime, appointmentId },
            });
        }

        const snapshot = event.contactId
            ? await this.prisma.contactBehaviorSnapshot.findUnique({
                  where: { contactId: event.contactId },
                  select: { reliabilityScore: true },
              })
            : null;

        if (snapshot && snapshot.reliabilityScore < 0.7) {
            const confirmation48h = new Date(appointmentInstant.getTime() - 48 * 60 * 60 * 1000);
            if (confirmation48h > now) {
                tasks.push({
                    tenantId: event.tenantId,
                    contactId: event.contactId ?? null,
                    appointmentId,
                    type: 'ACTIVE_CONFIRMATION',
                    scheduledFor: confirmation48h,
                    idempotencyKey: `ACTIVE_CONFIRMATION:${appointmentId}`,
                    payload: {
                        dateTime,
                        appointmentId,
                        reliabilityScore: snapshot.reliabilityScore,
                    },
                });
            }
        }

        for (const task of tasks) {
            await this.upsertTriggerTask(task, 'created');
        }
    }

    /**
     * Cria a tarefa se a idempotencyKey ainda nao existir. Se ja existir uma
     * linha, o que fazer depende de por que estamos chamando isso:
     *
     * - mode 'created': create-if-absent simples. So acontece uma vez por
     *   agendamento, entao uma linha existente (PENDING, DONE, CANCELLED etc)
     *   fica como esta: nada legitimamente reemite APPOINTMENT_CREATED pro
     *   mesmo agendamento, e reativar uma linha CANCELLED aqui poderia trazer
     *   de volta lembretes de um agendamento que foi cancelado.
     * - mode 'rescheduled': o horario do agendamento mudou, entao a linha
     *   antiga (parede, terminal ou RUNNING) nao serve mais pro novo horario.
     *   Qualquer estado terminal (CANCELLED, DONE, FAILED, SKIPPED,
     *   SUPPRESSED, EXPIRED) e reativado pro novo horario, uma linha ainda
     *   PENDING tem o scheduledFor/payload atualizado pro novo horario em vez
     *   de manter o antigo, e uma linha RUNNING (envio em andamento agora
     *   mesmo) tambem e reativada: o executor so grava o resultado desse
     *   envio de forma condicional a { status: 'RUNNING', scheduledFor: valor
     *   antigo }, entao esse update muda o scheduledFor, o executor perde a
     *   condicao quando for gravar o resultado, e o envio velho nao
     *   sobrescreve o novo agendamento.
     */
    private async upsertTriggerTask(
        task: {
            tenantId: string;
            contactId: string | null;
            appointmentId: string;
            type: TriggerType;
            scheduledFor: Date;
            idempotencyKey: string;
            payload: object;
        },
        mode: 'created' | 'rescheduled',
    ): Promise<void> {
        const existing = await this.prisma.triggerTask.findUnique({
            where: { idempotencyKey: task.idempotencyKey },
        });

        if (!existing) {
            await this.prisma.triggerTask.create({ data: task });
            return;
        }

        const shouldReactivate =
            mode === 'rescheduled' &&
            (existing.status === 'PENDING' ||
                existing.status === 'RUNNING' ||
                TERMINAL_TRIGGER_STATUSES.includes(existing.status as TriggerStatus));

        if (shouldReactivate) {
            await this.prisma.triggerTask.update({
                where: { idempotencyKey: task.idempotencyKey },
                data: {
                    status: 'PENDING',
                    scheduledFor: task.scheduledFor,
                    payload: task.payload,
                    attempts: 0,
                    lastError: null,
                    executedAt: null,
                },
            });
        }
    }

    private async onAppointmentCompleted(event: IDomainEvent): Promise<void> {
        const appointmentId = event.appointmentId;
        if (!appointmentId) return;

        const dateTime = event.payload.dateTime as string | undefined;
        // dateTime e horario de agenda (parede de Brasilia como UTC); o feedback
        // e agendado 2h depois do instante real do atendimento. Se o atendimento
        // so for finalizado no sistema bem depois (atraso no fechamento), usa o
        // instante real de agora pra nao criar uma tarefa ja expirada.
        const scheduledFor = dateTime
            ? new Date(
                  Math.max(
                      Date.now(),
                      agendaToInstant(new Date(dateTime)).getTime() + 2 * 60 * 60 * 1000,
                  ),
              )
            : new Date(Date.now() + 2 * 60 * 60 * 1000);

        const feedbackKey = `POST_VISIT_FEEDBACK:${appointmentId}`;
        const existsFeedback = await this.prisma.triggerTask.findUnique({
            where: { idempotencyKey: feedbackKey },
        });
        if (!existsFeedback) {
            await this.prisma.triggerTask.create({
                data: {
                    tenantId: event.tenantId,
                    contactId: event.contactId ?? null,
                    appointmentId,
                    type: 'POST_VISIT_FEEDBACK',
                    scheduledFor,
                    idempotencyKey: feedbackKey,
                    payload: { appointmentId },
                },
            });
        }

        const signalKey = `POST_VISIT_PRO_SIGNAL:${appointmentId}`;
        const existsSignal = await this.prisma.triggerTask.findUnique({
            where: { idempotencyKey: signalKey },
        });
        if (!existsSignal) {
            await this.prisma.triggerTask.create({
                data: {
                    tenantId: event.tenantId,
                    contactId: event.contactId ?? null,
                    appointmentId,
                    type: 'POST_VISIT_PRO_SIGNAL',
                    scheduledFor: new Date(),
                    idempotencyKey: signalKey,
                    payload: { appointmentId },
                },
            });
        }

        await this.cancelPendingTasksForAppointment(appointmentId, 'appointment_completed');

        if (event.contactId) {
            const snapshot = await this.prisma.contactBehaviorSnapshot.findUnique({
                where: { contactId: event.contactId },
                select: { isRecurrent: true, avgDaysBetweenVisits: true },
            });

            if (snapshot?.isRecurrent && snapshot.avgDaysBetweenVisits) {
                const suggestDays = Math.max(1, snapshot.avgDaysBetweenVisits - 3);
                const suggestDate = new Date(Date.now() + suggestDays * 24 * 60 * 60 * 1000);
                const recurrenceKey = `RECURRENCE_SUGGEST:${event.contactId}:${appointmentId}`;

                const existsRecurrence = await this.prisma.triggerTask.findUnique({
                    where: { idempotencyKey: recurrenceKey },
                });
                if (!existsRecurrence) {
                    await this.prisma.triggerTask.create({
                        data: {
                            tenantId: event.tenantId,
                            contactId: event.contactId,
                            appointmentId,
                            type: 'RECURRENCE_SUGGEST',
                            scheduledFor: suggestDate,
                            idempotencyKey: recurrenceKey,
                            priority: -1,
                            payload: { avgDaysBetweenVisits: snapshot.avgDaysBetweenVisits },
                        },
                    });
                }
            }
        }
    }

    private async cancelPendingTasksForAppointment(
        appointmentId: string | null | undefined,
        reason: CancellationReason,
    ): Promise<void> {
        if (!appointmentId) return;
        const tasks = await this.prisma.triggerTask.findMany({
            where: { appointmentId, status: 'PENDING' },
            select: { id: true, type: true, tenantId: true, contactId: true },
        });
        for (const task of tasks) {
            this.domainEventEmitter.emit({
                type: 'TRIGGER_CANCELLED',
                tenantId: task.tenantId,
                contactId: task.contactId ?? undefined,
                occurredAt: new Date(),
                payload: { triggerTaskId: task.id, type: task.type, reason },
                source: 'SYSTEM',
            });
        }
        await this.prisma.triggerTask.updateMany({
            where: { appointmentId, status: 'PENDING' },
            data: { status: 'CANCELLED' },
        });
    }

    private async onAppointmentRescheduled(event: IDomainEvent): Promise<void> {
        const appointmentId = event.appointmentId;
        const newDateTime = event.payload.newDateTime as string | undefined;
        if (!appointmentId || !newDateTime) return;

        await this.cancelPendingTasksForAppointment(appointmentId, 'appointment_rescheduled');

        const appointmentDate = new Date(newDateTime);
        if (isNaN(appointmentDate.getTime()) || appointmentDate <= agendaNow()) return;
        // appointmentDate e horario de agenda (parede de Brasilia como UTC); os
        // lembretes sao TriggerTask.scheduledFor, comparado com instante real.
        const appointmentInstant = agendaToInstant(appointmentDate);

        const appointment = await this.prisma.appointment.findUnique({
            where: { id: appointmentId },
            select: {
                professionalProfile: { select: { userId: true } },
            },
        });
        const userId = appointment?.professionalProfile?.userId;
        let allowReminders = true;
        if (userId) {
            const prefs = await this.userPrefsRepo.findByUserId(userId as string);
            allowReminders = prefs?.receiveRemindersOnConfirm ?? true;
        }

        const reminder24h = new Date(appointmentInstant.getTime() - 24 * 60 * 60 * 1000);
        const reminder2h = new Date(appointmentInstant.getTime() - 2 * 60 * 60 * 1000);
        const now = new Date();

        const tasks: Array<{
            tenantId: string;
            contactId: string | null;
            appointmentId: string;
            type: TriggerType;
            scheduledFor: Date;
            idempotencyKey: string;
            payload: object;
        }> = [];

        if (allowReminders && reminder24h > now) {
            tasks.push({
                tenantId: event.tenantId,
                contactId: event.contactId ?? null,
                appointmentId,
                type: 'REMINDER_24H',
                scheduledFor: reminder24h,
                idempotencyKey: `REMINDER_24H:${appointmentId}`,
                payload: { dateTime: newDateTime, appointmentId },
            });
        }
        if (allowReminders && reminder2h > now) {
            tasks.push({
                tenantId: event.tenantId,
                contactId: event.contactId ?? null,
                appointmentId,
                type: 'REMINDER_2H',
                scheduledFor: reminder2h,
                idempotencyKey: `REMINDER_2H:${appointmentId}`,
                payload: { dateTime: newDateTime, appointmentId },
            });
        }

        const snapshot = event.contactId
            ? await this.prisma.contactBehaviorSnapshot.findUnique({
                  where: { contactId: event.contactId },
                  select: { reliabilityScore: true },
              })
            : null;
        if (snapshot && snapshot.reliabilityScore < 0.7) {
            const confirmation48h = new Date(appointmentInstant.getTime() - 48 * 60 * 60 * 1000);
            if (confirmation48h > now) {
                tasks.push({
                    tenantId: event.tenantId,
                    contactId: event.contactId ?? null,
                    appointmentId,
                    type: 'ACTIVE_CONFIRMATION',
                    scheduledFor: confirmation48h,
                    idempotencyKey: `ACTIVE_CONFIRMATION:${appointmentId}`,
                    payload: {
                        dateTime: newDateTime,
                        appointmentId,
                        reliabilityScore: snapshot.reliabilityScore,
                    },
                });
            }
        }

        for (const task of tasks) {
            await this.upsertTriggerTask(task, 'rescheduled');
        }
    }
}
