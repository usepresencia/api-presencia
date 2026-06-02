export interface GoogleCalendarConnection {
    id: string;
    tenantId: string;
    professionalProfileId: string;
    googleUserId: string;
    refreshToken: string;
    accessToken: string | null;
    accessTokenExpiresAt: Date | null;
    calendarId: string;
    watchChannelId: string | null;
    watchResourceId: string | null;
    watchExpiration: Date | null;
}

export interface CalendarBlock {
    id: string;
    tenantId: string;
    professionalProfileId: string;
    source: string;
    externalEventId: string;
    calendarId: string;
    start: Date;
    end: Date;
}

export interface IGoogleCalendarConnectionRepository {
    findByProfessionalProfileId(
        tenantId: string,
        professionalProfileId: string,
    ): Promise<GoogleCalendarConnection | null>;

    findById(id: string): Promise<GoogleCalendarConnection | null>;

    save(connection: GoogleCalendarConnection): Promise<void>;

    updateTokens(
        id: string,
        data: { accessToken: string; accessTokenExpiresAt: Date },
    ): Promise<void>;

    delete(id: string): Promise<void>;

    findAllWithExpiringWatch(before: Date): Promise<GoogleCalendarConnection[]>;
}

export interface ICalendarBlockRepository {
    upsertBlock(data: {
        tenantId: string;
        professionalProfileId: string;
        source: string;
        externalEventId: string;
        calendarId: string;
        start: Date;
        end: Date;
    }): Promise<CalendarBlock>;

    listBlocksInRange(
        tenantId: string,
        professionalProfileId: string,
        start: Date,
        end: Date,
    ): Promise<CalendarBlock[]>;
}
