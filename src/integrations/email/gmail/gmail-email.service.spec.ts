import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GmailEmailService } from './gmail-email.service';
import type { EmailIntegrationConnection } from '@/shared/model/repositories/email-integration.repository.interface';

const baseConn: EmailIntegrationConnection = {
    id: 'conn1',
    tenantId: 'tenant1',
    professionalProfileId: 'prof1',
    provider: 'gmail',
    refreshToken: 'refresh',
    accessToken: 'access',
    accessTokenExpiresAt: new Date(Date.now() + 3600_000),
    gmailPubSubTopic: 'projects/x/topics/y',
    gmailEmailAddress: null,
    gmailHistoryId: null,
    graphSubscriptionId: null,
    graphSubscriptionExp: null,
};

function makeService() {
    const oauth = { refreshAccessToken: vi.fn() };
    const config = {
        get: vi.fn((key: string) =>
            key === 'GOOGLE_PUBSUB_TOPIC' ? 'projects/x/topics/y' : undefined,
        ),
    };
    const repo = {
        updateTokens: vi.fn().mockResolvedValue(undefined),
        updateGmailEmailAddress: vi.fn().mockResolvedValue(undefined),
        updateGmailHistoryId: vi.fn().mockResolvedValue(undefined),
    };
    const service = new GmailEmailService(oauth as any, config as any, repo as any);
    return { service, repo };
}

describe('GmailEmailService.setupWatch', () => {
    beforeEach(() => vi.clearAllMocks());

    it('lança erro (não engole silenciosamente) quando a busca do perfil Gmail falha', async () => {
        const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 500 });
        vi.stubGlobal('fetch', fetchMock);

        const { service, repo } = makeService();

        await expect(service.setupWatch(baseConn)).rejects.toThrow();
        expect(repo.updateGmailEmailAddress).not.toHaveBeenCalled();

        vi.unstubAllGlobals();
    });
});
