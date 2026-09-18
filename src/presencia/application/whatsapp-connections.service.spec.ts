import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { BadRequestException } from '@nestjs/common';
import { WhatsAppConnectionsService } from './whatsapp-connections.service';
import type { WhatsAppActivationService } from './whatsapp-activation.service';
import type { WhatsAppEvolutionActivationService } from './whatsapp-evolution-activation.service';
import type { MetaWhatsAppClient } from '../infrastructure/channels/whatsapp/meta-whatsapp.client';
import type { IWhatsAppConnectionRepository } from '../domain/whatsapp-connection.repository.interface';
import type { WhatsAppConnectionEntity } from '../domain/whatsapp-connection.types';
import type { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';

const baseConnection = {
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
    status: 'pending_verification',
    provider: 'meta_cloud',
    detectedMode: 'unknown',
    twoStepPin: null,
    healthBlockers: null,
    canReceive: false,
    canSendBusinessInitiated: false,
    lastHealthCheckAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
} as WhatsAppConnectionEntity;

describe('WhatsAppConnectionsService', () => {
    let service: WhatsAppConnectionsService;
    let repo: Record<string, ReturnType<typeof vi.fn>>;
    let metaClient: { exchangeCodeForToken: ReturnType<typeof vi.fn> };
    let activation: { activate: ReturnType<typeof vi.fn>; refreshHealth: ReturnType<typeof vi.fn> };
    let evolutionActivation: { disconnect: ReturnType<typeof vi.fn> };
    let prisma: {
        entitlement: { findUnique: ReturnType<typeof vi.fn> };
        assistantProfile: { findFirst: ReturnType<typeof vi.fn> };
        whatsAppHealthSnapshot: { findMany: ReturnType<typeof vi.fn> };
    };

    beforeEach(() => {
        repo = {
            findManyByTenantId: vi.fn().mockResolvedValue([]),
            upsertByTenantAndPhone: vi.fn().mockResolvedValue(baseConnection),
            updateToken: vi.fn().mockResolvedValue(undefined),
            updateStatus: vi.fn().mockResolvedValue(undefined),
            findById: vi.fn().mockResolvedValue(baseConnection),
            findByTenantAndId: vi.fn().mockResolvedValue(baseConnection),
            delete: vi.fn().mockResolvedValue(undefined),
            disconnectOthersByPhoneNumberId: vi.fn().mockResolvedValue(undefined),
        };
        metaClient = { exchangeCodeForToken: vi.fn().mockResolvedValue('tok_biz') };
        activation = {
            activate: vi.fn().mockResolvedValue({ ...baseConnection, status: 'connected' }),
            refreshHealth: vi.fn().mockResolvedValue({ ...baseConnection, status: 'connected' }),
        };
        evolutionActivation = { disconnect: vi.fn().mockResolvedValue(undefined) };
        prisma = {
            entitlement: { findUnique: vi.fn().mockResolvedValue({ plan: 'essential' }) },
            assistantProfile: { findFirst: vi.fn().mockResolvedValue({ isActive: true }) },
            whatsAppHealthSnapshot: { findMany: vi.fn().mockResolvedValue([]) },
        };
        const config = {
            get: (key: string) =>
                ({
                    META_APP_ID: 'app_id',
                    META_APP_SECRET: 'secret',
                    META_SYSTEM_USER_TOKEN: 'sys_tok',
                })[key],
        } as unknown as ConfigService;
        service = new WhatsAppConnectionsService(
            config,
            prisma as unknown as PrismaService,
            repo as unknown as IWhatsAppConnectionRepository,
            metaClient as unknown as MetaWhatsAppClient,
            activation as unknown as WhatsAppActivationService,
            evolutionActivation as unknown as WhatsAppEvolutionActivationService,
        );
        // fetchFacebookUserId usa fetch direto; stub para não bater na rede
        vi.stubGlobal(
            'fetch',
            vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 'fb_1' }))),
        );
    });

    it('createCoexConnection troca o code, persiste token e delega ao activation service', async () => {
        const result = await service.createCoexConnection('tenant_1', {
            code: 'code_x',
            waba_id: 'waba_1',
            phone_number_id: 'phone_1',
        });

        expect(repo.upsertByTenantAndPhone).toHaveBeenCalled();
        expect(metaClient.exchangeCodeForToken).toHaveBeenCalledWith('code_x', 'app_id', 'secret');
        expect(repo.updateToken).toHaveBeenCalledWith('conn_1', {
            accessToken: 'tok_biz',
            facebookUserId: 'fb_1',
        });
        expect(activation.activate).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'conn_1' }),
            'tok_biz',
        );
        expect(result.status).toBe('connected');
        // Garante que nenhum outro tenant fique com esse número marcado como
        // `connected` (número reciclado de um tenant antigo).
        expect(repo.disconnectOthersByPhoneNumberId).toHaveBeenCalledWith('phone_1', 'tenant_1');
    });

    it('createCoexConnection apaga a conexão se a troca de code falhar e não havia conexão prévia', async () => {
        metaClient.exchangeCodeForToken.mockResolvedValue(null);

        await expect(
            service.createCoexConnection('tenant_1', {
                code: 'bad',
                waba_id: 'waba_1',
                phone_number_id: 'phone_1',
            }),
        ).rejects.toThrow(BadRequestException);
        expect(repo.delete).toHaveBeenCalledWith('conn_1');
        expect(activation.activate).not.toHaveBeenCalled();
        expect(repo.disconnectOthersByPhoneNumberId).not.toHaveBeenCalled();
    });

    it('createCoexConnection restaura a conexão anterior (não apaga) se a reconexão falhar na troca de code', async () => {
        repo.findManyByTenantId.mockResolvedValue([
            {
                ...baseConnection,
                phoneNumberId: 'phone_1',
                whatsAppBusinessAccountId: 'waba_antigo',
                accessToken: 'tok_antigo',
                facebookUserId: 'fb_antigo',
                connectionType: 'coex',
                displayName: 'Nome Antigo',
                status: 'connected',
            },
        ]);
        metaClient.exchangeCodeForToken.mockResolvedValue(null);

        await expect(
            service.createCoexConnection('tenant_1', {
                code: 'bad',
                waba_id: 'waba_1',
                phone_number_id: 'phone_1',
            }),
        ).rejects.toThrow(BadRequestException);

        expect(repo.delete).not.toHaveBeenCalled();
        // O segundo upsert restaura o snapshot completo anterior (waba, token, tipo, nome, status).
        expect(repo.upsertByTenantAndPhone).toHaveBeenCalledTimes(2);
        expect(repo.upsertByTenantAndPhone).toHaveBeenLastCalledWith({
            tenantId: 'tenant_1',
            phoneNumberId: 'phone_1',
            whatsAppBusinessAccountId: 'waba_antigo',
            accessToken: 'tok_antigo',
            facebookUserId: 'fb_antigo',
            connectionType: 'coex',
            displayName: 'Nome Antigo',
            status: 'connected',
        });
        expect(activation.activate).not.toHaveBeenCalled();
    });

    it('createPlatformExclusiveConnection delega ao activation service com o token de sistema', async () => {
        await service.createPlatformExclusiveConnection('tenant_1', {
            waba_id: 'waba_1',
            phone_number_id: 'phone_1',
        });

        expect(activation.activate).toHaveBeenCalledWith(
            expect.objectContaining({ id: 'conn_1' }),
            'sys_tok',
        );
        expect(repo.disconnectOthersByPhoneNumberId).toHaveBeenCalledWith('phone_1', 'tenant_1');
    });

    it('list inclui os campos de health', async () => {
        repo.findManyByTenantId.mockResolvedValue([
            {
                ...baseConnection,
                detectedMode: 'cloud_api',
                canReceive: true,
                healthBlockers: [{ code: 141006, entity: 'WABA', message: 'x', solution: 'y' }],
            },
        ]);

        const [item] = await service.list('tenant_1');

        expect(item.detectedMode).toBe('cloud_api');
        expect(item.canReceive).toBe(true);
        expect(item.blockers).toHaveLength(1);
    });

    it('list inclui connectedAt, planCode e botActive quando entitlement/perfil existem', async () => {
        repo.findManyByTenantId.mockResolvedValue([baseConnection]);
        prisma.entitlement.findUnique.mockResolvedValue({ plan: 'pro' });
        prisma.assistantProfile.findFirst.mockResolvedValue({ isActive: true });

        const [item] = await service.list('tenant_1');

        expect(item.connectedAt).toBe(baseConnection.createdAt.toISOString());
        expect(item.planCode).toBe('pro');
        expect(item.botActive).toBe(true);
    });

    it('list devolve planCode e botActive null quando não há entitlement/perfil', async () => {
        repo.findManyByTenantId.mockResolvedValue([baseConnection]);
        prisma.entitlement.findUnique.mockResolvedValue(null);
        prisma.assistantProfile.findFirst.mockResolvedValue(null);

        const [item] = await service.list('tenant_1');

        expect(item.planCode).toBeNull();
        expect(item.botActive).toBeNull();
    });

    it('list inclui tendência quando há snapshot de ontem', async () => {
        repo.findManyByTenantId.mockResolvedValue([
            { ...baseConnection, qualityRating: 'GREEN', conversationsUsedToday: 47 },
        ]);
        prisma.whatsAppHealthSnapshot.findMany.mockResolvedValue([
            {
                connectionId: 'conn_1',
                qualityRating: 'YELLOW',
                conversationsUsedToday: 40,
                capturedAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
            },
        ]);

        const [item] = await service.list('tenant_1');

        expect(item.qualityRatingTrend).toBe('up');
        expect(item.messagingUsageTrendPct).toBe(18);
    });

    it('list devolve tendência null sem snapshot anterior', async () => {
        repo.findManyByTenantId.mockResolvedValue([baseConnection]);
        prisma.whatsAppHealthSnapshot.findMany.mockResolvedValue([]);

        const [item] = await service.list('tenant_1');

        expect(item.qualityRatingTrend).toBeNull();
        expect(item.messagingUsageTrendPct).toBeNull();
    });

    describe('refresh', () => {
        it('delega ao activation service e devolve a conexão atualizada', async () => {
            const result = await service.refresh('tenant_1', 'conn_1');

            expect(repo.findByTenantAndId).toHaveBeenCalledWith('tenant_1', 'conn_1');
            expect(activation.refreshHealth).toHaveBeenCalledWith(
                expect.objectContaining({ id: 'conn_1' }),
            );
            expect(result.status).toBe('connected');
        });

        it('lança NotFoundException se a conexão não é do tenant', async () => {
            repo.findByTenantAndId.mockResolvedValue(null);
            await expect(service.refresh('tenant_1', 'other')).rejects.toThrow(
                'WhatsApp connection not found',
            );
        });
    });

    describe('delete', () => {
        it('chama evolutionActivation.disconnect quando a conexão é evolution', async () => {
            const conn = { ...baseConnection, isDefault: false, provider: 'evolution' };
            repo.findByTenantAndId.mockResolvedValueOnce(conn);
            repo.findManyByTenantId.mockResolvedValueOnce([conn]);

            await service.delete('tenant_1', 'conn_1');

            expect(evolutionActivation.disconnect).toHaveBeenCalledWith(conn);
            expect(repo.delete).toHaveBeenCalledWith('conn_1');
        });

        it('não chama evolutionActivation.disconnect para conexão meta_cloud', async () => {
            const conn = { ...baseConnection, isDefault: false, provider: 'meta_cloud' };
            repo.findByTenantAndId.mockResolvedValueOnce(conn);
            repo.findManyByTenantId.mockResolvedValueOnce([conn]);

            await service.delete('tenant_1', 'conn_1');

            expect(evolutionActivation.disconnect).not.toHaveBeenCalled();
        });
    });
});
