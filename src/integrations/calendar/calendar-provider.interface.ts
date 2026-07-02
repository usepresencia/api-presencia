import type { AppointmentEntity } from '@/shared/model/entities/appointment.entity';

export interface CalendarConnection {
    id: string;
    tenantId: string;
    professionalProfileId: string;
    provider: 'google' | 'outlook';
    refreshToken: string;
    accessToken: string | null;
    accessTokenExpiresAt: Date | null;
    providerUserId: string | null;
    calendarId: string | null;
    watchChannelId: string | null;
    watchResourceId: string | null;
    watchSubscriptionId: string | null;
    watchExpiration: Date | null;
}

export interface CalendarTokens {
    accessToken: string;
    refreshToken: string;
    expiresAt: Date;
    providerUserId: string;
    calendarId?: string;
}

export interface CalendarEvent {
    externalId: string;
    start: Date;
    end: Date;
}

export interface WatchInfo {
    channelId?: string;
    resourceId?: string;
    subscriptionId?: string;
    expiration: Date;
}

export interface ICalendarProvider {
    readonly provider: 'google' | 'outlook';
    getAuthUrl(state: string): string;
    exchangeCodeForTokens(code: string): Promise<CalendarTokens>;
    refreshAccessToken(conn: CalendarConnection): Promise<string>;
    createEvent(conn: CalendarConnection, appointment: AppointmentEntity): Promise<string | null>;
    fetchEventsInRange(conn: CalendarConnection, from: Date, to: Date): Promise<CalendarEvent[]>;
    startWatch(conn: CalendarConnection, webhookUrl: string): Promise<WatchInfo>;
    renewWatch(conn: CalendarConnection, webhookUrl: string): Promise<void>;
    revokeToken(conn: CalendarConnection): Promise<void>;
}

export const CALENDAR_PROVIDERS = Symbol('ICalendarProvider[]');
