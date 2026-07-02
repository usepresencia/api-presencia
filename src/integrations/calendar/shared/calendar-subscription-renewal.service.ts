import { Injectable, Inject, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { CALENDAR_CONNECTION_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import { CALENDAR_PROVIDERS } from '../calendar-provider.interface';
import type { ICalendarProvider } from '../calendar-provider.interface';
import type { ICalendarConnectionRepository } from '../calendar-connection.repository.interface';

@Injectable()
export class CalendarSubscriptionRenewalService {
    private readonly logger = new Logger(CalendarSubscriptionRenewalService.name);

    constructor(
        private readonly config: ConfigService,
        @Inject(CALENDAR_PROVIDERS) private readonly providers: ICalendarProvider[],
        @Inject(CALENDAR_CONNECTION_REPOSITORY)
        private readonly repo: ICalendarConnectionRepository,
    ) {}

    @Cron('0 3 * * *')
    async renewExpiringWatches(): Promise<void> {
        const in24h = new Date(Date.now() + 24 * 60 * 60 * 1000);
        const expiring = await this.repo.findAllWithExpiringWatch(in24h);

        for (const conn of expiring) {
            const provider = this.providers.find(p => p.provider === conn.provider);
            if (!provider) continue;

            try {
                const webhookBaseUrl =
                    conn.provider === 'google'
                        ? this.config.get<string>('GOOGLE_WEBHOOK_BASE_URL')
                        : this.config.get<string>('WEBHOOK_BASE_URL');
                if (!webhookBaseUrl) continue;

                const webhookPath =
                    conn.provider === 'google'
                        ? '/webhook/google/calendar'
                        : '/webhook/outlook/calendar';

                await provider.renewWatch(conn, `${webhookBaseUrl}${webhookPath}`);
            } catch (err) {
                this.logger.error(
                    `[CalendarSubscriptionRenewalService] Falha ao renovar ${conn.provider} conn ${conn.id}`,
                    err,
                );
            }
        }
    }
}
