import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import { OuvidoriaIngestBridgeService } from './ouvidoria-ingest-bridge.service';

function makeConfig(url: string | undefined): ConfigService {
    return { get: vi.fn().mockReturnValue(url) } as unknown as ConfigService;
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
                }),
            }),
        );
        expect(result).toBe('Entendi.\n\nVou registrar sua reclamação.');
    });

    it('retorna mensagem de fallback quando OUVIDORIA_MUNICIPAL_URL nao esta configurado', async () => {
        const fetchMock = vi.fn();
        global.fetch = fetchMock as unknown as typeof fetch;

        const service = new OuvidoriaIngestBridgeService(makeConfig(undefined));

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
        );

        const result = await service.handleIncomingMessage({
            tenantId: 'tenant-1',
            clientIdentifier: '+5511999999999',
            contentText: 'oi',
        });

        expect(result).toContain('não consegui registrar');
    });
});
