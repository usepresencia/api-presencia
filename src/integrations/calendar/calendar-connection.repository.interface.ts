/**
 * Calendar connection entity — maps to CalendarConnection Prisma model.
 * Supports multiple calendar providers (Google, Outlook, etc).
 */
export interface CalendarConnection {
    id: string;
    tenantId: string;
    professionalProfileId: string;
    provider: string; // 'google' | 'outlook' | ...
    refreshToken: string;
    accessToken: string | null;
    accessTokenExpiresAt: Date | null;
    providerUserId: string | null;
    calendarId: string | null;
    watchChannelId: string | null;
    watchResourceId: string | null;
    watchSubscriptionId: string | null;
    watchExpiration: Date | null;
    createdAt: Date;
    updatedAt: Date;
}

/**
 * Repository for persisting calendar connections.
 * Handles CRUD and specialized queries for calendar connection management.
 */
export interface ICalendarConnectionRepository {
    /**
     * Finds a calendar connection by provider for a professional within a tenant.
     * @param tenantId - Tenant ID
     * @param professionalProfileId - Professional profile ID
     * @param provider - Calendar provider ('google' | 'outlook')
     * @returns Connection if found, null otherwise
     */
    findByProfessionalAndProvider(
        tenantId: string,
        professionalProfileId: string,
        provider: string,
    ): Promise<CalendarConnection | null>;

    /**
     * Finds a calendar connection by ID.
     * @param id - Connection ID
     * @returns Connection if found, null otherwise
     */
    findById(id: string): Promise<CalendarConnection | null>;

    /**
     * Creates or updates (upsert) a calendar connection.
     * Uses the connection ID as the unique key for upsert.
     * @param connection - Calendar connection data
     */
    save(connection: CalendarConnection): Promise<void>;

    /**
     * Updates only the access token and its expiration date.
     * @param id - Connection ID
     * @param data - New access token and expiration
     */
    updateTokens(
        id: string,
        data: { accessToken: string; accessTokenExpiresAt: Date },
    ): Promise<void>;

    /**
     * Permanently deletes a calendar connection.
     * @param id - Connection ID
     */
    delete(id: string): Promise<void>;

    /**
     * Lists all connections with watch channel subscriptions expiring before a given date.
     * Used for renewal/refresh of Watch API subscriptions.
     * @param before - Cutoff date (ISO string or Date)
     * @returns Array of connections with expiring watch subscriptions
     */
    findAllWithExpiringWatch(before: Date): Promise<CalendarConnection[]>;
}
