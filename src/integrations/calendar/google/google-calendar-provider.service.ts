// src/integrations/calendar/google/google-calendar-provider.service.ts

import { Injectable, Logger, Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleOAuthService } from '@/integrations/google/google-oauth.service';
import { CALENDAR_CONNECTION_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type { ICalendarConnectionRepository } from '../calendar-connection.repository.interface';
import type {
    ICalendarProvider,
    CalendarConnection,
    CalendarTokens,
    CalendarEvent,
    WatchInfo,
} from '../calendar-provider.interface';
import type { AppointmentEntity } from '@/shared/model/entities/appointment.entity';

@Injectable()
export class GoogleCalendarProvider implements ICalendarProvider {
    readonly provider = 'google' as const;
    private readonly logger = new Logger(GoogleCalendarProvider.name);

    constructor(
        private readonly oauth: GoogleOAuthService,
        private readonly config: ConfigService,
        @Inject(CALENDAR_CONNECTION_REPOSITORY)
        private readonly repo: ICalendarConnectionRepository,
    ) {}

    getAuthUrl(state: string): string {
        return this.oauth.getAuthUrl(state);
    }

    async exchangeCodeForTokens(code: string): Promise<CalendarTokens> {
        const tokens = await this.oauth.exchangeCodeForTokens(code);
        return {
            accessToken: tokens.access_token,
            refreshToken: tokens.refresh_token ?? '',
            expiresAt: new Date(Date.now() + tokens.expires_in * 1000),
            providerUserId: 'google-user',
            calendarId: 'primary',
        };
    }

    async refreshAccessToken(conn: CalendarConnection): Promise<string> {
        const now = Date.now();
        if (
            conn.accessToken &&
            conn.accessTokenExpiresAt &&
            conn.accessTokenExpiresAt.getTime() > now + 60_000
        ) {
            return conn.accessToken;
        }
        const tokens = await this.oauth.refreshAccessToken(conn.refreshToken);
        const expiresAt = new Date(Date.now() + tokens.expires_in * 1000);
        await this.repo.updateTokens(conn.id, {
            accessToken: tokens.access_token,
            accessTokenExpiresAt: expiresAt,
        });
        return tokens.access_token;
    }

    async createEvent(
        conn: CalendarConnection,
        appointment: AppointmentEntity,
    ): Promise<string | null> {
        const accessToken = await this.refreshAccessToken(conn);
        const calendarId = conn.calendarId ?? 'primary';
        const start = appointment.dateTime.toISOString();
        const durationMinutes = appointment.serviceDurationSnapshot ?? 30;
        const end = new Date(appointment.dateTime.getTime() + durationMinutes * 60 * 1000);
        const res = await fetch(
            `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
            {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    summary: 'Atendimento Presencia',
                    start: { dateTime: start },
                    end: { dateTime: end.toISOString() },
                }),
            },
        );
        if (!res.ok) {
            this.logger.warn(`[GoogleCalendarProvider] Falha ao criar evento: ${res.status}`);
            return null;
        }
        const json = (await res.json()) as { id?: string };
        return json.id ?? null;
    }

    async fetchEventsInRange(
        conn: CalendarConnection,
        from: Date,
        to: Date,
    ): Promise<CalendarEvent[]> {
        const accessToken = await this.refreshAccessToken(conn);
        const calendarId = conn.calendarId ?? 'primary';
        const res = await fetch(
            `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?timeMin=${encodeURIComponent(from.toISOString())}&timeMax=${encodeURIComponent(to.toISOString())}&singleEvents=true`,
            { headers: { Authorization: `Bearer ${accessToken}` } },
        );
        if (!res.ok) return [];
        const json = (await res.json()) as {
            items?: Array<{
                id?: string;
                start?: { dateTime?: string };
                end?: { dateTime?: string };
            }>;
        };
        return (json.items ?? [])
            .filter(ev => ev.id && ev.start?.dateTime && ev.end?.dateTime)
            .map(ev => ({
                externalId: ev.id!,
                start: new Date(ev.start!.dateTime!),
                end: new Date(ev.end!.dateTime!),
            }));
    }

    async startWatch(conn: CalendarConnection, webhookUrl: string): Promise<WatchInfo> {
        const accessToken = await this.refreshAccessToken(conn);
        const calendarId = conn.calendarId ?? 'primary';
        const channelId = `gcal-watch-${conn.id}-${Date.now()}`;
        const res = await fetch(
            `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/watch`,
            {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    id: channelId,
                    type: 'web_hook',
                    address: webhookUrl,
                }),
            },
        );
        if (!res.ok) {
            this.logger.warn(`[GoogleCalendarProvider] Falha ao iniciar watch: ${res.status}`);
            const expiration = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
            return { channelId, expiration };
        }
        const json = (await res.json()) as { resourceId?: string; expiration?: string };
        const expMs = json.expiration
            ? Number(json.expiration)
            : Date.now() + 7 * 24 * 60 * 60 * 1000;
        return {
            channelId,
            resourceId: json.resourceId,
            expiration: new Date(expMs),
        };
    }

    async renewWatch(conn: CalendarConnection, webhookUrl: string): Promise<void> {
        const info = await this.startWatch(conn, webhookUrl);
        await this.repo.updateWatch(conn.id, {
            channelId: info.channelId ?? null,
            resourceId: info.resourceId ?? null,
            subscriptionId: null,
            expiration: info.expiration,
        });
    }

    async revokeToken(conn: CalendarConnection): Promise<void> {
        await this.oauth.revokeToken(conn.refreshToken);
    }
}
