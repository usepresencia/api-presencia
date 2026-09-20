/**
 * AutomationActivityListener
 *
 * Registra em `AutomationActivityEvent` as ações de agendamento que a IA
 * executa (criar/confirmar/cancelar/remarcar), para alimentar o card
 * "Minha recepção" do painel do profissional.
 *
 * Antes deste listener, nada escrevia nessa tabela em runtime — só existia
 * o lado de leitura (`AppointmentsService.getAutomationActivity`) e um seed
 * de demonstração, então o card ficava sempre vazio para atividade real.
 *
 * @module presencia/application/events
 */
import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { DOMAIN_EVENT_TOPIC, type IDomainEvent } from '../../domain/domain-event.types';

const TRACKED_EVENT_TYPES = new Set([
    'APPOINTMENT_CREATED',
    'APPOINTMENT_CONFIRMED',
    'APPOINTMENT_CANCELLED',
    'APPOINTMENT_RESCHEDULED',
]);

function formatDateTime(date: Date): string {
    return date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

@Injectable()
export class AutomationActivityListener {
    private readonly logger = new Logger(AutomationActivityListener.name);

    constructor(private readonly prisma: PrismaService) {}

    @OnEvent(DOMAIN_EVENT_TOPIC, { async: true })
    async handle(event: IDomainEvent): Promise<void> {
        if (!TRACKED_EVENT_TYPES.has(event.type) || !event.appointmentId) return;

        try {
            const apt = await this.prisma.appointment.findUnique({
                where: { id: event.appointmentId },
                select: {
                    professionalProfileId: true,
                    serviceNameSnapshot: true,
                    dateTime: true,
                    contact: { select: { name: true } },
                    service: { select: { name: true } },
                },
            });
            if (!apt) return;

            const contactName = apt.contact?.name ?? 'Cliente';
            const serviceName = apt.serviceNameSnapshot ?? apt.service?.name ?? 'Atendimento';
            const description = this.buildDescription(
                event,
                contactName,
                serviceName,
                apt.dateTime,
            );
            if (!description) return;

            await this.prisma.automationActivityEvent.create({
                data: {
                    tenantId: event.tenantId,
                    professionalProfileId: apt.professionalProfileId,
                    occurredAt: event.occurredAt,
                    description,
                    channel: event.source,
                },
            });
        } catch (error) {
            // Não propagar — a atividade da recepção é informativa, não pode
            // derrubar o fluxo de agendamento por falha nesse registro.
            this.logger.error(
                `[AUTOMATION_ACTIVITY_ERROR]: Failed to record activity for appointment ${event.appointmentId}: ${
                    error instanceof Error ? error.message : String(error)
                }`,
            );
        }
    }

    private buildDescription(
        event: IDomainEvent,
        contactName: string,
        serviceName: string,
        dateTime: Date,
    ): string | null {
        switch (event.type) {
            case 'APPOINTMENT_CREATED':
                return `Agendamento criado: ${serviceName} para ${contactName} em ${formatDateTime(dateTime)}`;
            case 'APPOINTMENT_CONFIRMED':
                return `Agendamento confirmado: ${serviceName} para ${contactName} em ${formatDateTime(dateTime)}`;
            case 'APPOINTMENT_CANCELLED':
                return `Agendamento cancelado: ${serviceName} para ${contactName}`;
            case 'APPOINTMENT_RESCHEDULED': {
                const newDateTime = (event.payload as { newDateTime?: string })?.newDateTime;
                const when = newDateTime
                    ? formatDateTime(new Date(newDateTime))
                    : formatDateTime(dateTime);
                return `Agendamento remarcado: ${serviceName} para ${contactName} para ${when}`;
            }
            default:
                return null;
        }
    }
}
