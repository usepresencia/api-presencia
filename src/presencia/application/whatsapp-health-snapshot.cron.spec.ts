import { describe, it, expect, vi, beforeEach } from 'vitest';
import { WhatsAppHealthSnapshotCronService } from './whatsapp-health-snapshot.cron';
import type { IWhatsAppConnectionRepository } from '../domain/whatsapp-connection.repository.interface';
import type { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import type { WhatsAppConnectionEntity } from '../domain/whatsapp-connection.types';

function makeConnection(
    overrides: Partial<WhatsAppConnectionEntity> = {},
): WhatsAppConnectionEntity {
    return {
        id: 'conn_1',
        tenantId: 'tenant_1',
        phoneNumberId: 'phone_1',
        whatsAppBusinessAccountId: 'waba_1',
        accessToken: null,
        accessTokenExpiresAt: null,
        facebookUserId: null,
        connectionType: 'coex',
        phoneNumberMasked: null,
        displayName: null,
        isDefault: true,
        status: 'connected',
        provider: 'meta_cloud',
        detectedMode: 'coexistence',
        twoStepPin: null,
        healthBlockers: null,
        canReceive: true,
        canSendBusinessInitiated: true,
        lastHealthCheckAt: new Date(),
        qualityRating: 'GREEN',
        businessVerificationStatus: 'verified',
        messagingLimitTier: 'TIER_1K',
        conversationsUsedToday: 47,
        usageCheckedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
        ...overrides,
    } as WhatsAppConnectionEntity;
}

describe('WhatsAppHealthSnapshotCronService', () => {
    let service: WhatsAppHealthSnapshotCronService;
    let repo: { findAllConnected: ReturnType<typeof vi.fn> };
    let prisma: {
        whatsAppHealthSnapshot: {
            createMany: ReturnType<typeof vi.fn>;
            deleteMany: ReturnType<typeof vi.fn>;
        };
    };

    beforeEach(() => {
        repo = { findAllConnected: vi.fn().mockResolvedValue([makeConnection()]) };
        prisma = {
            whatsAppHealthSnapshot: {
                createMany: vi.fn().mockResolvedValue({ count: 1 }),
                deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
            },
        };
        service = new WhatsAppHealthSnapshotCronService(
            prisma as unknown as PrismaService,
            repo as unknown as IWhatsAppConnectionRepository,
        );
    });

    it('grava um snapshot por conexão connected', async () => {
        await service.run();

        expect(repo.findAllConnected).toHaveBeenCalledTimes(1);
        expect(prisma.whatsAppHealthSnapshot.createMany).toHaveBeenCalledWith({
            data: [
                {
                    connectionId: 'conn_1',
                    qualityRating: 'GREEN',
                    messagingLimitTier: 'TIER_1K',
                    conversationsUsedToday: 47,
                },
            ],
        });
    });

    it('não grava nada quando não há conexões connected', async () => {
        repo.findAllConnected.mockResolvedValue([]);

        await service.run();

        expect(prisma.whatsAppHealthSnapshot.createMany).toHaveBeenCalledWith({ data: [] });
    });

    it('poda snapshots com mais de 30 dias', async () => {
        await service.run();

        expect(prisma.whatsAppHealthSnapshot.deleteMany).toHaveBeenCalledTimes(1);
        const call = prisma.whatsAppHealthSnapshot.deleteMany.mock.calls[0][0];
        const cutoff = call.where.capturedAt.lt as Date;
        const daysAgo = (Date.now() - cutoff.getTime()) / (24 * 60 * 60 * 1000);
        expect(daysAgo).toBeGreaterThan(29.9);
        expect(daysAgo).toBeLessThan(30.1);
    });

    it('não lança se o repositório falhar (best-effort, log e segue)', async () => {
        repo.findAllConnected.mockRejectedValue(new Error('DB down'));

        await expect(service.run()).resolves.toBeUndefined();
    });
});
