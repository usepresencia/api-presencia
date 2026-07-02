import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFindByGraphSubscriptionId = vi.fn();
const mockEnsureAccessToken = vi.fn().mockResolvedValue('access-token');
const mockFetchEmailContent = vi.fn();
const mockExtract = vi.fn();
const mockSync = vi.fn();

describe('OutlookEmailWebhookController', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('responde ao validationToken sem processar notificações', async () => {
        const { OutlookEmailWebhookController } =
            await import('./outlook-email-webhook.controller');
        const repo = { findByGraphSubscriptionId: mockFindByGraphSubscriptionId } as any;
        const outlookService = {
            ensureAccessToken: mockEnsureAccessToken,
            fetchEmailContent: mockFetchEmailContent,
        } as any;
        const extractor = { extract: mockExtract } as any;
        const syncService = { sync: mockSync } as any;
        const controller = new OutlookEmailWebhookController(
            repo,
            outlookService,
            extractor,
            syncService,
        );

        const result = await controller.handle([], 'validation-token-123');
        expect(result).toBe('validation-token-123');
        expect(mockFindByGraphSubscriptionId).not.toHaveBeenCalled();
    });

    it('retorna sem processar quando conexão não existe', async () => {
        const { OutlookEmailWebhookController } =
            await import('./outlook-email-webhook.controller');
        mockFindByGraphSubscriptionId.mockResolvedValue(null);
        const repo = { findByGraphSubscriptionId: mockFindByGraphSubscriptionId } as any;
        const outlookService = {
            ensureAccessToken: mockEnsureAccessToken,
            fetchEmailContent: mockFetchEmailContent,
        } as any;
        const extractor = { extract: mockExtract } as any;
        const syncService = { sync: mockSync } as any;
        const controller = new OutlookEmailWebhookController(
            repo,
            outlookService,
            extractor,
            syncService,
        );

        await controller.handle(
            [{ subscriptionId: 'sub1', resourceData: { id: 'msg1' } }] as any,
            undefined,
        );
        expect(mockFetchEmailContent).not.toHaveBeenCalled();
    });

    it('processa e-mail quando conexão existe e extract retorna extração', async () => {
        const { OutlookEmailWebhookController } =
            await import('./outlook-email-webhook.controller');
        const conn = {
            id: 'conn1',
            tenantId: 't1',
            professionalProfileId: 'prof1',
            provider: 'outlook',
        };
        mockFindByGraphSubscriptionId.mockResolvedValue(conn);
        const emailContent = {
            messageId: 'msg1',
            subject: 'Teams invite',
            body: 'https://teams.microsoft.com/l/meetup-join/abc',
            from: { name: 'A', email: 'a@b.com' },
        };
        mockFetchEmailContent.mockResolvedValue(emailContent);
        const extraction = {
            meetingUrl: 'https://teams.microsoft.com/l/meetup-join/abc',
            start: '2026-07-10T15:00:00-03:00',
            end: '2026-07-10T16:00:00-03:00',
            subject: 'Teams',
            action: 'created',
            sender: { name: 'A', email: 'a@b.com' },
        };
        mockExtract.mockResolvedValue(extraction);
        const repo = { findByGraphSubscriptionId: mockFindByGraphSubscriptionId } as any;
        const outlookService = {
            ensureAccessToken: mockEnsureAccessToken,
            fetchEmailContent: mockFetchEmailContent,
        } as any;
        const extractor = { extract: mockExtract } as any;
        const syncService = { sync: mockSync } as any;
        const controller = new OutlookEmailWebhookController(
            repo,
            outlookService,
            extractor,
            syncService,
        );

        await controller.handle(
            [{ subscriptionId: 'sub1', resourceData: { id: 'msg1' } }] as any,
            undefined,
        );
        expect(mockEnsureAccessToken).toHaveBeenCalledWith(conn);
        expect(mockFetchEmailContent).toHaveBeenCalledWith('access-token', 'msg1');
        expect(mockExtract).toHaveBeenCalledWith(emailContent);
        expect(mockSync).toHaveBeenCalled();
    });

    it('não chama sync quando extract retorna null', async () => {
        const { OutlookEmailWebhookController } =
            await import('./outlook-email-webhook.controller');
        const conn = {
            id: 'conn1',
            tenantId: 't1',
            professionalProfileId: 'prof1',
            provider: 'outlook',
        };
        mockFindByGraphSubscriptionId.mockResolvedValue(conn);
        mockFetchEmailContent.mockResolvedValue({
            messageId: 'msg1',
            subject: 'Oi',
            body: 'Tudo bem',
            from: { name: 'A', email: 'a@b.com' },
        });
        mockExtract.mockResolvedValue(null);
        const repo = { findByGraphSubscriptionId: mockFindByGraphSubscriptionId } as any;
        const outlookService = {
            ensureAccessToken: mockEnsureAccessToken,
            fetchEmailContent: mockFetchEmailContent,
        } as any;
        const extractor = { extract: mockExtract } as any;
        const syncService = { sync: mockSync } as any;
        const controller = new OutlookEmailWebhookController(
            repo,
            outlookService,
            extractor,
            syncService,
        );

        await controller.handle(
            [{ subscriptionId: 'sub1', resourceData: { id: 'msg1' } }] as any,
            undefined,
        );
        expect(mockSync).not.toHaveBeenCalled();
    });
});
