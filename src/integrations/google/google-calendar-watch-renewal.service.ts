import { Injectable, Logger, Inject } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { GOOGLE_CALENDAR_CONNECTION_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type { IGoogleCalendarConnectionRepository } from '@/shared/model/repositories/google-calendar.repository.interface';
import { GoogleCalendarService } from '@/integrations/google/google-calendar.service';
import { AGENDA_TIME_ZONE } from '@/shared/utils/agenda-clock';

@Injectable()
export class GoogleCalendarWatchRenewalService {
    private readonly logger = new Logger(GoogleCalendarWatchRenewalService.name);

    constructor(
        @Inject(GOOGLE_CALENDAR_CONNECTION_REPOSITORY)
        private readonly connections: IGoogleCalendarConnectionRepository,
        private readonly googleCalendar: GoogleCalendarService,
        private readonly config: ConfigService,
    ) {}

    @Cron('0 3 * * *', { timeZone: AGENDA_TIME_ZONE })
    async renewExpiringWatches(): Promise<void> {
        const webhookBaseUrl = this.config.get<string>('GOOGLE_WEBHOOK_BASE_URL');
        if (!webhookBaseUrl) return;

        const in24h = new Date(Date.now() + 24 * 60 * 60 * 1000);
        const expiring = await this.connections.findAllWithExpiringWatch(in24h);

        if (expiring.length === 0) return;

        this.logger.log(`Renovando ${expiring.length} watch(es) Google Calendar`);
        const callbackUrl = `${webhookBaseUrl}/webhook/google/calendar`;

        for (const conn of expiring) {
            try {
                await this.googleCalendar.startWatch(conn, callbackUrl);
                this.logger.log(`Watch renovado: ${conn.id}`);
            } catch (err) {
                this.logger.error(`Falha ao renovar watch ${conn.id}`, err);
            }
        }
    }
}
