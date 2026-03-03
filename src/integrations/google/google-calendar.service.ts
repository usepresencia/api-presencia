import { Inject, Injectable, Logger } from '@nestjs/common';
import { GoogleOAuthService } from '@/integrations/google/google-oauth.service';
import { GOOGLE_CALENDAR_CONNECTION_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type {
    GoogleCalendarConnection,
    IGoogleCalendarConnectionRepository,
} from '@/shared/model/repositories/google-calendar.repository.interface';
import type { AppointmentEntity } from '@/shared/model/entities/appointment.entity';

@Injectable()
export class GoogleCalendarService {
    private readonly logger = new Logger(GoogleCalendarService.name);

    constructor(
        private readonly oauth: GoogleOAuthService,
        @Inject(GOOGLE_CALENDAR_CONNECTION_REPOSITORY)
        private readonly connections: IGoogleCalendarConnectionRepository,
    ) {}

    async getConnectionForProfessional(
        tenantId: string,
        professionalProfileId: string,
    ): Promise<GoogleCalendarConnection | null> {
        return this.connections.findByProfessionalProfileId(tenantId, professionalProfileId);
    }

    async ensureAccessToken(connection: GoogleCalendarConnection): Promise<string> {
        const now = Date.now();
        if (
            connection.accessToken &&
            connection.accessTokenExpiresAt &&
            connection.accessTokenExpiresAt.getTime() > now + 60_000
        ) {
            return connection.accessToken;
        }

        const tokens = await this.oauth.refreshAccessToken(connection.refreshToken);
        const expiresAt = new Date(Date.now() + tokens.expires_in * 1000);
        await this.connections.updateTokens(connection.id, {
            accessToken: tokens.access_token,
            accessTokenExpiresAt: expiresAt,
        });
        return tokens.access_token;
    }

    async createEventFromAppointment(
        appointment: AppointmentEntity,
        connection: GoogleCalendarConnection,
    ): Promise<{ eventId: string } | null> {
        const accessToken = await this.ensureAccessToken(connection);
        const start = appointment.dateTime.toISOString();
        // Fallback de 30min se não houver snapshot de duração
        const durationMinutes = appointment.serviceDurationSnapshot ?? 30;
        const end = new Date(appointment.dateTime.getTime() + durationMinutes * 60 * 1000);
        const body = {
            summary: 'Atendimento AgendaFlow',
            start: { dateTime: start },
            end: { dateTime: end.toISOString() },
        };

        const res = await fetch(
            `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(connection.calendarId)}/events`,
            {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(body),
            },
        );

        if (!res.ok) {
            this.logger.warn(`Failed to create Google Calendar event: ${res.status}`);
            return null;
        }

        const json = (await res.json()) as { id?: string };
        return json.id ? { eventId: json.id } : null;
    }

    async startWatch(connection: GoogleCalendarConnection, callbackUrl: string): Promise<void> {
        const accessToken = await this.ensureAccessToken(connection);
        const channelId = `gcal-watch-${connection.id}-${Date.now()}`;
        const body = {
            id: channelId,
            type: 'web_hook',
            address: callbackUrl,
        };

        const res = await fetch(
            `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(connection.calendarId)}/events/watch`,
            {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(body),
            },
        );

        if (!res.ok) {
            this.logger.warn(`Failed to start Google Calendar watch: ${res.status}`);
            return;
        }

        const json = (await res.json()) as { resourceId?: string; expiration?: string };
        const expirationMs = json.expiration ? Number(json.expiration) : undefined;
        await this.connections.save({
            ...connection,
            watchChannelId: channelId,
            watchResourceId: json.resourceId ?? null,
            watchExpiration: expirationMs ? new Date(expirationMs) : null,
        });
    }
}
