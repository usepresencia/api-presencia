import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { InternalServerErrorException, Logger } from '@nestjs/common';
import { WhatsAppConnectionType } from '@prisma/client';
import { MetaWhatsAppTransport } from './meta-whatsapp.transport';
import { DomainEventEmitterService } from '../../../application/events/domain-event-emitter.service';
import type { IWhatsAppConnectionRepository } from '../../../domain/whatsapp-connection.repository.interface';
import type { WhatsAppConnectionEntity } from '../../../domain/whatsapp-connection.types';

function jsonResponse(status: number, body: unknown): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
    });
}

function buildConnection(
    overrides: Partial<WhatsAppConnectionEntity> = {},
): WhatsAppConnectionEntity {
    return {
        id: 'conn_1',
        tenantId: 'tenant_1',
        phoneNumberId: 'phone_1',
        whatsAppBusinessAccountId: 'waba_1',
        accessToken: 'tok_biz',
        connectionType: WhatsAppConnectionType.coex,
        ...overrides,
    } as WhatsAppConnectionEntity;
}

describe('MetaWhatsAppTransport', () => {
    let transport: MetaWhatsAppTransport;
    let connectionRepo: {
        findByPhoneNumberId: ReturnType<typeof vi.fn>;
        updateStatus: ReturnType<typeof vi.fn>;
    };
    let domainEventEmitter: { emit: ReturnType<typeof vi.fn> };
    const fetchMock = vi.fn();

    beforeEach(() => {
        vi.stubGlobal('fetch', fetchMock);
        fetchMock.mockReset();
        connectionRepo = {
            findByPhoneNumberId: vi.fn(),
            updateStatus: vi.fn().mockResolvedValue(undefined),
        };
        domainEventEmitter = { emit: vi.fn() };
        const config = {
            get: (key: string) =>
                ({ META_APP_SECRET: undefined, META_SYSTEM_USER_TOKEN: 'sys_tok' })[key],
        } as unknown as ConfigService;
        transport = new MetaWhatsAppTransport(
            connectionRepo as unknown as IWhatsAppConnectionRepository,
            config,
            domainEventEmitter as unknown as DomainEventEmitterService,
        );
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe('parseIncoming', () => {
        it('devolve null quando não há messages (status update)', async () => {
            const result = await transport.parseIncoming({
                entry: [{ changes: [{ value: { metadata: { phone_number_id: 'p1' } } }] }],
            });
            expect(result).toBeNull();
        });

        it('devolve null quando falta phone_number_id', async () => {
            const result = await transport.parseIncoming({
                entry: [
                    {
                        changes: [
                            {
                                value: {
                                    messages: [
                                        {
                                            from: '5511999999999',
                                            type: 'text',
                                            text: { body: 'oi' },
                                        },
                                    ],
                                },
                            },
                        ],
                    },
                ],
            });
            expect(result).toBeNull();
        });

        it('devolve null quando a conexão não é encontrada', async () => {
            connectionRepo.findByPhoneNumberId.mockResolvedValueOnce(null);
            const result = await transport.parseIncoming({
                entry: [
                    {
                        changes: [
                            {
                                value: {
                                    metadata: { phone_number_id: 'p1' },
                                    messages: [
                                        {
                                            from: '5511999999999',
                                            type: 'text',
                                            text: { body: 'oi' },
                                        },
                                    ],
                                },
                            },
                        ],
                    },
                ],
            });
            expect(result).toBeNull();
        });

        it('normaliza uma mensagem de texto simples', async () => {
            connectionRepo.findByPhoneNumberId.mockResolvedValueOnce(buildConnection());
            const result = await transport.parseIncoming({
                entry: [
                    {
                        changes: [
                            {
                                value: {
                                    metadata: { phone_number_id: 'p1' },
                                    contacts: [{ profile: { name: 'Fulano' } }],
                                    messages: [
                                        {
                                            id: 'wamid_1',
                                            from: '5511999999999',
                                            type: 'text',
                                            text: { body: 'oi tudo bem?' },
                                        },
                                    ],
                                },
                            },
                        ],
                    },
                ],
            });
            expect(result).toEqual({
                tenantId: 'tenant_1',
                connectionId: 'conn_1',
                clientIdentifier: '+5511999999999',
                contentText: 'oi tudo bem?',
                channel: 'whatsapp',
                metadata: {
                    externalId: 'wamid_1',
                    waId: '5511999999999',
                    messageType: 'text',
                    profileName: 'Fulano',
                    replyToExternalId: undefined,
                    mediaId: undefined,
                    mediaKind: undefined,
                },
            });
        });

        it('usa a caption da imagem como conteúdo e devolve mediaId/mediaKind', async () => {
            connectionRepo.findByPhoneNumberId.mockResolvedValueOnce(buildConnection());
            const result = await transport.parseIncoming({
                entry: [
                    {
                        changes: [
                            {
                                value: {
                                    metadata: { phone_number_id: 'p1' },
                                    messages: [
                                        {
                                            id: 'wamid_2',
                                            from: '5511999999999',
                                            type: 'image',
                                            image: { id: 'media_1', caption: 'olha isso' },
                                        },
                                    ],
                                },
                            },
                        ],
                    },
                ],
            });
            expect(result?.contentText).toBe('olha isso');
            expect(result?.metadata).toMatchObject({ mediaId: 'media_1', mediaKind: 'image' });
        });

        it('usa placeholder [tipo] pra mensagem não-texto sem caption', async () => {
            connectionRepo.findByPhoneNumberId.mockResolvedValueOnce(buildConnection());
            const result = await transport.parseIncoming({
                entry: [
                    {
                        changes: [
                            {
                                value: {
                                    metadata: { phone_number_id: 'p1' },
                                    messages: [
                                        {
                                            from: '5511999999999',
                                            type: 'audio',
                                            audio: { id: 'media_2' },
                                        },
                                    ],
                                },
                            },
                        ],
                    },
                ],
            });
            expect(result?.contentText).toBe('[audio]');
        });

        it('propaga replyToExternalId a partir de context.id', async () => {
            connectionRepo.findByPhoneNumberId.mockResolvedValueOnce(buildConnection());
            const result = await transport.parseIncoming({
                entry: [
                    {
                        changes: [
                            {
                                value: {
                                    metadata: { phone_number_id: 'p1' },
                                    messages: [
                                        {
                                            from: '5511999999999',
                                            type: 'text',
                                            text: { body: 'oi' },
                                            context: { id: 'wamid_prev' },
                                        },
                                    ],
                                },
                            },
                        ],
                    },
                ],
            });
            expect(result?.metadata).toMatchObject({ replyToExternalId: 'wamid_prev' });
        });
    });

    describe('sendMessage', () => {
        it('envia texto simples com sucesso', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(200, { messages: [{ id: 'wamid_out' }] }));
            const result = await transport.sendMessage(buildConnection(), {
                tenantId: 'tenant_1',
                clientIdentifier: '+5511999999999',
                content: 'oi',
            });
            expect(result).toEqual({ messageId: 'wamid_out' });
            const [url, init] = fetchMock.mock.calls[0];
            expect(String(url)).toContain('/phone_1/messages');
            expect(JSON.parse(init.body)).toMatchObject({ type: 'text', text: { body: 'oi' } });
        });

        it('lança se clientIdentifier não tem dígitos', async () => {
            await expect(
                transport.sendMessage(buildConnection(), {
                    tenantId: 'tenant_1',
                    clientIdentifier: 'abc',
                    content: 'oi',
                }),
            ).rejects.toThrow('clientIdentifier inválido');
        });

        it('marca a conexão como error e emite WHATSAPP_TOKEN_EXPIRED em erro 401 code 190', async () => {
            fetchMock.mockResolvedValueOnce(
                new Response(JSON.stringify({ error: { code: 190 } }), { status: 401 }),
            );
            await expect(
                transport.sendMessage(buildConnection(), {
                    tenantId: 'tenant_1',
                    clientIdentifier: '+5511999999999',
                    content: 'oi',
                }),
            ).rejects.toThrow(InternalServerErrorException);
            expect(connectionRepo.updateStatus).toHaveBeenCalledWith('conn_1', { status: 'error' });
            expect(domainEventEmitter.emit).toHaveBeenCalledWith(
                expect.objectContaining({ type: 'WHATSAPP_TOKEN_EXPIRED' }),
            );
        });

        it('reenvia sem context quando a citação causa falha', async () => {
            fetchMock
                .mockResolvedValueOnce(new Response('erro citação', { status: 400 }))
                .mockResolvedValueOnce(jsonResponse(200, { messages: [{ id: 'wamid_retry' }] }));
            const result = await transport.sendMessage(buildConnection(), {
                tenantId: 'tenant_1',
                clientIdentifier: '+5511999999999',
                content: 'oi',
                replyToExternalId: 'wamid_antigo',
            });
            expect(result).toEqual({ messageId: 'wamid_retry' });
            const retryBody = JSON.parse(fetchMock.mock.calls[1][1].body);
            expect(retryBody.context).toBeUndefined();
        });

        it('lança erro genérico quando a Meta rejeita sem ser 401/citação', async () => {
            fetchMock.mockResolvedValueOnce(new Response('erro qualquer', { status: 500 }));
            await expect(
                transport.sendMessage(buildConnection(), {
                    tenantId: 'tenant_1',
                    clientIdentifier: '+5511999999999',
                    content: 'oi',
                }),
            ).rejects.toThrow('Falha ao enviar mensagem WhatsApp');
        });
    });

    describe('sendTypingIndicator', () => {
        it('envia o indicador usando o messageId, incluindo typing_indicator (não lança em sucesso)', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(200, {}));
            await transport.sendTypingIndicator(buildConnection(), {
                clientIdentifier: '+5511999999999',
                messageId: 'wamid_1',
                delayMs: 0,
            });
            const [url, init] = fetchMock.mock.calls[0];
            expect(String(url)).toContain('/phone_1/messages');
            expect(JSON.parse(init.body)).toMatchObject({
                message_id: 'wamid_1',
                status: 'read',
                typing_indicator: { type: 'text' },
            });
        });

        it('não lança quando o fetch falha (best-effort)', async () => {
            fetchMock.mockRejectedValueOnce(new Error('network down'));
            await expect(
                transport.sendTypingIndicator(buildConnection(), {
                    clientIdentifier: '+5511999999999',
                    messageId: 'wamid_1',
                    delayMs: 0,
                }),
            ).resolves.toBeUndefined();
        });

        it('loga a resposta de erro da Meta em vez de descartar silenciosamente', async () => {
            // Regressão: fetch() só rejeita em falha de rede — uma resposta 4xx da
            // Meta resolve normalmente e passava batido sem log nenhum. Investigando
            // por que o "digitando..." só aparece na primeira bolha de uma resposta
            // dividida (todas reusam o messageId da mensagem original do cliente),
            // essa lacuna de observabilidade impedia ver se a Meta estava de fato
            // rejeitando as chamadas repetidas ou apenas ignorando-as em silêncio.
            // O corpo do erro abaixo é ilustrativo (não é uma resposta real
            // confirmada da Meta) — o que este teste garante é que, seja qual for
            // o erro, ele para de ser descartado.
            const warnSpy = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
            fetchMock.mockResolvedValueOnce(
                jsonResponse(400, { error: { message: 'algum erro retornado pela Meta' } }),
            );

            await expect(
                transport.sendTypingIndicator(buildConnection(), {
                    clientIdentifier: '+5511999999999',
                    messageId: 'wamid_1',
                    delayMs: 0,
                }),
            ).resolves.toBeUndefined();

            expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('TYPING_INDICATOR_ERROR'));
            expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('wamid_1'));
            expect(warnSpy).toHaveBeenCalledWith(
                expect.stringContaining('algum erro retornado pela Meta'),
            );
        });
    });

    describe('markAsRead', () => {
        it('marca a mensagem como lida usando o messageId, sem typing_indicator', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(200, {}));
            await transport.markAsRead(buildConnection(), {
                clientIdentifier: '+5511999999999',
                messageId: 'wamid_1',
            });
            const [url, init] = fetchMock.mock.calls[0];
            expect(String(url)).toContain('/phone_1/messages');
            const body = JSON.parse(init.body);
            expect(body).toMatchObject({ message_id: 'wamid_1', status: 'read' });
            expect(body.typing_indicator).toBeUndefined();
        });

        it('não lança quando o fetch falha (best-effort)', async () => {
            fetchMock.mockRejectedValueOnce(new Error('network down'));
            await expect(
                transport.markAsRead(buildConnection(), {
                    clientIdentifier: '+5511999999999',
                    messageId: 'wamid_1',
                }),
            ).resolves.toBeUndefined();
        });
    });

    describe('setOnlinePresence', () => {
        it('é um no-op — Meta Cloud API não tem controle de presença/online', async () => {
            await expect(
                transport.setOnlinePresence(buildConnection(), {
                    clientIdentifier: '+5511999999999',
                    presence: 'available',
                }),
            ).resolves.toBeUndefined();
            expect(fetchMock).not.toHaveBeenCalled();
        });
    });

    describe('resolveIncomingMedia', () => {
        it('baixa a mídia com sucesso', async () => {
            fetchMock
                .mockResolvedValueOnce(
                    jsonResponse(200, {
                        url: 'https://meta.example/file',
                        mime_type: 'image/jpeg',
                    }),
                )
                .mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3])));
            const result = await transport.resolveIncomingMedia(buildConnection(), 'media_1');
            expect(result).toEqual({ buffer: Buffer.from([1, 2, 3]), mimeType: 'image/jpeg' });
        });

        it('devolve null se a Graph API falhar ao resolver o media id', async () => {
            fetchMock.mockResolvedValueOnce(new Response('erro', { status: 404 }));
            const result = await transport.resolveIncomingMedia(buildConnection(), 'media_1');
            expect(result).toBeNull();
        });
    });
});
