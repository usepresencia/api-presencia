import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { WhatsAppActivationService } from './whatsapp-activation.service';
import type { MetaWhatsAppClient } from '../infrastructure/channels/whatsapp/meta-whatsapp.client';
import type { EncryptionService } from '@/shared/infrastructure/crypto/encryption.service';
import type { IWhatsAppConnectionRepository } from '../domain/whatsapp-connection.repository.interface';
import type { WhatsAppConnectionEntity } from '../domain/whatsapp-connection.types';
import {
    blockedExclusiveHealthFixture,
    healthyHealthFixture,
    coexistenceHealthFixture,
} from './__fixtures__/whatsapp-health.fixtures';

function makeConnection(
    overrides: Partial<WhatsAppConnectionEntity> = {},
): WhatsAppConnectionEntity {
    return {
        id: 'conn_1',
        tenantId: 'tenant_1',
        phoneNumberId: 'phone_1',
        whatsAppBusinessAccountId: 'waba_1',
        accessToken: 'tok_1',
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
        ...overrides,
    } as WhatsAppConnectionEntity;
}

describe('WhatsAppActivationService', () => {
    let service: WhatsAppActivationService;
    let metaClient: {
        subscribeAppToWaba: ReturnType<typeof vi.fn>;
        getPhoneHealth: ReturnType<typeof vi.fn>;
        getPhoneMetadata: ReturnType<typeof vi.fn>;
        getBusinessVerification: ReturnType<typeof vi.fn>;
        getConversationAnalyticsToday: ReturnType<typeof vi.fn>;
        registerPhone: ReturnType<typeof vi.fn>;
        exchangeCodeForToken: ReturnType<typeof vi.fn>;
    };
    let encryption: { encrypt: ReturnType<typeof vi.fn>; decrypt: ReturnType<typeof vi.fn> };
    let repo: {
        updateHealth: ReturnType<typeof vi.fn>;
        updateStatus: ReturnType<typeof vi.fn>;
        findById: ReturnType<typeof vi.fn>;
    };

    beforeEach(() => {
        metaClient = {
            subscribeAppToWaba: vi.fn().mockResolvedValue(true),
            getPhoneHealth: vi.fn(),
            getPhoneMetadata: vi
                .fn()
                .mockResolvedValue({ display_phone_number: '+55 45 9153-2894' }),
            getBusinessVerification: vi
                .fn()
                .mockResolvedValue({ business_verification_status: 'verified' }),
            getConversationAnalyticsToday: vi.fn().mockResolvedValue(null),
            registerPhone: vi.fn(),
            exchangeCodeForToken: vi.fn(),
        };
        encryption = {
            encrypt: vi.fn((p: string) => `enc(${p})`),
            decrypt: vi.fn(),
        };
        repo = {
            updateHealth: vi.fn().mockResolvedValue(undefined),
            updateStatus: vi.fn().mockResolvedValue(undefined),
            findById: vi.fn().mockImplementation(async () => makeConnection()),
        };
        const config = {
            get: (key: string) =>
                ({ META_APP_SECRET: 'secret', META_SYSTEM_USER_TOKEN: 'sys_tok' })[key],
        } as unknown as ConfigService;
        service = new WhatsAppActivationService(
            metaClient as unknown as MetaWhatsAppClient,
            encryption as unknown as EncryptionService,
            config,
            repo as unknown as IWhatsAppConnectionRepository,
        );
    });

    it('caminho exclusivo: health com 141000 chama registerPhone com PIN de 6 dígitos e persiste connected', async () => {
        metaClient.getPhoneHealth
            .mockResolvedValueOnce(blockedExclusiveHealthFixture)
            .mockResolvedValueOnce(healthyHealthFixture);
        metaClient.registerPhone.mockResolvedValue({ ok: true });

        await service.activate(makeConnection(), 'tok_1');

        expect(metaClient.registerPhone).toHaveBeenCalledTimes(1);
        const pin = metaClient.registerPhone.mock.calls[0][1] as string;
        expect(pin).toMatch(/^\d{6}$/);
        // relê o health após o register
        expect(metaClient.getPhoneHealth).toHaveBeenCalledTimes(2);
        // o PIN persistido está cifrado, nunca em texto puro
        const pinUpdate = repo.updateHealth.mock.calls.find(c => c[1].twoStepPin !== undefined);
        expect(pinUpdate?.[1].twoStepPin).toBe(`enc(${pin})`);
        // register executado ⇒ modo cloud_api
        const finalUpdate = repo.updateHealth.mock.calls.at(-1)?.[1];
        expect(finalUpdate.detectedMode).toBe('cloud_api');
        expect(finalUpdate.canReceive).toBe(true);
        expect(repo.updateStatus).toHaveBeenCalledWith('conn_1', { status: 'connected' });
    });

    it('reaproveita o PIN já armazenado (cifrado) em vez de gerar um novo', async () => {
        metaClient.getPhoneHealth
            .mockResolvedValueOnce(blockedExclusiveHealthFixture)
            .mockResolvedValueOnce(healthyHealthFixture);
        metaClient.registerPhone.mockResolvedValue({ ok: true });
        encryption.decrypt.mockReturnValue('123456');

        await service.activate(makeConnection({ twoStepPin: 'enc(123456)' }), 'tok_1');

        expect(encryption.decrypt).toHaveBeenCalledWith('enc(123456)');
        expect(metaClient.registerPhone).toHaveBeenCalledWith('phone_1', '123456', 'tok_1');
        expect(encryption.encrypt).not.toHaveBeenCalled();
        const pinUpdate = repo.updateHealth.mock.calls.find(c => c[1].twoStepPin !== undefined);
        expect(pinUpdate).toBeUndefined();
    });

    it('PIN armazenado corrompido (decrypt lança): cai no fluxo de gerar PIN novo', async () => {
        metaClient.getPhoneHealth
            .mockResolvedValueOnce(blockedExclusiveHealthFixture)
            .mockResolvedValueOnce(healthyHealthFixture);
        metaClient.registerPhone.mockResolvedValue({ ok: true });
        encryption.decrypt.mockImplementation(() => {
            throw new Error('Payload cifrado inválido');
        });

        await service.activate(makeConnection({ twoStepPin: 'corrupted' }), 'tok_1');

        expect(metaClient.registerPhone).toHaveBeenCalledTimes(1);
        const pin = metaClient.registerPhone.mock.calls[0][1] as string;
        expect(pin).toMatch(/^\d{6}$/);
        expect(encryption.encrypt).toHaveBeenCalledWith(pin);
    });

    it('caminho coexistência: sem 141000 NÃO chama registerPhone', async () => {
        metaClient.getPhoneHealth.mockResolvedValue(coexistenceHealthFixture);

        await service.activate(makeConnection(), 'tok_1');

        expect(metaClient.registerPhone).not.toHaveBeenCalled();
        const finalUpdate = repo.updateHealth.mock.calls.at(-1)?.[1];
        expect(finalUpdate.detectedMode).toBe('coexistence');
        expect(repo.updateStatus).toHaveBeenCalledWith('conn_1', { status: 'connected' });
    });

    it('conflito de PIN: registerPhone falha, marca error com blocker e não faz retry', async () => {
        metaClient.getPhoneHealth.mockResolvedValue(blockedExclusiveHealthFixture);
        metaClient.registerPhone.mockResolvedValue({
            ok: false,
            errorCode: 133005,
            errorMessage: 'Two step verification PIN mismatch',
        });

        await service.activate(makeConnection(), 'tok_1');

        expect(metaClient.registerPhone).toHaveBeenCalledTimes(1);
        expect(repo.updateStatus).toHaveBeenCalledWith('conn_1', { status: 'error' });
        const finalUpdate = repo.updateHealth.mock.calls.at(-1)?.[1];
        const pinBlocker = finalUpdate.healthBlockers.find(
            (b: { code: number }) => b.code === 133005,
        );
        expect(pinBlocker.message).toContain('PIN');
    });

    it('registerPhone falha com número já registrado em outra conta (subcode 2388001): usa a mensagem da Meta como blocker', async () => {
        metaClient.getPhoneHealth.mockResolvedValue(blockedExclusiveHealthFixture);
        metaClient.registerPhone.mockResolvedValue({
            ok: false,
            errorCode: 100,
            errorMessage: 'Invalid parameter',
            errorSubcode: 2388001,
            errorUserMsg: 'Esse número já está registrado em uma conta do WhatsApp.',
        });

        await service.activate(makeConnection(), 'tok_1');

        expect(repo.updateStatus).toHaveBeenCalledWith('conn_1', { status: 'error' });
        const finalUpdate = repo.updateHealth.mock.calls.at(-1)?.[1];
        const blocker = finalUpdate.healthBlockers.find(
            (b: { code: number }) => b.code === 2388001,
        );
        expect(blocker.message).toBe('Esse número já está registrado em uma conta do WhatsApp.');
        expect(blocker.actionUrl).toMatch(/^https:\/\//);
    });

    it('ENCRYPTION_KEY ausente/inválida (encrypt lança): não propaga, marca error com blocker acionável', async () => {
        metaClient.getPhoneHealth.mockResolvedValue(blockedExclusiveHealthFixture);
        encryption.encrypt.mockImplementation(() => {
            throw new Error('ENCRYPTION_KEY ausente ou inválida');
        });

        const result = await service.activate(makeConnection(), 'tok_1');

        expect(metaClient.registerPhone).not.toHaveBeenCalled();
        expect(repo.updateStatus).toHaveBeenCalledWith('conn_1', { status: 'error' });
        const finalUpdate = repo.updateHealth.mock.calls.at(-1)?.[1];
        // Copy voltada ao usuário: o detalhe técnico (ENCRYPTION_KEY) fica só no log.
        expect(finalUpdate.healthBlockers).toContainEqual(
            expect.objectContaining({
                entity: 'PHONE_NUMBER',
                message: 'Não foi possível preparar o registro do número na Cloud API.',
                solution:
                    'Falha interna do sistema. Contate o suporte e reconecte o número em seguida.',
            }),
        );
        expect(result).toBeDefined();
    });

    it('falha de health: conexão persiste com lastHealthCheckAt nulo e status connected', async () => {
        metaClient.getPhoneHealth.mockResolvedValue(null);

        await service.activate(makeConnection(), 'tok_1');

        expect(metaClient.registerPhone).not.toHaveBeenCalled();
        const finalUpdate = repo.updateHealth.mock.calls.at(-1)?.[1];
        expect(finalUpdate.lastHealthCheckAt).toBeNull();
        expect(repo.updateStatus).toHaveBeenCalledWith('conn_1', { status: 'connected' });
    });

    it('falha de subscribe: marca error com blocker de webhook', async () => {
        metaClient.subscribeAppToWaba.mockResolvedValue(false);
        metaClient.getPhoneHealth.mockResolvedValue(coexistenceHealthFixture);

        await service.activate(makeConnection(), 'tok_1');

        expect(repo.updateStatus).toHaveBeenCalledWith('conn_1', { status: 'error' });
        const finalUpdate = repo.updateHealth.mock.calls.at(-1)?.[1];
        const webhookBlocker = finalUpdate.healthBlockers.find((b: { message: string }) =>
            b.message.includes('webhook'),
        );
        expect(webhookBlocker).toBeDefined();
    });

    it('activate: se findById não encontra a conexão, devolve a conexão em memória (sem cast/exceção)', async () => {
        metaClient.getPhoneHealth.mockResolvedValue(coexistenceHealthFixture);
        repo.findById.mockResolvedValue(undefined);
        const conn = makeConnection();

        const result = await service.activate(conn, 'tok_1');

        expect(result).toBe(conn);
    });

    describe('refreshHealth', () => {
        it('re-consulta o health e atualiza cache e lastHealthCheckAt', async () => {
            metaClient.getPhoneHealth.mockResolvedValue(healthyHealthFixture);
            const conn = makeConnection({ status: 'connected', detectedMode: 'cloud_api' });

            await service.refreshHealth(conn);

            const update = repo.updateHealth.mock.calls.at(-1)?.[1];
            expect(update.canReceive).toBe(true);
            expect(update.lastHealthCheckAt).toBeInstanceOf(Date);
            // modo já detectado não regride para o palpite do mapper
            expect(update.detectedMode).toBe('cloud_api');
        });

        it('usa META_SYSTEM_USER_TOKEN quando a conexão não tem accessToken', async () => {
            metaClient.getPhoneHealth.mockResolvedValue(healthyHealthFixture);
            const conn = makeConnection({
                accessToken: null,
                connectionType: 'platform_exclusive',
            });

            await service.refreshHealth(conn);

            expect(metaClient.getPhoneHealth).toHaveBeenCalledWith('phone_1', 'sys_tok');
        });

        it('falha de health no refresh não altera nada', async () => {
            metaClient.getPhoneHealth.mockResolvedValue(null);

            await service.refreshHealth(makeConnection());

            expect(repo.updateHealth).not.toHaveBeenCalled();
        });

        it('se findById não encontra a conexão, devolve a conexão em memória (sem cast/exceção)', async () => {
            metaClient.getPhoneHealth.mockResolvedValue(healthyHealthFixture);
            repo.findById.mockResolvedValue(undefined);
            const conn = makeConnection({ status: 'connected', detectedMode: 'cloud_api' });

            const result = await service.refreshHealth(conn);

            expect(result).toBe(conn);
        });
    });
});
