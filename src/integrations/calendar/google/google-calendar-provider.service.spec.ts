import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GoogleCalendarProvider } from './google-calendar-provider.service';
import type { CalendarConnection } from '../calendar-provider.interface';

const baseConn: CalendarConnection = {
    id: 'conn1',
    tenantId: 'tenant1',
    professionalProfileId: 'prof1',
    provider: 'google',
    refreshToken: 'refresh-token',
    accessToken: 'access-token',
    accessTokenExpiresAt: new Date(Date.now() + 3600_000),
    providerUserId: 'google-user',
    calendarId: 'primary',
    watchChannelId: null,
    watchResourceId: null,
    watchSubscriptionId: null,
    watchExpiration: null,
};

function makeProvider() {
    const oauth = { refreshAccessToken: vi.fn() };
    const config = { get: vi.fn() };
    const repo = { updateTokens: vi.fn().mockResolvedValue(undefined) };
    return new GoogleCalendarProvider(oauth as any, config as any, repo as any);
}

describe('GoogleCalendarProvider.startWatch', () => {
    beforeEach(() => vi.clearAllMocks());

    it('lança erro quando o Google rejeita a criação do watch, em vez de retornar um WatchInfo fabricado', async () => {
        const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 403 });
        vi.stubGlobal('fetch', fetchMock);

        const provider = makeProvider();
        await expect(
            provider.startWatch(baseConn, 'https://api.example.com/webhook/google/calendar'),
        ).rejects.toThrow();

        vi.unstubAllGlobals();
    });
});
