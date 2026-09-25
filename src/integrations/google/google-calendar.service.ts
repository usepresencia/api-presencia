import { Inject, Injectable, Logger } from '@nestjs/common';
import { GoogleOAuthService } from '@/integrations/google/google-oauth.service';
import { GOOGLE_CALENDAR_CONNECTION_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type {
    GoogleCalendarConnection,
    IGoogleCalendarConnectionRepository,
} from '@/shared/model/repositories/google-calendar.repository.interface';
import type { AppointmentEntity } from '@/shared/model/entities/appointment.entity';
import { AGENDA_TIME_ZONE, agendaToInstant } from '@/shared/utils/agenda-clock';

/** Propriedade privada gravada nos eventos criados a partir de agendamentos. */
export const PRESENCIA_APPOINTMENT_PROPERTY = 'presenciaAppointmentId';

// Fallback de 30min se não houver snapshot de duração
const DEFAULT_EVENT_DURATION_MINUTES = 30;

// Limite de segurança contra loop de paginação na busca por agendamento
const MAX_LOOKUP_PAGES = 10;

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
        const body = {
            summary: 'Atendimento Presencia',
            ...this.buildEventTiming(appointment),
            // Marca o evento como agendamento da Presencia: permite achar o evento ao
            // remarcar/cancelar e evita reimportá-lo como bloqueio pelo webhook
            extendedProperties: { private: { [PRESENCIA_APPOINTMENT_PROPERTY]: appointment.id } },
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

    /**
     * Acha o evento do Google criado para o agendamento (pela propriedade privada).
     * Falha HTTP loga warn e devolve null.
     */
    async findEventIdByAppointment(
        connection: GoogleCalendarConnection,
        appointmentId: string,
    ): Promise<string | null> {
        const accessToken = await this.ensureAccessToken(connection);
        const filter = encodeURIComponent(`${PRESENCIA_APPOINTMENT_PROPERTY}=${appointmentId}`);
        const res = await fetch(
            `${this.eventsUrl(connection)}?privateExtendedProperty=${filter}&showDeleted=false&maxResults=1`,
            {
                method: 'GET',
                headers: { Authorization: `Bearer ${accessToken}` },
            },
        );

        if (!res.ok) {
            this.logger.warn(`Failed to find Google Calendar event: ${res.status}`);
            return null;
        }

        const json = (await res.json()) as { items?: Array<{ id?: string }> };
        return json.items?.[0]?.id ?? null;
    }

    /**
     * Lista todos os eventos com a marca do agendamento (pode haver mais de um, ex.:
     * criado de novo após falha na busca). Falha HTTP loga warn e devolve o que já
     * foi lido até então.
     */
    async findEventIdsByAppointment(
        connection: GoogleCalendarConnection,
        appointmentId: string,
    ): Promise<string[]> {
        const accessToken = await this.ensureAccessToken(connection);
        const filter = encodeURIComponent(`${PRESENCIA_APPOINTMENT_PROPERTY}=${appointmentId}`);
        const baseUrl = `${this.eventsUrl(connection)}?privateExtendedProperty=${filter}&showDeleted=false`;
        const ids: string[] = [];
        let pageToken: string | undefined;

        for (let page = 0; page < MAX_LOOKUP_PAGES; page++) {
            const url = pageToken
                ? `${baseUrl}&pageToken=${encodeURIComponent(pageToken)}`
                : baseUrl;
            const res = await fetch(url, {
                method: 'GET',
                headers: { Authorization: `Bearer ${accessToken}` },
            });
            if (!res.ok) {
                this.logger.warn(`Failed to list Google Calendar events: ${res.status}`);
                return ids;
            }

            const json = (await res.json()) as {
                items?: Array<{ id?: string }>;
                nextPageToken?: string;
            };
            for (const item of json.items ?? []) {
                if (item.id) ids.push(item.id);
            }
            if (!json.nextPageToken) break;
            pageToken = json.nextPageToken;
        }

        return ids;
    }

    /** Atualiza início/fim do evento com o horário atual do agendamento. */
    async updateEventFromAppointment(
        connection: GoogleCalendarConnection,
        eventId: string,
        appointment: AppointmentEntity,
    ): Promise<void> {
        const accessToken = await this.ensureAccessToken(connection);
        const res = await fetch(`${this.eventsUrl(connection)}/${encodeURIComponent(eventId)}`, {
            method: 'PATCH',
            headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(this.buildEventTiming(appointment)),
        });

        if (!res.ok) {
            this.logger.warn(`Failed to update Google Calendar event: ${res.status}`);
        }
    }

    /** Apaga o evento. 404/410 (já não existe) contam como sucesso. */
    async deleteEvent(connection: GoogleCalendarConnection, eventId: string): Promise<void> {
        const accessToken = await this.ensureAccessToken(connection);
        const res = await fetch(`${this.eventsUrl(connection)}/${encodeURIComponent(eventId)}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${accessToken}` },
        });

        if (!res.ok && res.status !== 404 && res.status !== 410) {
            this.logger.warn(`Failed to delete Google Calendar event: ${res.status}`);
        }
    }

    private eventsUrl(connection: GoogleCalendarConnection): string {
        return `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(connection.calendarId)}/events`;
    }

    /**
     * Início e fim do evento no Google. O dateTime do agendamento é relógio de
     * parede de Brasília expresso como UTC; o Google espera o instante real.
     */
    private buildEventTiming(appointment: AppointmentEntity): {
        start: { dateTime: string; timeZone: string };
        end: { dateTime: string; timeZone: string };
    } {
        const start = agendaToInstant(appointment.dateTime);
        const durationMinutes =
            appointment.serviceDurationSnapshot ?? DEFAULT_EVENT_DURATION_MINUTES;
        const end = new Date(start.getTime() + durationMinutes * 60 * 1000);
        return {
            start: { dateTime: start.toISOString(), timeZone: AGENDA_TIME_ZONE },
            end: { dateTime: end.toISOString(), timeZone: AGENDA_TIME_ZONE },
        };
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
