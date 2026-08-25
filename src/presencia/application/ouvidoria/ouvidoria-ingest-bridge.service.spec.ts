import { describe, it, expect, vi, afterEach } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import type { CloudinaryMediaService } from '@/shared/application/media/cloudinary-media.service';
import type { WhatsAppChannelProvider } from '../../infrastructure/channels/whatsapp/whatsapp-channel.provider';
import { OuvidoriaIngestBridgeService } from './ouvidoria-ingest-bridge.service';

function makeConfig(url: string | undefined): ConfigService {
    return { get: vi.fn().mockReturnValue(url) } as unknown as ConfigService;
}

function makeWhatsappProvider(
    resolved: { buffer: Buffer; mimeType: string } | null = null,
): WhatsAppChannelProvider {
    return {
        resolveIncomingMedia: vi.fn().mockResolvedValue(resolved),
    } as unknown as WhatsAppChannelProvider;
}

function makeCloudinaryMedia(uploadedUrl: string | null = null): CloudinaryMediaService {
    return {
        uploadBuffer: vi.fn().mockResolvedValue(uploadedUrl),
    } as unknown as CloudinaryMediaService;
}

describe('OuvidoriaIngestBridgeService', () => {
    const originalFetch = global.fetch;

    afterEach(() => {
        global.fetch = originalFetch;
        vi.restoreAllMocks();
    });

    it('encaminha a mensagem pro /api/ingest e junta replyMessages com linha dupla', async () => {
        const fetchMock = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({ replyMessages: ['Entendi.', 'Vou registrar sua reclamação.'] }),
        });
        global.fetch = fetchMock as unknown as typeof fetch;

        const service = new OuvidoriaIngestBridgeService(
            makeConfig('https://ouvidoria.example.com'),
            makeWhatsappProvider(),
            makeCloudinaryMedia(),
        );

        const result = await service.handleIncomingMessage({
            tenantId: 'tenant-1',
            clientIdentifier: '+5511999999999',
            contentText: 'Tem um buraco na minha rua',
        });

        expect(fetchMock).toHaveBeenCalledWith(
            'https://ouvidoria.example.com/api/ingest',
            expect.objectContaining({
                method: 'POST',
                body: JSON.stringify({
                    tenantId: 'tenant-1',
                    contactPhone: '+5511999999999',
                    contactNome: undefined,
                    contentText: 'Tem um buraco na minha rua',
                    contentImageUrl: undefined,
                    contentAudioUrl: undefined,
                }),
            }),
        );
        expect(result).toBe('Entendi.\n\nVou registrar sua reclamação.');
    });

    it('retorna mensagem de fallback quando OUVIDORIA_MUNICIPAL_URL nao esta configurado', async () => {
        const fetchMock = vi.fn();
        global.fetch = fetchMock as unknown as typeof fetch;

        const service = new OuvidoriaIngestBridgeService(
            makeConfig(undefined),
            makeWhatsappProvider(),
            makeCloudinaryMedia(),
        );

        const result = await service.handleIncomingMessage({
            tenantId: 'tenant-1',
            clientIdentifier: '+5511999999999',
            contentText: 'oi',
        });

        expect(fetchMock).not.toHaveBeenCalled();
        expect(result).toContain('não consegui registrar');
    });

    it('retorna mensagem de fallback quando /api/ingest responde com erro', async () => {
        const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 500 });
        global.fetch = fetchMock as unknown as typeof fetch;

        const service = new OuvidoriaIngestBridgeService(
            makeConfig('https://ouvidoria.example.com'),
            makeWhatsappProvider(),
            makeCloudinaryMedia(),
        );

        const result = await service.handleIncomingMessage({
            tenantId: 'tenant-1',
            clientIdentifier: '+5511999999999',
            contentText: 'oi',
        });

        expect(result).toContain('não consegui registrar');
    });

    it('retorna mensagem de fallback quando a chamada lanca uma excecao', async () => {
        const fetchMock = vi.fn().mockRejectedValue(new Error('network down'));
        global.fetch = fetchMock as unknown as typeof fetch;

        const service = new OuvidoriaIngestBridgeService(
            makeConfig('https://ouvidoria.example.com'),
            makeWhatsappProvider(),
            makeCloudinaryMedia(),
        );

        const result = await service.handleIncomingMessage({
            tenantId: 'tenant-1',
            clientIdentifier: '+5511999999999',
            contentText: 'oi',
        });

        expect(result).toContain('não consegui registrar');
    });

    it('resolve a mídia de imagem, sobe pro Cloudinary e manda contentImageUrl pro ingest', async () => {
        const fetchMock = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({ replyMessages: ['Recebi a foto, obrigado.'] }),
        });
        global.fetch = fetchMock as unknown as typeof fetch;

        const buffer = Buffer.from('fake-image-bytes');
        const whatsappProvider = makeWhatsappProvider({ buffer, mimeType: 'image/jpeg' });
        const cloudinaryMedia = makeCloudinaryMedia(
            'https://res.cloudinary.com/x/image/upload/v1/foo.jpg',
        );

        const service = new OuvidoriaIngestBridgeService(
            makeConfig('https://ouvidoria.example.com'),
            whatsappProvider,
            cloudinaryMedia,
        );

        const result = await service.handleIncomingMessage({
            tenantId: 'tenant-1',
            clientIdentifier: '+5511999999999',
            contentText: '[image]',
            mediaId: 'media-123',
            mediaKind: 'image',
        });

        expect(whatsappProvider.resolveIncomingMedia).toHaveBeenCalledWith('tenant-1', 'media-123');
        expect(cloudinaryMedia.uploadBuffer).toHaveBeenCalledWith(buffer, {
            resourceType: 'image',
            folder: 'ouvidoria-inbound',
        });
        expect(fetchMock).toHaveBeenCalledWith(
            expect.any(String),
            expect.objectContaining({
                body: expect.stringContaining(
                    '"contentImageUrl":"https://res.cloudinary.com/x/image/upload/v1/foo.jpg"',
                ),
            }),
        );
        expect(result).toBe('Recebi a foto, obrigado.');
    });

    it('resolve a mídia de áudio como resourceType video (Cloudinary não tem tipo audio dedicado)', async () => {
        const fetchMock = vi
            .fn()
            .mockResolvedValue({ ok: true, json: async () => ({ replyMessages: [] }) });
        global.fetch = fetchMock as unknown as typeof fetch;

        const buffer = Buffer.from('fake-audio-bytes');
        const whatsappProvider = makeWhatsappProvider({ buffer, mimeType: 'audio/ogg' });
        const cloudinaryMedia = makeCloudinaryMedia(
            'https://res.cloudinary.com/x/video/upload/v1/foo.ogg',
        );

        const service = new OuvidoriaIngestBridgeService(
            makeConfig('https://ouvidoria.example.com'),
            whatsappProvider,
            cloudinaryMedia,
        );

        await service.handleIncomingMessage({
            tenantId: 'tenant-1',
            clientIdentifier: '+5511999999999',
            contentText: '[audio]',
            mediaId: 'media-456',
            mediaKind: 'audio',
        });

        expect(cloudinaryMedia.uploadBuffer).toHaveBeenCalledWith(buffer, {
            resourceType: 'video',
            folder: 'ouvidoria-inbound',
        });
    });

    it('segue sem contentImageUrl quando resolveIncomingMedia retorna null', async () => {
        const fetchMock = vi
            .fn()
            .mockResolvedValue({ ok: true, json: async () => ({ replyMessages: [] }) });
        global.fetch = fetchMock as unknown as typeof fetch;

        const whatsappProvider = makeWhatsappProvider(null);
        const cloudinaryMedia = makeCloudinaryMedia();

        const service = new OuvidoriaIngestBridgeService(
            makeConfig('https://ouvidoria.example.com'),
            whatsappProvider,
            cloudinaryMedia,
        );

        await service.handleIncomingMessage({
            tenantId: 'tenant-1',
            clientIdentifier: '+5511999999999',
            contentText: '[image]',
            mediaId: 'media-789',
            mediaKind: 'image',
        });

        expect(cloudinaryMedia.uploadBuffer).not.toHaveBeenCalled();
        const [, options] = fetchMock.mock.calls[0] as [string, { body: string }];
        expect(options.body).not.toContain('contentImageUrl');
    });
});
