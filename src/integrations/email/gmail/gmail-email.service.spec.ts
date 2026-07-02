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

describe('GmailEmailService.fetchNewMessages', () => {
    beforeEach(() => vi.clearAllMocks());

    it('percorre todas as páginas de histórico e só persiste o historyId da última página', async () => {
        const connWithHistory: EmailIntegrationConnection = {
            ...baseConn,
            gmailHistoryId: '1000',
        };

        const fetchMock = vi
            .fn()
            // página 1: tem nextPageToken
            .mockResolvedValueOnce({
                ok: true,
                json: async () => ({
                    history: [{ messages: [{ id: 'msg-a' }] }],
                    historyId: '1010',
                    nextPageToken: 'page2',
                }),
            })
            // página 2: última página, sem nextPageToken
            .mockResolvedValueOnce({
                ok: true,
                json: async () => ({
                    history: [{ messages: [{ id: 'msg-b' }] }],
                    historyId: '1020',
                }),
            })
            // fetchEmailContent para msg-a
            .mockResolvedValueOnce({
                ok: true,
                json: async () => ({
                    payload: {
                        headers: [
                            { name: 'Subject', value: 'A' },
                            { name: 'From', value: 'A <a@x.com>' },
                        ],
                        body: { data: Buffer.from('corpo a').toString('base64url') },
                    },
                }),
            })
            // fetchEmailContent para msg-b
            .mockResolvedValueOnce({
                ok: true,
                json: async () => ({
                    payload: {
                        headers: [
                            { name: 'Subject', value: 'B' },
                            { name: 'From', value: 'B <b@x.com>' },
                        ],
                        body: { data: Buffer.from('corpo b').toString('base64url') },
                    },
                }),
            });
        vi.stubGlobal('fetch', fetchMock);

        const { service, repo } = makeService();
        const results = await service.fetchNewMessages(connWithHistory);

        expect(results).toHaveLength(2);
        expect(results.map(r => r.messageId)).toEqual(expect.arrayContaining(['msg-a', 'msg-b']));
        // historyId persistido deve ser o da ÚLTIMA página (1020), não o da primeira (1010)
        expect(repo.updateGmailHistoryId).toHaveBeenCalledWith(connWithHistory.id, '1020');
        expect(repo.updateGmailHistoryId).toHaveBeenCalledTimes(1);

        vi.unstubAllGlobals();
    });

    it('não avança o historyId quando alguma mensagem falha ao buscar conteúdo, para permitir nova tentativa', async () => {
        const connWithHistory: EmailIntegrationConnection = {
            ...baseConn,
            gmailHistoryId: '1000',
        };

        const fetchMock = vi
            .fn()
            // história: uma única página, duas mensagens
            .mockResolvedValueOnce({
                ok: true,
                json: async () => ({
                    history: [{ messages: [{ id: 'msg-ok' }, { id: 'msg-fail' }] }],
                    historyId: '1010',
                }),
            })
            // fetchEmailContent para msg-ok: sucesso
            .mockResolvedValueOnce({
                ok: true,
                json: async () => ({
                    payload: {
                        headers: [
                            { name: 'Subject', value: 'OK' },
                            { name: 'From', value: 'A <a@x.com>' },
                        ],
                        body: { data: Buffer.from('corpo ok').toString('base64url') },
                    },
                }),
            })
            // fetchEmailContent para msg-fail: falha transiente
            .mockResolvedValueOnce({ ok: false, status: 500 });
        vi.stubGlobal('fetch', fetchMock);

        const { service, repo } = makeService();
        const results = await service.fetchNewMessages(connWithHistory);

        expect(results).toHaveLength(1);
        expect(results[0].messageId).toBe('msg-ok');
        expect(repo.updateGmailHistoryId).not.toHaveBeenCalled();

        vi.unstubAllGlobals();
    });
});
