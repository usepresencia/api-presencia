import { Injectable, InternalServerErrorException, Logger, Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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

interface MsTokenResponse {
    access_token: string;
    expires_in: number;
    refresh_token?: string;
    token_type: string;
}

@Injectable()
export class OutlookCalendarProvider implements ICalendarProvider {
    readonly provider = 'outlook' as const;
    private readonly logger = new Logger(OutlookCalendarProvider.name);
    private readonly tokenUrl = 'https://login.microsoftonline.com/common/oauth2/v2.0/token';
    private readonly authUrl = 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize';
    // Microsoft Graph limita subscriptions no recurso 'me/events' a no máximo
    // 4230 minutos (~2,94 dias). Usamos uma margem de segurança e renovamos
    // diariamente via CalendarSubscriptionRenewalService.
    private static readonly OUTLOOK_EVENTS_SUBSCRIPTION_MAX_MINUTES = 4200;

    constructor(
        private readonly config: ConfigService,
        @Inject(CALENDAR_CONNECTION_REPOSITORY)
        private readonly repo: ICalendarConnectionRepository,
    ) {}

    getAuthUrl(state: string): string {
        const clientId = this.config.get<string>('OUTLOOK_CLIENT_ID');
        const redirectUri = this.config.get<string>('OUTLOOK_CALENDAR_REDIRECT_URI');
        if (!clientId || !redirectUri) {
            throw new InternalServerErrorException('Integração Outlook Calendar não configurada');
        }
        const params = new URLSearchParams({
            client_id: clientId,
            redirect_uri: redirectUri,
            response_type: 'code',
            scope: 'Calendars.ReadWrite offline_access',
            state,
        });
        return `${this.authUrl}?${params.toString()}`;
    }

    async exchangeCodeForTokens(code: string): Promise<CalendarTokens> {
        const tokens = await this.fetchTokens({
            grant_type: 'authorization_code',
            code,
            redirect_uri: this.config.get<string>('OUTLOOK_CALENDAR_REDIRECT_URI') ?? '',
        });
        const me = await this.fetchMe(tokens.access_token);
        return {
            accessToken: tokens.access_token,
            refreshToken: tokens.refresh_token ?? '',
            expiresAt: new Date(Date.now() + tokens.expires_in * 1000),
            providerUserId: me,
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
        const tokens = await this.fetchTokens({
            grant_type: 'refresh_token',
            refresh_token: conn.refreshToken,
        });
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
        const durationMinutes = appointment.serviceDurationSnapshot ?? 30;
        const end = new Date(appointment.dateTime.getTime() + durationMinutes * 60 * 1000);
        const res = await fetch('https://graph.microsoft.com/v1.0/me/events', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                subject: 'Atendimento Presencia',
                start: { dateTime: appointment.dateTime.toISOString(), timeZone: 'UTC' },
                end: { dateTime: end.toISOString(), timeZone: 'UTC' },
            }),
        });
        if (!res.ok) {
            this.logger.warn(`[OutlookCalendarProvider] Falha ao criar evento: ${res.status}`);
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
        const filter = `start/dateTime le '${to.toISOString()}' and end/dateTime ge '${from.toISOString()}'`;
        const res = await fetch(
            `https://graph.microsoft.com/v1.0/me/events?$filter=${encodeURIComponent(filter)}&$select=id,start,end`,
            { headers: { Authorization: `Bearer ${accessToken}` } },
        );
        if (!res.ok) return [];
        const json = (await res.json()) as {
            value?: Array<{
                id?: string;
                start?: { dateTime?: string };
                end?: { dateTime?: string };
            }>;
        };
        return (json.value ?? [])
            .filter(ev => ev.id && ev.start?.dateTime && ev.end?.dateTime)
            .map(ev => ({
                externalId: ev.id!,
                start: new Date(ev.start!.dateTime!),
                end: new Date(ev.end!.dateTime!),
            }));
    }

    async startWatch(conn: CalendarConnection, webhookUrl: string): Promise<WatchInfo> {
        const accessToken = await this.refreshAccessToken(conn);
        const expiration = new Date(
            Date.now() +
                OutlookCalendarProvider.OUTLOOK_EVENTS_SUBSCRIPTION_MAX_MINUTES * 60 * 1000,
        );
        const res = await fetch('https://graph.microsoft.com/v1.0/subscriptions', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                changeType: 'created,updated,deleted',
                notificationUrl: webhookUrl,
                resource: 'me/events',
                expirationDateTime: expiration.toISOString(),
                includeResourceData: false,
            }),
        });
        if (!res.ok) {
            this.logger.warn(
                `[OutlookCalendarProvider] Falha ao criar subscription: ${res.status}`,
            );
            return { expiration };
        }
        const json = (await res.json()) as { id?: string; expirationDateTime?: string };
        return {
            subscriptionId: json.id,
            expiration: json.expirationDateTime ? new Date(json.expirationDateTime) : expiration,
        };
    }

    async renewWatch(conn: CalendarConnection, webhookUrl: string): Promise<void> {
        if (!conn.watchSubscriptionId) {
            const info = await this.startWatch(conn, webhookUrl);
            await this.repo.updateWatch(conn.id, {
                channelId: null,
                resourceId: null,
                subscriptionId: info.subscriptionId ?? null,
                expiration: info.expiration,
            });
            return;
        }
        const accessToken = await this.refreshAccessToken(conn);
        const newExpiration = new Date(
            Date.now() +
                OutlookCalendarProvider.OUTLOOK_EVENTS_SUBSCRIPTION_MAX_MINUTES * 60 * 1000,
        );
        const res = await fetch(
            `https://graph.microsoft.com/v1.0/subscriptions/${conn.watchSubscriptionId}`,
            {
                method: 'PATCH',
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ expirationDateTime: newExpiration.toISOString() }),
            },
        );
        if (res.ok) {
            await this.repo.updateWatch(conn.id, {
                channelId: null,
                resourceId: null,
                subscriptionId: conn.watchSubscriptionId,
                expiration: newExpiration,
            });
        } else {
            this.logger.warn(`[OutlookCalendarProvider] PATCH subscription falhou, recriando`);
            const info = await this.startWatch(conn, webhookUrl);
            await this.repo.updateWatch(conn.id, {
                channelId: null,
                resourceId: null,
                subscriptionId: info.subscriptionId ?? null,
                expiration: info.expiration,
            });
        }
    }

    /**
     * Microsoft não expõe endpoint público de revogação de refresh token para
     * apps clientes (diferente do Google). A remoção da CalendarConnection já
     * impede a Presencia de usá-lo; revogação completa exige o usuário trocar
     * a senha ou um admin invalidar via Microsoft Graph com permissão elevada.
     */
    async revokeToken(conn: CalendarConnection): Promise<void> {
        this.logger.warn(
            `[OutlookCalendarProvider] Conexão ${conn.id} removida; Microsoft Graph não oferece revogação de refresh token pelo app — o usuário deve revogar manualmente em account.microsoft.com se desejar.`,
        );
    }

    private async fetchTokens(params: Record<string, string>): Promise<MsTokenResponse> {
        const clientId = this.config.get<string>('OUTLOOK_CLIENT_ID');
        const clientSecret = this.config.get<string>('OUTLOOK_CLIENT_SECRET');
        if (!clientId || !clientSecret) {
            throw new InternalServerErrorException('Integração Outlook Calendar não configurada');
        }
        const body = new URLSearchParams({
            client_id: clientId,
            client_secret: clientSecret,
            ...params,
        });
        const res = await fetch(this.tokenUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body,
        });
        if (!res.ok) {
            const text = await res.text();
            this.logger.error(
                `[OutlookCalendarProvider] Falha ao buscar tokens: ${res.status} ${text}`,
            );
            throw new InternalServerErrorException('Falha na autenticação com Outlook');
        }
        return (await res.json()) as MsTokenResponse;
    }

    private async fetchMe(accessToken: string): Promise<string> {
        const res = await fetch('https://graph.microsoft.com/v1.0/me?$select=userPrincipalName', {
            headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!res.ok) return 'outlook-user';
        const json = (await res.json()) as { userPrincipalName?: string };
        return json.userPrincipalName ?? 'outlook-user';
    }
}
