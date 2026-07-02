import { describe, it, expect, vi, beforeEach } from 'vitest';
import { OutlookCalendarProvider } from './outlook-calendar-provider.service';
import type { CalendarConnection } from '../calendar-provider.interface';

const baseConn: CalendarConnection = {
    id: 'conn1',
    tenantId: 'tenant1',
    professionalProfileId: 'prof1',
    provider: 'outlook',
    refreshToken: 'refresh-token',
    accessToken: 'access-token',
    accessTokenExpiresAt: new Date(Date.now() + 3600_000),
    providerUserId: 'user@example.com',
    calendarId: null,
    watchChannelId: null,
    watchResourceId: null,
    watchSubscriptionId: null,
    watchExpiration: null,
};

function makeProvider() {
    const config = {
        get: vi.fn((key: string) => {
            if (key === 'OUTLOOK_CLIENT_ID') return 'client-id';
            if (key === 'OUTLOOK_CLIENT_SECRET') return 'client-secret';
            return undefined;
        }),
    };
    const repo = {
        updateWatch: vi.fn().mockResolvedValue(undefined),
        updateTokens: vi.fn().mockResolvedValue(undefined),
    };
    const provider = new OutlookCalendarProvider(config as any, repo as any);
    return { provider, repo };
}

describe('OutlookCalendarProvider.startWatch', () => {
    beforeEach(() => vi.clearAllMocks());

    it('pede expirationDateTime dentro do limite do Graph para o recurso me/events (<= 4230 minutos)', async () => {
        const fetchMock = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({ id: 'sub1', expirationDateTime: '2026-07-05T00:00:00Z' }),
        });
        vi.stubGlobal('fetch', fetchMock);

        const { provider } = makeProvider();
        await provider.startWatch(baseConn, 'https://api.example.com/webhook/outlook/calendar');

        const [, options] = fetchMock.mock.calls[0];
        const body = JSON.parse(options.body as string) as { expirationDateTime: string };
        const requestedMinutes =
            (new Date(body.expirationDateTime).getTime() - Date.now()) / 60_000;

        expect(requestedMinutes).toBeLessThanOrEqual(4230);

        vi.unstubAllGlobals();
    });
});

describe('OutlookCalendarProvider.revokeToken', () => {
    beforeEach(() => vi.clearAllMocks());

    it('não lança erro e documenta a limitação da Microsoft via log (sem chamada de rede)', async () => {
        const fetchMock = vi.fn();
        vi.stubGlobal('fetch', fetchMock);

        const { provider } = makeProvider();
        await expect(provider.revokeToken(baseConn)).resolves.toBeUndefined();
        expect(fetchMock).not.toHaveBeenCalled();

        vi.unstubAllGlobals();
    });
});
