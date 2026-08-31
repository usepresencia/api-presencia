import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { EvolutionWhatsAppClient } from './evolution-whatsapp.client';

function jsonResponse(status: number, body: unknown): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
    });
}

describe('EvolutionWhatsAppClient', () => {
    let client: EvolutionWhatsAppClient;
    const fetchMock = vi.fn();

    beforeEach(() => {
        vi.stubGlobal('fetch', fetchMock);
        fetchMock.mockReset();
        const config = {
            get: (key: string) =>
                ({
                    EVOLUTION_API_URL: 'http://evolution-api:8080',
                    EVOLUTION_API_KEY: 'test-key',
                })[key],
        } as unknown as ConfigService;
        client = new EvolutionWhatsAppClient(config);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe('createInstance', () => {
        it('devolve o qrCodeBase64 em caso de sucesso', async () => {
            fetchMock.mockResolvedValueOnce(
                jsonResponse(201, {
                    instance: { instanceName: 'omni-x', status: 'connecting' },
                    qrcode: { code: '2@abc', base64: 'data:image/png;base64,AAA' },
                }),
            );
            const result = await client.createInstance('omni-x');
            expect(result).toEqual({ qrCodeBase64: 'data:image/png;base64,AAA' });
            const [url, init] = fetchMock.mock.calls[0];
            expect(String(url)).toBe('http://evolution-api:8080/instance/create');
            expect(init.headers.apikey).toBe('test-key');
            expect(JSON.parse(init.body)).toEqual({
                instanceName: 'omni-x',
                qrcode: true,
                integration: 'WHATSAPP-BAILEYS',
            });
        });

        it('devolve null em erro HTTP', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(400, { message: 'invalid' }));
            const result = await client.createInstance('omni-x');
            expect(result).toBeNull();
        });

        it('devolve null em erro de rede', async () => {
            fetchMock.mockRejectedValueOnce(new Error('network down'));
            const result = await client.createInstance('omni-x');
            expect(result).toBeNull();
        });
    });

    describe('setWebhook', () => {
        it('devolve true em caso de sucesso', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(201, { webhook: { enabled: true } }));
            const ok = await client.setWebhook(
                'omni-x',
                'https://api.example/webhook/whatsapp/evolution',
                ['CONNECTION_UPDATE', 'MESSAGES_UPSERT'],
            );
            expect(ok).toBe(true);
            const [url, init] = fetchMock.mock.calls[0];
            expect(String(url)).toBe('http://evolution-api:8080/webhook/set/omni-x');
            expect(JSON.parse(init.body)).toEqual({
                webhook: {
                    url: 'https://api.example/webhook/whatsapp/evolution',
                    enabled: true,
                    events: ['CONNECTION_UPDATE', 'MESSAGES_UPSERT'],
                },
            });
        });

        it('devolve false em erro HTTP', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(500, {}));
            const ok = await client.setWebhook('omni-x', 'https://api.example/webhook', [
                'CONNECTION_UPDATE',
            ]);
            expect(ok).toBe(false);
        });
    });

    describe('fetchInstanceNumber', () => {
        it('devolve o número em caso de sucesso', async () => {
            fetchMock.mockResolvedValueOnce(
                jsonResponse(200, [
                    {
                        connectionStatus: 'open',
                        ownerJid: '5511999999999@s.whatsapp.net',
                        number: '5511999999999',
                    },
                ]),
            );
            const number = await client.fetchInstanceNumber('omni-x');
            expect(number).toBe('5511999999999');
        });

        it('devolve null quando a lista vem vazia', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(200, []));
            const number = await client.fetchInstanceNumber('omni-x');
            expect(number).toBeNull();
        });

        it('devolve null em erro HTTP', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(404, {}));
            const number = await client.fetchInstanceNumber('omni-x');
            expect(number).toBeNull();
        });
    });

    describe('regenerateQrCode', () => {
        it('devolve o qrCodeBase64 em caso de sucesso', async () => {
            fetchMock.mockResolvedValueOnce(
                jsonResponse(200, {
                    qrcode: { code: '2@xyz', base64: 'data:image/png;base64,BBB' },
                }),
            );
            const result = await client.regenerateQrCode('omni-x');
            expect(result).toEqual({ qrCodeBase64: 'data:image/png;base64,BBB' });
            expect(String(fetchMock.mock.calls[0][0])).toBe(
                'http://evolution-api:8080/instance/connect/omni-x',
            );
        });

        it('devolve null em erro HTTP', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(404, {}));
            const result = await client.regenerateQrCode('omni-x');
            expect(result).toBeNull();
        });
    });

    describe('logout', () => {
        it('devolve true em caso de sucesso', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(200, { status: 'SUCCESS', error: false }));
            const ok = await client.logout('omni-x');
            expect(ok).toBe(true);
            expect(fetchMock.mock.calls[0][1].method).toBe('DELETE');
            expect(String(fetchMock.mock.calls[0][0])).toBe(
                'http://evolution-api:8080/instance/logout/omni-x',
            );
        });

        it('devolve false em erro HTTP', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(404, {}));
            const ok = await client.logout('omni-x');
            expect(ok).toBe(false);
        });
    });

    describe('deleteInstance', () => {
        it('devolve true em caso de sucesso', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(200, { status: 'SUCCESS', error: false }));
            const ok = await client.deleteInstance('omni-x');
            expect(ok).toBe(true);
            expect(fetchMock.mock.calls[0][1].method).toBe('DELETE');
            expect(String(fetchMock.mock.calls[0][0])).toBe(
                'http://evolution-api:8080/instance/delete/omni-x',
            );
        });

        it('devolve false em erro de rede', async () => {
            fetchMock.mockRejectedValueOnce(new Error('network down'));
            const ok = await client.deleteInstance('omni-x');
            expect(ok).toBe(false);
        });
    });

    describe('sendText', () => {
        it('devolve o messageId em caso de sucesso', async () => {
            fetchMock.mockResolvedValueOnce(
                jsonResponse(201, { key: { id: 'MSG123' }, message: { conversation: 'oi' } }),
            );
            const result = await client.sendText('omni-x', '5511999999999', 'oi');
            expect(result).toEqual({ messageId: 'MSG123' });
            const [url, init] = fetchMock.mock.calls[0];
            expect(String(url)).toBe('http://evolution-api:8080/message/sendText/omni-x');
            expect(JSON.parse(init.body)).toEqual({ number: '5511999999999', text: 'oi' });
        });

        it('devolve null em erro HTTP', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(400, {}));
            const result = await client.sendText('omni-x', '5511999999999', 'oi');
            expect(result).toBeNull();
        });

        it('devolve null em erro de rede', async () => {
            fetchMock.mockRejectedValueOnce(new Error('network down'));
            const result = await client.sendText('omni-x', '5511999999999', 'oi');
            expect(result).toBeNull();
        });
    });

    describe('sendPresence', () => {
        it('devolve true em caso de sucesso', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(201, {}));
            const ok = await client.sendPresence('omni-x', '5511999999999', 'composing', 3000);
            expect(ok).toBe(true);
            const [url, init] = fetchMock.mock.calls[0];
            expect(String(url)).toBe('http://evolution-api:8080/chat/sendPresence/omni-x');
            expect(JSON.parse(init.body)).toEqual({
                number: '5511999999999',
                presence: 'composing',
                delay: 3000,
            });
        });

        it('aceita presence "available" (ficar online)', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(201, {}));
            const ok = await client.sendPresence('omni-x', '5511999999999', 'available', 0);
            expect(ok).toBe(true);
            const [, init] = fetchMock.mock.calls[0];
            expect(JSON.parse(init.body)).toEqual({
                number: '5511999999999',
                presence: 'available',
                delay: 0,
            });
        });

        it('aceita presence "unavailable" (ficar offline)', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(201, {}));
            const ok = await client.sendPresence('omni-x', '5511999999999', 'unavailable', 0);
            expect(ok).toBe(true);
            const [, init] = fetchMock.mock.calls[0];
            expect(JSON.parse(init.body)).toEqual({
                number: '5511999999999',
                presence: 'unavailable',
                delay: 0,
            });
        });

        it('devolve false em erro HTTP', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(400, {}));
            const ok = await client.sendPresence('omni-x', '5511999999999', 'composing', 3000);
            expect(ok).toBe(false);
        });

        it('devolve false em erro de rede', async () => {
            fetchMock.mockRejectedValueOnce(new Error('network down'));
            const ok = await client.sendPresence('omni-x', '5511999999999', 'composing', 3000);
            expect(ok).toBe(false);
        });
    });

    describe('markAsRead', () => {
        const readMessages = [
            { remoteJid: '5511999999999@s.whatsapp.net', fromMe: false, id: 'MSG1' },
        ];

        it('devolve true em caso de sucesso', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(201, {}));
            const ok = await client.markAsRead('omni-x', readMessages);
            expect(ok).toBe(true);
            const [url, init] = fetchMock.mock.calls[0];
            expect(String(url)).toBe('http://evolution-api:8080/chat/markMessageAsRead/omni-x');
            expect(JSON.parse(init.body)).toEqual({ readMessages });
        });

        it('devolve false em erro HTTP', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(400, {}));
            const ok = await client.markAsRead('omni-x', readMessages);
            expect(ok).toBe(false);
        });

        it('devolve false em erro de rede', async () => {
            fetchMock.mockRejectedValueOnce(new Error('network down'));
            const ok = await client.markAsRead('omni-x', readMessages);
            expect(ok).toBe(false);
        });
    });
});
