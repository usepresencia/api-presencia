import { Injectable, Inject } from '@nestjs/common';
import { CALENDAR_BLOCK_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type { ICalendarBlockRepository } from '@/shared/model/repositories/google-calendar.repository.interface';
import type { CalendarConnection, ICalendarProvider } from '../calendar-provider.interface';

@Injectable()
export class CalendarWebhookProcessorService {
    constructor(
        @Inject(CALENDAR_BLOCK_REPOSITORY)
        private readonly blocks: ICalendarBlockRepository,
    ) {}

    async processChanges(conn: CalendarConnection, provider: ICalendarProvider): Promise<void> {
        const now = new Date();
        const from = new Date(now.getTime() - 24 * 60 * 60 * 1000);
        const to = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
        const events = await provider.fetchEventsInRange(conn, from, to);
        for (const ev of events) {
            await this.blocks.upsertBlock({
                tenantId: conn.tenantId,
                professionalProfileId: conn.professionalProfileId,
                source: conn.provider,
                externalEventId: ev.externalId,
                calendarId: conn.calendarId ?? 'primary',
                start: ev.start,
                end: ev.end,
            });
        }
    }
}
