import { Inject, Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { DOMAIN_EVENT_TOPIC, type IDomainEvent } from '@/presencia/domain/domain-event.types';
import { GoogleCalendarService } from '@/integrations/google/google-calendar.service';
import { GOOGLE_CALENDAR_CONNECTION_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type { IGoogleCalendarConnectionRepository } from '@/shared/model/repositories/google-calendar.repository.interface';
import { AppointmentPrismaRepository } from '@/shared/infrastructure/persistence/appointment.prisma.repository';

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
        if (event.type !== 'APPOINTMENT_CREATED' || !event.appointmentId) return;

        try {
            const aptRepo = new AppointmentPrismaRepository(this.prisma);
            const apt = await aptRepo.findByIdAndProfessionalProfileId(
                event.appointmentId,
                event.tenantId,
                // professionalProfileId será resolvido via select direto abaixo
                await this.resolveProfessionalProfileId(event.appointmentId),
            );
            if (!apt) return;

            const professionalProfileId = apt.professionalProfileId;
            const connection = await this.connections.findByProfessionalProfileId(
                event.tenantId,
                professionalProfileId,
            );
            if (!connection) return;

            await this.googleCalendar.createEventFromAppointment(apt, connection);
        } catch (error) {
            this.logger.error(
                `Failed to sync appointment ${event.appointmentId} to Google Calendar: ${
                    error instanceof Error ? error.message : String(error)
                }`,
            );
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
