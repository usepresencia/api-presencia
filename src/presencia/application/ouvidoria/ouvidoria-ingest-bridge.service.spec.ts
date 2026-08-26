import { describe, it, expect, vi, afterEach } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import type { CloudinaryMediaService } from '@/shared/application/media/cloudinary-media.service';
import type { WhatsAppChannelProvider } from '../../infrastructure/channels/whatsapp/whatsapp-channel.provider';
import { OuvidoriaIngestBridgeService } from './ouvidoria-ingest-bridge.service';

function makeConfig(values: Record<string, string | undefined>): ConfigService {
    return { get: vi.fn((key: string) => values[key]) } as unknown as ConfigService;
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

    it('encaminha a mensagem pro /api/ingest e junta replyMessages com o marcador de bolhas', async () => {
        const fetchMock = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({ replyMessages: ['Entendi.', 'Vou registrar sua reclamação.'] }),
        });
        global.fetch = fetchMock as unknown as typeof fetch;

        const service = new OuvidoriaIngestBridgeService(
            makeConfig({ OUVIDORIA_MUNICIPAL_URL: 'https://ouvidoria.example.com' }),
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
        expect(result).toBe('Entendi.---MSG_BREAK---Vou registrar sua reclamação.');
    });

    it('manda o header x-internal-token quando OUVIDORIA_INGEST_SECRET está configurado', async () => {
        const fetchMock = vi
            .fn()
            .mockResolvedValue({ ok: true, json: async () => ({ replyMessages: ['ok'] }) });
        global.fetch = fetchMock as unknown as typeof fetch;

        const service = new OuvidoriaIngestBridgeService(
            makeConfig({
                OUVIDORIA_MUNICIPAL_URL: 'https://ouvidoria.example.com',
                OUVIDORIA_INGEST_SECRET: 'segredo-123',
            }),
            makeWhatsappProvider(),
            makeCloudinaryMedia(),
        );

        await service.handleIncomingMessage({
            tenantId: 'tenant-1',
            clientIdentifier: '+5511999999999',
            contentText: 'oi',
        });

        const [, options] = fetchMock.mock.calls[0] as [
            string,
            { headers: Record<string, string> },
        ];
        expect(options.headers['x-internal-token']).toBe('segredo-123');
    });

    it('não manda o header x-internal-token quando OUVIDORIA_INGEST_SECRET não está configurado', async () => {
        const fetchMock = vi
            .fn()
            .mockResolvedValue({ ok: true, json: async () => ({ replyMessages: ['ok'] }) });
        global.fetch = fetchMock as unknown as typeof fetch;

        const service = new OuvidoriaIngestBridgeService(
            makeConfig({ OUVIDORIA_MUNICIPAL_URL: 'https://ouvidoria.example.com' }),
            makeWhatsappProvider(),
            makeCloudinaryMedia(),
        );

        await service.handleIncomingMessage({
            tenantId: 'tenant-1',
            clientIdentifier: '+5511999999999',
            contentText: 'oi',
        });

        const [, options] = fetchMock.mock.calls[0] as [
            string,
            { headers: Record<string, string> },
        ];
        expect(options.headers['x-internal-token']).toBeUndefined();
    });

    it('retorna mensagem de fallback quando OUVIDORIA_MUNICIPAL_URL nao esta configurado', async () => {
        const fetchMock = vi.fn();
        global.fetch = fetchMock as unknown as typeof fetch;

        const service = new OuvidoriaIngestBridgeService(
            makeConfig({}),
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
            makeConfig({ OUVIDORIA_MUNICIPAL_URL: 'https://ouvidoria.example.com' }),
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
            makeConfig({ OUVIDORIA_MUNICIPAL_URL: 'https://ouvidoria.example.com' }),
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

    it('retorna mensagem de fallback quando replyMessages vem vazio', async () => {
        const fetchMock = vi
            .fn()
            .mockResolvedValue({ ok: true, json: async () => ({ replyMessages: [] }) });
        global.fetch = fetchMock as unknown as typeof fetch;

        const service = new OuvidoriaIngestBridgeService(
            makeConfig({ OUVIDORIA_MUNICIPAL_URL: 'https://ouvidoria.example.com' }),
            makeWhatsappProvider(),
            makeCloudinaryMedia(),
        );

        const result = await service.handleIncomingMessage({
            tenantId: 'tenant-1',
            clientIdentifier: '+5511999999999',
            contentText: 'bom dia',
        });

        expect(result).toContain('não consegui registrar');
    });

    it('fica em silencio, sem fallback, quando o ingest devolve silent: true', async () => {
        const fetchMock = vi
            .fn()
            .mockResolvedValue({
                ok: true,
                json: async () => ({ replyMessages: [], silent: true }),
            });
        global.fetch = fetchMock as unknown as typeof fetch;

        const service = new OuvidoriaIngestBridgeService(
            makeConfig({ OUVIDORIA_MUNICIPAL_URL: 'https://ouvidoria.example.com' }),
            makeWhatsappProvider(),
            makeCloudinaryMedia(),
        );

        const result = await service.handleIncomingMessage({
            tenantId: 'tenant-1',
            clientIdentifier: '+5511999999999',
            contentText: 'bom dia',
        });

        expect(result).toBe('');
    });

    it('neutraliza uma mensagem que reproduza o marcador de bolhas literal', async () => {
        const fetchMock = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({ replyMessages: ['---MSG_BREAK---', 'segunda mensagem'] }),
        });
        global.fetch = fetchMock as unknown as typeof fetch;

        const service = new OuvidoriaIngestBridgeService(
            makeConfig({ OUVIDORIA_MUNICIPAL_URL: 'https://ouvidoria.example.com' }),
            makeWhatsappProvider(),
            makeCloudinaryMedia(),
        );

        const result = await service.handleIncomingMessage({
            tenantId: 'tenant-1',
            clientIdentifier: '+5511999999999',
            contentText: 'oi',
        });

        // O parser real do outro lado faz um split ingênuo por substring
        // ('---MSG_BREAK---'); se a mensagem original (que É esse texto
        // literal) não fosse neutralizada, a contagem de ocorrências seria 2
        // (a dela + o separador real do join), corrompendo a divisão em bolhas.
        const separatorCount = result.split('---MSG_BREAK---').length - 1;
        expect(separatorCount).toBe(1);
        expect(result).toContain('segunda mensagem');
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
            makeConfig({ OUVIDORIA_MUNICIPAL_URL: 'https://ouvidoria.example.com' }),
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
            makeConfig({ OUVIDORIA_MUNICIPAL_URL: 'https://ouvidoria.example.com' }),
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

    it('segue sem contentImageUrl quando resolveIncomingMedia retorna null, e troca o texto placeholder', async () => {
        const fetchMock = vi
            .fn()
            .mockResolvedValue({ ok: true, json: async () => ({ replyMessages: ['ok'] }) });
        global.fetch = fetchMock as unknown as typeof fetch;

        const whatsappProvider = makeWhatsappProvider(null);
        const cloudinaryMedia = makeCloudinaryMedia();

        const service = new OuvidoriaIngestBridgeService(
            makeConfig({ OUVIDORIA_MUNICIPAL_URL: 'https://ouvidoria.example.com' }),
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
        // O placeholder cru "[image]" não deve ir pro classificador como se fosse
        // o que o cidadão escreveu; vira um sinal explícito de falha de leitura.
        const body = JSON.parse(options.body) as { contentText: string };
        expect(body.contentText).not.toBe('[image]');
        expect(body.contentText).toContain('não pôde ser lido');
    });
});
