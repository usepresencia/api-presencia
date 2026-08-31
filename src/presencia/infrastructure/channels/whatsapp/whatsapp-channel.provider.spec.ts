import { describe, it, expect, vi, beforeEach } from 'vitest';
import { WhatsAppChannelProvider } from './whatsapp-channel.provider';
import type { WhatsAppTransportFactory } from '../../../application/whatsapp-transport.factory';
import type { MetaWhatsAppTransport } from './meta-whatsapp.transport';
import type { IWhatsAppConnectionRepository } from '../../../domain/whatsapp-connection.repository.interface';
import type { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';

describe('WhatsAppChannelProvider (fachada)', () => {
    let provider: WhatsAppChannelProvider;
    let transport: {
        parseIncoming: ReturnType<typeof vi.fn>;
        sendMessage: ReturnType<typeof vi.fn>;
        sendTypingIndicator: ReturnType<typeof vi.fn>;
        markAsRead: ReturnType<typeof vi.fn>;
        setOnlinePresence: ReturnType<typeof vi.fn>;
    };
    let metaTransport: {
        parseIncoming: ReturnType<typeof vi.fn>;
        resolveIncomingMedia: ReturnType<typeof vi.fn>;
    };
    let factory: { getTransport: ReturnType<typeof vi.fn> };
    let connectionRepo: {
        findDefaultByTenantId: ReturnType<typeof vi.fn>;
        findById: ReturnType<typeof vi.fn>;
    };
    let prisma: { conversation: { findUnique: ReturnType<typeof vi.fn> } };

    beforeEach(() => {
        transport = {
            parseIncoming: vi.fn(),
            sendMessage: vi.fn().mockResolvedValue({ messageId: 'wamid_1' }),
            sendTypingIndicator: vi.fn().mockResolvedValue(undefined),
            markAsRead: vi.fn().mockResolvedValue(undefined),
            setOnlinePresence: vi.fn().mockResolvedValue(undefined),
        };
        metaTransport = {
            parseIncoming: vi.fn().mockResolvedValue({ tenantId: 't1' }),
            resolveIncomingMedia: vi
                .fn()
                .mockResolvedValue({ buffer: Buffer.from('x'), mimeType: 'image/jpeg' }),
        };
        factory = { getTransport: vi.fn().mockReturnValue(transport) };
        connectionRepo = {
            findDefaultByTenantId: vi
                .fn()
                .mockResolvedValue({ id: 'conn_1', provider: 'meta_cloud' }),
            findById: vi.fn(),
        };
        prisma = { conversation: { findUnique: vi.fn().mockResolvedValue(null) } };
        provider = new WhatsAppChannelProvider(
            factory as unknown as WhatsAppTransportFactory,
            metaTransport as unknown as MetaWhatsAppTransport,
            connectionRepo as unknown as IWhatsAppConnectionRepository,
            prisma as unknown as PrismaService,
        );
    });

    it('sendMessage resolve a conexão padrão e delega pro transport escolhido pela factory', async () => {
        const result = await provider.sendMessage({
            tenantId: 't1',
            clientIdentifier: '5511999999999',
            content: 'oi',
        });
        expect(connectionRepo.findDefaultByTenantId).toHaveBeenCalledWith('t1');
        expect(factory.getTransport).toHaveBeenCalledWith({ id: 'conn_1', provider: 'meta_cloud' });
        expect(transport.sendMessage).toHaveBeenCalledWith(
            { id: 'conn_1', provider: 'meta_cloud' },
            expect.objectContaining({ tenantId: 't1', content: 'oi' }),
        );
        expect(result).toEqual({ messageId: 'wamid_1' });
    });

    it('sendMessage usa a conexão da Conversation quando ela tem connectionId', async () => {
        prisma.conversation.findUnique.mockResolvedValueOnce({ connectionId: 'conn_evo' });
        connectionRepo.findById.mockResolvedValueOnce({ id: 'conn_evo', provider: 'evolution' });

        await provider.sendMessage({
            tenantId: 't1',
            clientIdentifier: '5511999999999',
            content: 'oi',
        });

        expect(connectionRepo.findById).toHaveBeenCalledWith('conn_evo');
        expect(connectionRepo.findDefaultByTenantId).not.toHaveBeenCalled();
        expect(factory.getTransport).toHaveBeenCalledWith({
            id: 'conn_evo',
            provider: 'evolution',
        });
    });

    it('sendMessage cai em findDefaultByTenantId quando a conversa não existe ainda', async () => {
        prisma.conversation.findUnique.mockResolvedValueOnce(null);

        await provider.sendMessage({
            tenantId: 't1',
            clientIdentifier: '5511999999999',
            content: 'oi',
        });

        expect(connectionRepo.findDefaultByTenantId).toHaveBeenCalledWith('t1');
    });

    it('sendMessage lança se não há conexão padrão', async () => {
        connectionRepo.findDefaultByTenantId.mockResolvedValueOnce(null);
        await expect(
            provider.sendMessage({
                tenantId: 't1',
                clientIdentifier: '5511999999999',
                content: 'oi',
            }),
        ).rejects.toThrow('Conexão WhatsApp não disponível');
    });

    it('sendTypingIndicator resolve a conexão padrão e delega pro transport com clientIdentifier/messageId/delayMs', async () => {
        await provider.sendTypingIndicator('t1', '+5511999999999', 'wamid_1', 3000);
        expect(transport.sendTypingIndicator).toHaveBeenCalledWith(
            { id: 'conn_1', provider: 'meta_cloud' },
            { clientIdentifier: '+5511999999999', messageId: 'wamid_1', delayMs: 3000 },
        );
    });

    it('sendTypingIndicator usa a conexão da Conversation quando ela tem connectionId (mesmo roteamento do sendMessage)', async () => {
        prisma.conversation.findUnique.mockResolvedValueOnce({ connectionId: 'conn_evo' });
        connectionRepo.findById.mockResolvedValueOnce({ id: 'conn_evo', provider: 'evolution' });

        await provider.sendTypingIndicator('t1', '+5511999999999', 'MSG1', 3000);

        expect(connectionRepo.findById).toHaveBeenCalledWith('conn_evo');
        expect(connectionRepo.findDefaultByTenantId).not.toHaveBeenCalled();
        expect(factory.getTransport).toHaveBeenCalledWith({
            id: 'conn_evo',
            provider: 'evolution',
        });
    });

    it('sendTypingIndicator não lança se não há conexão padrão (best-effort)', async () => {
        connectionRepo.findDefaultByTenantId.mockResolvedValueOnce(null);
        await expect(
            provider.sendTypingIndicator('t1', '+5511999999999', 'wamid_1', 3000),
        ).resolves.toBeUndefined();
    });

    it('markAsRead resolve a conexão da Conversation e delega pro transport', async () => {
        prisma.conversation.findUnique.mockResolvedValueOnce({ connectionId: 'conn_evo' });
        connectionRepo.findById.mockResolvedValueOnce({ id: 'conn_evo', provider: 'evolution' });

        await provider.markAsRead('t1', '+5511999999999', 'MSG1');

        expect(factory.getTransport).toHaveBeenCalledWith({
            id: 'conn_evo',
            provider: 'evolution',
        });
        expect(transport.markAsRead).toHaveBeenCalledWith(
            { id: 'conn_evo', provider: 'evolution' },
            { clientIdentifier: '+5511999999999', messageId: 'MSG1' },
        );
    });

    it('markAsRead não lança se não há conexão padrão (best-effort)', async () => {
        connectionRepo.findDefaultByTenantId.mockResolvedValueOnce(null);
        await expect(
            provider.markAsRead('t1', '+5511999999999', 'wamid_1'),
        ).resolves.toBeUndefined();
    });

    it('setOnlinePresence resolve a conexão da Conversation e delega pro transport', async () => {
        prisma.conversation.findUnique.mockResolvedValueOnce({ connectionId: 'conn_evo' });
        connectionRepo.findById.mockResolvedValueOnce({ id: 'conn_evo', provider: 'evolution' });

        await provider.setOnlinePresence('t1', '+5511999999999', 'available');

        expect(factory.getTransport).toHaveBeenCalledWith({
            id: 'conn_evo',
            provider: 'evolution',
        });
        expect(transport.setOnlinePresence).toHaveBeenCalledWith(
            { id: 'conn_evo', provider: 'evolution' },
            { clientIdentifier: '+5511999999999', presence: 'available' },
        );
    });

    it('setOnlinePresence não lança se não há conexão padrão (best-effort)', async () => {
        connectionRepo.findDefaultByTenantId.mockResolvedValueOnce(null);
        await expect(
            provider.setOnlinePresence('t1', '+5511999999999', 'unavailable'),
        ).resolves.toBeUndefined();
    });

    it('parseIncoming delega pro MetaWhatsAppTransport (única origem hoje)', async () => {
        const result = await provider.parseIncoming({ some: 'payload' });
        expect(metaTransport.parseIncoming).toHaveBeenCalledWith({ some: 'payload' });
        expect(result).toEqual({ tenantId: 't1' });
    });

    it('resolveIncomingMedia resolve a conexão padrão e delega direto pro MetaWhatsAppTransport', async () => {
        const result = await provider.resolveIncomingMedia('t1', 'media_1');
        expect(metaTransport.resolveIncomingMedia).toHaveBeenCalledWith(
            { id: 'conn_1', provider: 'meta_cloud' },
            'media_1',
        );
        expect(result).toEqual({ buffer: Buffer.from('x'), mimeType: 'image/jpeg' });
    });

    it('resolveIncomingMedia devolve null se não há conexão padrão', async () => {
        connectionRepo.findDefaultByTenantId.mockResolvedValueOnce(null);
        expect(await provider.resolveIncomingMedia('t1', 'media_1')).toBeNull();
    });
});
