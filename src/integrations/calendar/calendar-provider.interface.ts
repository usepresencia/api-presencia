/**
 * Calendar provider interface for multi-provider calendar integration.
 * Implementors handle OAuth, token refresh, and calendar event sync for specific providers.
 */
export interface ICalendarProvider {
    /**
     * Provider name identifier ('google' | 'outlook' | ...).
     */
    readonly provider: string;

    /**
     * Initiates OAuth flow and returns the authorization URL.
     * @param state - CSRF token for OAuth security
     * @returns Authorization URL for the user to follow
     */
    getAuthUrl(state: string): string;

    /**
     * Exchanges OAuth authorization code for access and refresh tokens.
     * @param code - Authorization code from OAuth callback
     * @returns Token response with access_token, refresh_token, and expiration info
     */
    exchangeCodeForTokens(code: string): Promise<{
        access_token: string;
        expires_in: number;
        refresh_token?: string;
    }>;

    /**
     * Revokes the given token (invalidates OAuth grant).
     * @param token - Access or refresh token to revoke
     */
    revokeToken(token: string): Promise<void>;
}
