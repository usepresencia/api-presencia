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

    deleteByExternalEventId(
        professionalProfileId: string,
        externalEventId: string,
        calendarId: string,
    ): Promise<void>;
}
