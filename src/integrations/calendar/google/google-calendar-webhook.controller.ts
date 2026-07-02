import { Controller, Headers, Inject, Logger, Post } from '@nestjs/common';
import { CALENDAR_CONNECTION_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type { ICalendarConnectionRepository } from '../calendar-connection.repository.interface';
import { GoogleCalendarProvider } from './google-calendar-provider.service';
import { CalendarWebhookProcessorService } from '../shared/calendar-webhook-processor.service';

@Controller('webhook/google/calendar')
export class GoogleCalendarWebhookController {
    private readonly logger = new Logger(GoogleCalendarWebhookController.name);

    constructor(
        @Inject(CALENDAR_CONNECTION_REPOSITORY)
        private readonly repo: ICalendarConnectionRepository,
        private readonly googleProvider: GoogleCalendarProvider,
        private readonly processor: CalendarWebhookProcessorService,
    ) {}

    @Post()
    async handle(
        @Headers('x-goog-channel-id') channelId: string,
        @Headers('x-goog-resource-id') resourceId: string,
    ): Promise<void> {
        if (!channelId || !resourceId) return;
        try {
            const conn = await this.repo.findByWatchChannel(channelId, resourceId);
            if (!conn) return;
            await this.processor.processChanges(conn, this.googleProvider);
        } catch (err) {
            this.logger.error('[GoogleCalendarWebhookController] Falha ao processar webhook', err);
        }
    }
}
