import { Injectable, Inject, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { AppointmentPrismaRepository } from '@/shared/infrastructure/persistence/appointment.prisma.repository';
import { DOMAIN_EVENT_TOPIC, type IDomainEvent } from '@/presencia/domain/domain-event.types';
import { CALENDAR_CONNECTION_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import { CALENDAR_PROVIDERS } from '../calendar-provider.interface';
import type { ICalendarProvider } from '../calendar-provider.interface';
import type { ICalendarConnectionRepository } from '../calendar-connection.repository.interface';

@Injectable()
export class CalendarSyncListener {
    private readonly logger = new Logger(CalendarSyncListener.name);

    constructor(
        private readonly prisma: PrismaService,
        @Inject(CALENDAR_PROVIDERS) private readonly providers: ICalendarProvider[],
        @Inject(CALENDAR_CONNECTION_REPOSITORY)
        private readonly repo: ICalendarConnectionRepository,
    ) {}

    @OnEvent(DOMAIN_EVENT_TOPIC, { async: true })
    async handle(event: IDomainEvent): Promise<void> {
        if (event.type !== 'APPOINTMENT_CREATED' || !event.appointmentId) return;

        try {
            const professionalProfileId = await this.resolveProfessionalProfileId(
                event.appointmentId,
            );
            if (!professionalProfileId) return;

            const aptRepo = new AppointmentPrismaRepository(this.prisma);
            const apt = await aptRepo.findByIdAndProfessionalProfileId(
                event.appointmentId,
                event.tenantId,
                professionalProfileId,
            );
            if (!apt) return;

            for (const provider of this.providers) {
                try {
                    const conn = await this.repo.findByProfessionalAndProvider(
                        event.tenantId,
                        professionalProfileId,
                        provider.provider,
                    );
                    if (!conn) continue;
                    await provider.createEvent(conn, apt);
                } catch (err) {
                    this.logger.error(
                        `[CalendarSyncListener] Falha ao criar evento ${provider.provider}`,
                        err,
                    );
                }
            }
        } catch (error) {
            this.logger.error(
                `[CalendarSyncListener] Falha ao sincronizar agendamento ${event.appointmentId}`,
                error,
            );
        }
    }

    private async resolveProfessionalProfileId(appointmentId: string): Promise<string | null> {
        const row = await this.prisma.appointment.findUnique({
            where: { id: appointmentId },
            select: { professionalProfileId: true },
        });
        return row?.professionalProfileId ?? null;
    }
}
