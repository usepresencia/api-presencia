import type { CalendarConnection } from './calendar-provider.interface';

export interface ICalendarConnectionRepository {
    findByProfessionalAndProvider(
        tenantId: string,
        professionalProfileId: string,
        provider: 'google' | 'outlook',
    ): Promise<CalendarConnection | null>;

    findById(id: string): Promise<CalendarConnection | null>;

    findByWatchChannel(channelId: string, resourceId: string): Promise<CalendarConnection | null>;

    findByGraphSubscriptionId(subscriptionId: string): Promise<CalendarConnection | null>;

    findAllByProfessional(
        tenantId: string,
        professionalProfileId: string,
    ): Promise<CalendarConnection[]>;

    findAllWithExpiringWatch(before: Date): Promise<CalendarConnection[]>;

    save(conn: CalendarConnection): Promise<void>;

    updateTokens(
        id: string,
        data: { accessToken: string; accessTokenExpiresAt: Date },
    ): Promise<void>;

    updateWatch(
        id: string,
        info: {
            channelId?: string | null;
            resourceId?: string | null;
            subscriptionId?: string | null;
            expiration: Date | null;
        },
    ): Promise<void>;

    delete(id: string): Promise<void>;
}
