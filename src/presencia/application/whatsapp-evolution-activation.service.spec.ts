import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { WhatsAppConnectionStatus, WhatsAppConnectionType, WhatsAppProvider } from '@prisma/client';
import { WhatsAppEvolutionActivationService } from './whatsapp-evolution-activation.service';
import { EvolutionWhatsAppClient } from '../infrastructure/channels/whatsapp/evolution-whatsapp.client';
import type { IWhatsAppConnectionRepository } from '../domain/whatsapp-connection.repository.interface';
import type { WhatsAppConnectionEntity } from '../domain/whatsapp-connection.types';

function buildConnection(
    overrides: Partial<WhatsAppConnectionEntity> = {},
): WhatsAppConnectionEntity {
    return {
        id: 'conn_1',
        tenantId: 'tenant_1',
        phoneNumberId: 'evolution-pending-uuid',
        whatsAppBusinessAccountId: 'evolution-pending-uuid',
        accessToken: null,
        accessTokenExpiresAt: null,
        facebookUserId: null,
        connectionType: WhatsAppConnectionType.coex,
        phoneNumberMasked: null,
        displayName: null,
        isDefault: true,
        status: WhatsAppConnectionStatus.pending_verification,
        provider: WhatsAppProvider.evolution,
        evolutionInstanceName: null,
        detectedMode: 'unknown',
        twoStepPin: null,
        healthBlockers: null,
        canReceive: false,
        canSendBusinessInitiated: false,
        lastHealthCheckAt: null,
        qualityRating: null,
        businessVerificationStatus: null,
        messagingLimitTier: null,
        conversationsUsedToday: null,
        usageCheckedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        ...overrides,
    };
}

describe('WhatsAppEvolutionActivationService', () => {
    let service: WhatsAppEvolutionActivationService;
    let evolutionClient: {
        createInstance: ReturnType<typeof vi.fn>;
        setWebhook: ReturnType<typeof vi.fn>;
        fetchInstanceNumber: ReturnType<typeof vi.fn>;
        regenerateQrCode: ReturnType<typeof vi.fn>;
        logout: ReturnType<typeof vi.fn>;
        deleteInstance: ReturnType<typeof vi.fn>;
    };
    let connectionRepo: {
        create: ReturnType<typeof vi.fn>;
        delete: ReturnType<typeof vi.fn>;
        updateHealth: ReturnType<typeof vi.fn>;
        updateStatus: ReturnType<typeof vi.fn>;
        findById: ReturnType<typeof vi.fn>;
        findByTenantAndId: ReturnType<typeof vi.fn>;
        findByEvolutionInstanceName: ReturnType<typeof vi.fn>;
    };
    let config: ConfigService;

    beforeEach(() => {
        evolutionClient = {
            createInstance: vi.fn(),
            setWebhook: vi.fn(),
            fetchInstanceNumber: vi.fn(),
            regenerateQrCode: vi.fn(),
            logout: vi.fn(),
            deleteInstance: vi.fn(),
        };
        connectionRepo = {
            create: vi.fn(),
            delete: vi.fn(),
            updateHealth: vi.fn(),
            updateStatus: vi.fn(),
            findById: vi.fn(),
            findByTenantAndId: vi.fn(),
            findByEvolutionInstanceName: vi.fn(),
        };
        config = {
            get: (key: string) =>
                ({
                    API_PUBLIC_URL: 'https://api.example.com',
                    EVOLUTION_WEBHOOK_SECRET: 'secret-token',
                })[key],
        } as unknown as ConfigService;
        service = new WhatsAppEvolutionActivationService(
            evolutionClient as unknown as EvolutionWhatsAppClient,
            connectionRepo as unknown as IWhatsAppConnectionRepository,
            config,
        );
    });

    describe('start', () => {
        it('cria a conexão, a instância na Evolution, configura o webhook e devolve o QR', async () => {
            const created = buildConnection();
            connectionRepo.create.mockResolvedValueOnce(created);
            evolutionClient.createInstance.mockResolvedValueOnce({
                qrCodeBase64: 'data:image/png;base64,AAA',
            });
            evolutionClient.setWebhook.mockResolvedValueOnce(true);

            const result = await service.start('tenant_1');

            expect(result).toEqual({
                connectionId: 'conn_1',
                qrCodeBase64: 'data:image/png;base64,AAA',
            });
            expect(evolutionClient.createInstance).toHaveBeenCalledWith('omni-conn_1');
            expect(connectionRepo.updateHealth).toHaveBeenCalledWith('conn_1', {
                evolutionInstanceName: 'omni-conn_1',
                phoneNumberId: 'omni-conn_1',
                whatsAppBusinessAccountId: 'omni-conn_1',
            });
            expect(evolutionClient.setWebhook).toHaveBeenCalledWith(
                'omni-conn_1',
                'https://api.example.com/webhook/whatsapp/evolution?token=secret-token',
                ['CONNECTION_UPDATE', 'MESSAGES_UPSERT'],
            );
        });

        it('apaga a conexão e lança BadRequestException se a Evolution falhar ao criar a instância', async () => {
            const created = buildConnection();
            connectionRepo.create.mockResolvedValueOnce(created);
            evolutionClient.createInstance.mockResolvedValueOnce(null);

            await expect(service.start('tenant_1')).rejects.toThrow(BadRequestException);
            expect(connectionRepo.delete).toHaveBeenCalledWith('conn_1');
        });

        it('apaga a instância e a conexão, e lança BadRequestException se o webhook falhar', async () => {
            const created = buildConnection();
            connectionRepo.create.mockResolvedValueOnce(created);
            evolutionClient.createInstance.mockResolvedValueOnce({
                qrCodeBase64: 'data:image/png;base64,AAA',
            });
            evolutionClient.setWebhook.mockResolvedValueOnce(false);

            await expect(service.start('tenant_1')).rejects.toThrow(BadRequestException);
            expect(evolutionClient.deleteInstance).toHaveBeenCalledWith('omni-conn_1');
            expect(connectionRepo.delete).toHaveBeenCalledWith('conn_1');
        });
    });

    describe('regenerateQrCode', () => {
        it('devolve o QR novo pra uma conexão evolution existente', async () => {
            const conn = buildConnection({ evolutionInstanceName: 'omni-conn_1' });
            connectionRepo.findByTenantAndId.mockResolvedValueOnce(conn);
            evolutionClient.regenerateQrCode.mockResolvedValueOnce({
                qrCodeBase64: 'data:image/png;base64,BBB',
            });

            const result = await service.regenerateQrCode('tenant_1', 'conn_1');
            expect(result).toEqual({ qrCodeBase64: 'data:image/png;base64,BBB' });
        });

        it('lança NotFoundException se a conexão não existe', async () => {
            connectionRepo.findByTenantAndId.mockResolvedValueOnce(null);
            await expect(service.regenerateQrCode('tenant_1', 'conn_x')).rejects.toThrow(
                NotFoundException,
            );
        });

        it('lança BadRequestException se a Evolution falhar ao regenerar', async () => {
            const conn = buildConnection({ evolutionInstanceName: 'omni-conn_1' });
            connectionRepo.findByTenantAndId.mockResolvedValueOnce(conn);
            evolutionClient.regenerateQrCode.mockResolvedValueOnce(null);
            await expect(service.regenerateQrCode('tenant_1', 'conn_1')).rejects.toThrow(
                BadRequestException,
            );
        });
    });

    describe('handleWebhookEvent', () => {
        it('marca connected e atualiza o número real quando state=open', async () => {
            const conn = buildConnection({ evolutionInstanceName: 'omni-conn_1' });
            connectionRepo.findByEvolutionInstanceName.mockResolvedValueOnce(conn);
            evolutionClient.fetchInstanceNumber.mockResolvedValueOnce('5511999999999');

            await service.handleWebhookEvent({ instance: 'omni-conn_1', data: { state: 'open' } });

            expect(connectionRepo.updateHealth).toHaveBeenCalledWith('conn_1', {
                phoneNumberId: '5511999999999',
                phoneNumberMasked: '5511999999999',
                canReceive: true,
                canSendBusinessInitiated: true,
                lastHealthCheckAt: expect.any(Date),
            });
            expect(connectionRepo.updateStatus).toHaveBeenCalledWith('conn_1', {
                status: WhatsAppConnectionStatus.connected,
            });
        });

        it('marca disconnected quando state=close', async () => {
            const conn = buildConnection({ evolutionInstanceName: 'omni-conn_1' });
            connectionRepo.findByEvolutionInstanceName.mockResolvedValueOnce(conn);

            await service.handleWebhookEvent({ instance: 'omni-conn_1', data: { state: 'close' } });

            expect(connectionRepo.updateHealth).toHaveBeenCalledWith('conn_1', {
                canReceive: false,
                canSendBusinessInitiated: false,
            });
            expect(connectionRepo.updateStatus).toHaveBeenCalledWith('conn_1', {
                status: WhatsAppConnectionStatus.disconnected,
            });
        });

        it('ignora silenciosamente instância desconhecida (não lança)', async () => {
            connectionRepo.findByEvolutionInstanceName.mockResolvedValueOnce(null);
            await expect(
                service.handleWebhookEvent({ instance: 'omni-ghost', data: { state: 'open' } }),
            ).resolves.toBeUndefined();
            expect(connectionRepo.updateStatus).not.toHaveBeenCalled();
        });
    });

    describe('disconnect', () => {
        it('faz logout e delete na Evolution best-effort', async () => {
            const conn = buildConnection({ evolutionInstanceName: 'omni-conn_1' });
            evolutionClient.logout.mockResolvedValueOnce(true);
            evolutionClient.deleteInstance.mockResolvedValueOnce(true);

            await service.disconnect(conn);

            expect(evolutionClient.logout).toHaveBeenCalledWith('omni-conn_1');
            expect(evolutionClient.deleteInstance).toHaveBeenCalledWith('omni-conn_1');
        });

        it('não lança mesmo se a Evolution falhar', async () => {
            const conn = buildConnection({ evolutionInstanceName: 'omni-conn_1' });
            evolutionClient.logout.mockResolvedValueOnce(false);
            evolutionClient.deleteInstance.mockResolvedValueOnce(false);

            await expect(service.disconnect(conn)).resolves.toBeUndefined();
        });

        it('não chama a Evolution se a conexão não tem evolutionInstanceName', async () => {
            const conn = buildConnection({ evolutionInstanceName: null });
            await service.disconnect(conn);
            expect(evolutionClient.logout).not.toHaveBeenCalled();
        });
    });
});
