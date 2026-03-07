import { Controller, Headers, Inject, Post } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import {
    CALENDAR_BLOCK_REPOSITORY,
    GOOGLE_CALENDAR_CONNECTION_REPOSITORY,
} from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type {
    GoogleCalendarConnection,
    ICalendarBlockRepository,
    IGoogleCalendarConnectionRepository,
} from '@/shared/model/repositories/google-calendar.repository.interface';
import { GoogleCalendarService } from '@/integrations/google/google-calendar.service';

@Controller('webhook/google/calendar')
export class GoogleCalendarWebhookController {
    constructor(
        private readonly prisma: PrismaService,
        @Inject(GOOGLE_CALENDAR_CONNECTION_REPOSITORY)
        private readonly connections: IGoogleCalendarConnectionRepository,
        @Inject(CALENDAR_BLOCK_REPOSITORY)
        private readonly blocks: ICalendarBlockRepository,
        private readonly googleCalendar: GoogleCalendarService,
    ) {}

    @Post()
    async handle(
        @Headers('x-goog-channel-id') channelId: string,
        @Headers('x-goog-resource-id') resourceId: string,
    ): Promise<void> {
        if (!channelId || !resourceId) {
            return;
        }

        const connection = await this.prisma.googleCalendarConnection.findFirst({
            where: {
                watchChannelId: channelId,
                watchResourceId: resourceId,
            },
        });
        if (!connection) return;

        const conn = connection as GoogleCalendarConnection;
        const now = new Date();
        const timeMin = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
        const timeMax = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();

        const accessToken = await this.googleCalendar.ensureAccessToken(conn);

        const eventsRes = await fetch(
            `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(conn.calendarId)}/events?timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}&singleEvents=true`,
            {
                method: 'GET',
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                },
            },
        );
        if (!eventsRes.ok) {
            return;
        }
        const eventsJson = (await eventsRes.json()) as {
            items?: Array<{
                id?: string;
                start?: { dateTime?: string };
                end?: { dateTime?: string };
            }>;
        };

        if (!eventsJson.items) return;

        for (const ev of eventsJson.items) {
            if (!ev.id || !ev.start?.dateTime || !ev.end?.dateTime) continue;
            await this.blocks.upsertBlock({
                tenantId: connection.tenantId,
                professionalProfileId: connection.professionalProfileId,
                source: 'google',
                externalEventId: ev.id,
                calendarId: connection.calendarId,
                start: new Date(ev.start.dateTime),
                end: new Date(ev.end.dateTime),
            });
        }
    }
}
