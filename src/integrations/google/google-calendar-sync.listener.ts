import { Inject, Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { DOMAIN_EVENT_TOPIC, type IDomainEvent } from '@/presencia/domain/domain-event.types';
import { GoogleCalendarService } from '@/integrations/google/google-calendar.service';
import { GOOGLE_CALENDAR_CONNECTION_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type {
    GoogleCalendarConnection,
    IGoogleCalendarConnectionRepository,
} from '@/shared/model/repositories/google-calendar.repository.interface';
import { AppointmentPrismaRepository } from '@/shared/infrastructure/persistence/appointment.prisma.repository';
import { AppointmentStatus } from '@/shared/model/value-objects/appointment-status.vo';

// Eventos de agendamento refletidos no Google Calendar
const SYNCED_EVENTS: ReadonlySet<IDomainEvent['type']> = new Set([
    'APPOINTMENT_CREATED',
    'APPOINTMENT_RESCHEDULED',
    'APPOINTMENT_CANCELLED',
]);

@Injectable()
export class GoogleCalendarSyncListener {
    private readonly logger = new Logger(GoogleCalendarSyncListener.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly googleCalendar: GoogleCalendarService,
        @Inject(GOOGLE_CALENDAR_CONNECTION_REPOSITORY)
        private readonly connections: IGoogleCalendarConnectionRepository,
    ) {}

    @OnEvent(DOMAIN_EVENT_TOPIC, { async: true })
    async handle(event: IDomainEvent): Promise<void> {
        if (!SYNCED_EVENTS.has(event.type) || !event.appointmentId) return;

        try {
            // Sempre relê o agendamento: a remarcação usa o dateTime atual do banco
            const aptRepo = new AppointmentPrismaRepository(this.prisma);
            const apt = await aptRepo.findByIdAndProfessionalProfileId(
                event.appointmentId,
                event.tenantId,
                await this.resolveProfessionalProfileId(event.appointmentId),
            );
            if (!apt) return;

            const connection = await this.connections.findByProfessionalProfileId(
                event.tenantId,
                apt.professionalProfileId,
            );
            if (!connection) return;

            // Agendamento já cancelado no banco (eventos fora de ordem): nunca cria
            // nem atualiza evento; só garante que nada dele fique no Google
            const cancelled = apt.status === AppointmentStatus.cancelled;

            switch (event.type) {
                case 'APPOINTMENT_CREATED':
                    if (cancelled) return;
                    await this.googleCalendar.createEventFromAppointment(apt, connection);
                    return;
                case 'APPOINTMENT_RESCHEDULED': {
                    if (cancelled) {
                        await this.deleteAllEvents(connection, apt.id);
                        return;
                    }
                    const eventId = await this.googleCalendar.findEventIdByAppointment(
                        connection,
                        apt.id,
                    );
                    if (eventId) {
                        await this.googleCalendar.updateEventFromAppointment(
                            connection,
                            eventId,
                            apt,
                        );
                    } else {
                        await this.googleCalendar.createEventFromAppointment(apt, connection);
                    }
                    return;
                }
                case 'APPOINTMENT_CANCELLED':
                    await this.deleteAllEvents(connection, apt.id);
                    return;
            }
        } catch (error) {
            this.logger.error(
                `Failed to sync appointment ${event.appointmentId} (${event.type}) to Google Calendar: ${
                    error instanceof Error ? error.message : String(error)
                }`,
            );
        }
    }

    /** Apaga todos os eventos do Google com a marca do agendamento. */
    private async deleteAllEvents(
        connection: GoogleCalendarConnection,
        appointmentId: string,
    ): Promise<void> {
        const eventIds = await this.googleCalendar.findEventIdsByAppointment(
            connection,
            appointmentId,
        );
        for (const eventId of eventIds) {
            await this.googleCalendar.deleteEvent(connection, eventId);
        }
    }

    private async resolveProfessionalProfileId(appointmentId: string): Promise<string> {
        const row = await this.prisma.appointment.findUnique({
            where: { id: appointmentId },
            select: { professionalProfileId: true },
        });
        return row?.professionalProfileId ?? '';
    }
}
