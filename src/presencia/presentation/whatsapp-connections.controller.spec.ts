import { NotFoundException } from '@nestjs/common';
import { WhatsappConnectionsController } from './whatsapp-connections.controller';
import type { WhatsAppConnectionsService } from '../application/whatsapp-connections.service';
import type { WhatsAppDashboardStatsService } from '../application/whatsapp-dashboard-stats.service';
import type { WhatsAppEvolutionActivationService } from '../application/whatsapp-evolution-activation.service';
import type { WhatsAppConnectionEntity } from '../domain/whatsapp-connection.types';
import type { WhatsAppConnectionListItem } from '../application/whatsapp-connections.service';

function makeEntity(overrides: Partial<WhatsAppConnectionEntity> = {}): WhatsAppConnectionEntity {
    return { id: 'conn_1', tenantId: 't1', ...overrides } as WhatsAppConnectionEntity;
}

function makeListItem(
    overrides: Partial<WhatsAppConnectionListItem> = {},
): WhatsAppConnectionListItem {
    return {
        id: 'conn_1',
        qualityRating: 'high',
        businessVerificationStatus: 'verified',
        messagingTier: { current: 1000, next: 10000, usedToday: 47 },
        qualityRatingTrend: 'stable',
        messagingUsageTrendPct: 5,
        ...overrides,
    } as WhatsAppConnectionListItem;
}

describe('WhatsappConnectionsController', () => {
    let connectionsService: {
        list: ReturnType<typeof vi.fn>;
        refresh: ReturnType<typeof vi.fn>;
        createCoexConnection: ReturnType<typeof vi.fn>;
        createPlatformExclusiveConnection: ReturnType<typeof vi.fn>;
        update: ReturnType<typeof vi.fn>;
        verifyPlatformOTP: ReturnType<typeof vi.fn>;
        requestPlatformOTP: ReturnType<typeof vi.fn>;
        delete: ReturnType<typeof vi.fn>;
    };
    let dashboardStats: { getStats: ReturnType<typeof vi.fn> };
    let evolutionActivation: {
        start: ReturnType<typeof vi.fn>;
        regenerateQrCode: ReturnType<typeof vi.fn>;
    };
    let controller: WhatsappConnectionsController;

    beforeEach(() => {
        connectionsService = {
            list: vi.fn().mockResolvedValue([makeListItem()]),
            refresh: vi.fn().mockResolvedValue(makeEntity()),
            createCoexConnection: vi.fn().mockResolvedValue(makeEntity()),
            createPlatformExclusiveConnection: vi.fn().mockResolvedValue(makeEntity()),
            update: vi.fn().mockResolvedValue(makeEntity()),
            verifyPlatformOTP: vi.fn().mockResolvedValue(makeEntity()),
            requestPlatformOTP: vi.fn().mockResolvedValue(undefined),
            delete: vi.fn().mockResolvedValue(undefined),
        };
        dashboardStats = { getStats: vi.fn().mockResolvedValue({ conversationsToday: 1 }) };
        evolutionActivation = {
            start: vi
                .fn()
                .mockResolvedValue({
                    connectionId: 'conn_1',
                    qrCodeBase64: 'data:image/png;base64,AAA',
                }),
            regenerateQrCode: vi
                .fn()
                .mockResolvedValue({ qrCodeBase64: 'data:image/png;base64,BBB' }),
        };
        controller = new WhatsappConnectionsController(
            connectionsService as unknown as WhatsAppConnectionsService,
            dashboardStats as unknown as WhatsAppDashboardStatsService,
            evolutionActivation as unknown as WhatsAppEvolutionActivationService,
        );
    });

    describe('startEvolution', () => {
        it('delega ao evolutionActivation.start', async () => {
            const result = await controller.startEvolution({ tenantId: 't1' });
            expect(evolutionActivation.start).toHaveBeenCalledWith('t1');
            expect(result).toEqual({
                connectionId: 'conn_1',
                qrCodeBase64: 'data:image/png;base64,AAA',
            });
        });
    });

    describe('regenerateEvolutionQrCode', () => {
        it('delega ao evolutionActivation.regenerateQrCode', async () => {
            const result = await controller.regenerateEvolutionQrCode({ tenantId: 't1' }, 'conn_1');
            expect(evolutionActivation.regenerateQrCode).toHaveBeenCalledWith('t1', 'conn_1');
            expect(result).toEqual({ qrCodeBase64: 'data:image/png;base64,BBB' });
        });
    });

    describe('refresh', () => {
        it('devolve o item enriquecido de list(), não a entidade crua', async () => {
            const result = await controller.refresh({ tenantId: 't1' }, 'conn_1');

            expect(connectionsService.refresh).toHaveBeenCalledWith('t1', 'conn_1');
            expect(connectionsService.list).toHaveBeenCalledWith('t1');
            expect(result).toMatchObject({
                qualityRating: 'high',
                businessVerificationStatus: 'verified',
                qualityRatingTrend: 'stable',
            });
        });

        it('lança NotFoundException se o id não aparece na lista enriquecida', async () => {
            connectionsService.list.mockResolvedValue([makeListItem({ id: 'outro' })]);

            await expect(controller.refresh({ tenantId: 't1' }, 'conn_1')).rejects.toThrow(
                NotFoundException,
            );
        });
    });

    describe('create (coex)', () => {
        it('devolve o item enriquecido de list()', async () => {
            const result = await controller.create(
                { tenantId: 't1', isSandbox: false },
                { code: 'x', waba_id: 'w', phone_number_id: 'p' } as any,
                {} as any,
            );

            expect(result).toMatchObject({ qualityRating: 'high' });
        });
    });

    describe('dashboardStats', () => {
        it('delega ao WhatsAppDashboardStatsService com o tenantId', async () => {
            const result = await controller.dashboardStats({ tenantId: 't1' });

            expect(dashboardStats.getStats).toHaveBeenCalledWith('t1');
            expect(result).toEqual({ conversationsToday: 1 });
        });
    });
});
