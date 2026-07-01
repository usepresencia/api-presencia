import { describe, it, expect, vi } from 'vitest';
import { EmailSubscriptionRenewalService } from './email-subscription-renewal.service';

function makeService(opts: {
    gmailConnections?: Array<{ id: string; provider: string }>;
    outlookConnections?: Array<{ id: string; provider: string; graphSubscriptionId: string }>;
}) {
    const repo = {
        findAllGmailConnectionsUpdatedBefore: vi
            .fn()
            .mockResolvedValue(opts.gmailConnections ?? []),
        findAllExpiringGraphSubscriptions: vi.fn().mockResolvedValue(opts.outlookConnections ?? []),
    } as any;
    const gmailService = { setupWatch: vi.fn().mockResolvedValue(undefined) } as any;
    const outlookService = { renewGraphSubscription: vi.fn().mockResolvedValue(undefined) } as any;
    const config = { get: vi.fn().mockReturnValue('https://api.example.com') } as any;

    const service = new EmailSubscriptionRenewalService(repo, gmailService, outlookService, config);
    return { service, repo, gmailService, outlookService };
}

describe('EmailSubscriptionRenewalService', () => {
    it('renova watch Gmail para conexões antigas', async () => {
        const { service, gmailService } = makeService({
            gmailConnections: [{ id: 'conn1', provider: 'gmail' }],
        });
        await service.renewExpiringSubscriptions();
        expect(gmailService.setupWatch).toHaveBeenCalledTimes(1);
    });

    it('renova Graph subscriptions do Outlook', async () => {
        const { service, outlookService } = makeService({
            outlookConnections: [{ id: 'conn2', provider: 'outlook', graphSubscriptionId: 'sub1' }],
        });
        await service.renewExpiringSubscriptions();
        expect(outlookService.renewGraphSubscription).toHaveBeenCalledTimes(1);
    });

    it('continua o loop quando uma renovação falha', async () => {
        const { service, gmailService } = makeService({
            gmailConnections: [
                { id: 'conn1', provider: 'gmail' },
                { id: 'conn2', provider: 'gmail' },
            ],
        });
        gmailService.setupWatch
            .mockRejectedValueOnce(new Error('falha'))
            .mockResolvedValueOnce(undefined);

        await service.renewExpiringSubscriptions();
        expect(gmailService.setupWatch).toHaveBeenCalledTimes(2);
    });
});
