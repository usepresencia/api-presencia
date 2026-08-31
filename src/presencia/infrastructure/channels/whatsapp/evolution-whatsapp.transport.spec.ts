import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EvolutionWhatsAppTransport } from './evolution-whatsapp.transport';
import { EvolutionWhatsAppClient } from './evolution-whatsapp.client';
import type { IWhatsAppConnectionRepository } from '../../../domain/whatsapp-connection.repository.interface';
import type { WhatsAppConnectionEntity } from '../../../domain/whatsapp-connection.types';

function buildConnection(
    overrides: Partial<WhatsAppConnectionEntity> = {},
): WhatsAppConnectionEntity {
    return {
        id: 'conn_1',
        tenantId: 'tenant_1',
        evolutionInstanceName: 'omni-conn_1',
        ...overrides,
    } as WhatsAppConnectionEntity;
}

describe('EvolutionWhatsAppTransport', () => {
    let transport: EvolutionWhatsAppTransport;
    let client: {
        sendText: ReturnType<typeof vi.fn>;
        sendPresence: ReturnType<typeof vi.fn>;
        markAsRead: ReturnType<typeof vi.fn>;
    };
    let connectionRepo: { findByEvolutionInstanceName: ReturnType<typeof vi.fn> };

    beforeEach(() => {
        client = { sendText: vi.fn(), sendPresence: vi.fn(), markAsRead: vi.fn() };
        connectionRepo = { findByEvolutionInstanceName: vi.fn() };
        transport = new EvolutionWhatsAppTransport(
            client as unknown as EvolutionWhatsAppClient,
            connectionRepo as unknown as IWhatsAppConnectionRepository,
        );
    });

    describe('parseIncoming', () => {
        const basePayload = {
            event: 'messages.upsert',
            instance: 'omni-conn_1',
            data: {
                key: { remoteJid: '5511999999999@s.whatsapp.net', fromMe: false, id: 'MSG1' },
                pushName: 'Fulano',
                message: { conversation: 'oi tudo bem?' },
            },
        };

        it('normaliza uma mensagem de texto simples (clientIdentifier em E.164, igual ao MetaWhatsAppTransport)', async () => {
            connectionRepo.findByEvolutionInstanceName.mockResolvedValueOnce(buildConnection());
            const result = await transport.parseIncoming(basePayload);
            expect(result).toEqual({
                tenantId: 'tenant_1',
                connectionId: 'conn_1',
                clientIdentifier: '+5511999999999',
                contentText: 'oi tudo bem?',
                channel: 'whatsapp',
                metadata: {
                    externalId: 'MSG1',
                    profileName: 'Fulano',
                },
            });
        });

        it('normaliza JID com número sem o 9º dígito pro mesmo formato do contato existente', async () => {
            connectionRepo.findByEvolutionInstanceName.mockResolvedValueOnce(buildConnection());
            const payload = {
                ...basePayload,
                data: {
                    ...basePayload.data,
                    key: { ...basePayload.data.key, remoteJid: '551199999999@s.whatsapp.net' },
                },
            };
            const result = await transport.parseIncoming(payload);
            // Mesmo contato normalizado pela Meta como +5511999999999 — sem isso,
            // a mesma pessoa gera duas conversas diferentes conforme o canal usado.
            expect(result?.clientIdentifier).toBe('+5511999999999');
        });

        it('descarta mensagem própria (fromMe=true)', async () => {
            connectionRepo.findByEvolutionInstanceName.mockResolvedValueOnce(buildConnection());
            const payload = {
                ...basePayload,
                data: { ...basePayload.data, key: { ...basePayload.data.key, fromMe: true } },
            };
            expect(await transport.parseIncoming(payload)).toBeNull();
        });

        it('descarta mensagem de grupo', async () => {
            connectionRepo.findByEvolutionInstanceName.mockResolvedValueOnce(buildConnection());
            const payload = {
                ...basePayload,
                data: {
                    ...basePayload.data,
                    key: { ...basePayload.data.key, remoteJid: '123456-group@g.us' },
                },
            };
            expect(await transport.parseIncoming(payload)).toBeNull();
        });

        it('descarta instância desconhecida', async () => {
            connectionRepo.findByEvolutionInstanceName.mockResolvedValueOnce(null);
            expect(await transport.parseIncoming(basePayload)).toBeNull();
        });

        it('usa placeholder pra tipo não-texto (imagem)', async () => {
            connectionRepo.findByEvolutionInstanceName.mockResolvedValueOnce(buildConnection());
            const payload = {
                ...basePayload,
                data: { ...basePayload.data, message: { imageMessage: { caption: '' } } },
            };
            const result = await transport.parseIncoming(payload);
            expect(result?.contentText).toBe('[image]');
        });

        it('usa placeholder pra tipo não-texto (áudio)', async () => {
            connectionRepo.findByEvolutionInstanceName.mockResolvedValueOnce(buildConnection());
            const payload = {
                ...basePayload,
                data: { ...basePayload.data, message: { audioMessage: {} } },
            };
            const result = await transport.parseIncoming(payload);
            expect(result?.contentText).toBe('[audio]');
        });

        it('devolve null quando o payload não tem data.message', async () => {
            expect(await transport.parseIncoming({ event: 'connection.update' })).toBeNull();
        });
    });

    describe('sendMessage', () => {
        it('envia via EvolutionWhatsAppClient.sendText', async () => {
            client.sendText.mockResolvedValueOnce({ messageId: 'MSG2' });
            const connection = buildConnection();
            const result = await transport.sendMessage(connection, {
                tenantId: 'tenant_1',
                clientIdentifier: '5511999999999',
                content: 'oi',
            });
            expect(client.sendText).toHaveBeenCalledWith('omni-conn_1', '5511999999999', 'oi');
            expect(result).toEqual({ messageId: 'MSG2' });
        });

        it('tira o "+" do clientIdentifier em E.164 antes de enviar (Evolution espera só dígitos)', async () => {
            client.sendText.mockResolvedValueOnce({ messageId: 'MSG3' });
            await transport.sendMessage(buildConnection(), {
                tenantId: 'tenant_1',
                clientIdentifier: '+5511999999999',
                content: 'oi',
            });
            expect(client.sendText).toHaveBeenCalledWith('omni-conn_1', '5511999999999', 'oi');
        });

        it('lança InternalServerErrorException se o envio falhar', async () => {
            client.sendText.mockResolvedValueOnce(null);
            await expect(
                transport.sendMessage(buildConnection(), {
                    tenantId: 'tenant_1',
                    clientIdentifier: '5511999999999',
                    content: 'oi',
                }),
            ).rejects.toThrow();
        });

        it('lança InternalServerErrorException se a conexão não tem evolutionInstanceName', async () => {
            await expect(
                transport.sendMessage(buildConnection({ evolutionInstanceName: null }), {
                    tenantId: 'tenant_1',
                    clientIdentifier: '5511999999999',
                    content: 'oi',
                }),
            ).rejects.toThrow();
        });
    });

    describe('sendTypingIndicator', () => {
        it('envia presença composing via EvolutionWhatsAppClient, extraindo dígitos do clientIdentifier em E.164', async () => {
            client.sendPresence.mockResolvedValueOnce(true);
            await transport.sendTypingIndicator(buildConnection(), {
                clientIdentifier: '+5511999999999',
                messageId: 'MSG1',
                delayMs: 3000,
            });
            expect(client.sendPresence).toHaveBeenCalledWith(
                'omni-conn_1',
                '5511999999999',
                'composing',
                3000,
            );
        });

        it('não chama o client se a conexão não tem evolutionInstanceName', async () => {
            await transport.sendTypingIndicator(buildConnection({ evolutionInstanceName: null }), {
                clientIdentifier: '+5511999999999',
                messageId: 'MSG1',
                delayMs: 3000,
            });
            expect(client.sendPresence).not.toHaveBeenCalled();
        });
    });

    describe('markAsRead', () => {
        it('marca como lida via EvolutionWhatsAppClient, montando o remoteJid a partir do clientIdentifier', async () => {
            client.markAsRead.mockResolvedValueOnce(true);
            await transport.markAsRead(buildConnection(), {
                clientIdentifier: '+5511999999999',
                messageId: 'MSG1',
            });
            expect(client.markAsRead).toHaveBeenCalledWith('omni-conn_1', [
                { remoteJid: '5511999999999@s.whatsapp.net', fromMe: false, id: 'MSG1' },
            ]);
        });

        it('não chama o client se a conexão não tem evolutionInstanceName', async () => {
            await transport.markAsRead(buildConnection({ evolutionInstanceName: null }), {
                clientIdentifier: '+5511999999999',
                messageId: 'MSG1',
            });
            expect(client.markAsRead).not.toHaveBeenCalled();
        });
    });

    describe('setOnlinePresence', () => {
        it('envia presence "available" via EvolutionWhatsAppClient, extraindo dígitos do clientIdentifier', async () => {
            client.sendPresence.mockResolvedValueOnce(true);
            await transport.setOnlinePresence(buildConnection(), {
                clientIdentifier: '+5511999999999',
                presence: 'available',
            });
            expect(client.sendPresence).toHaveBeenCalledWith(
                'omni-conn_1',
                '5511999999999',
                'available',
                0,
            );
        });

        it('envia presence "unavailable"', async () => {
            client.sendPresence.mockResolvedValueOnce(true);
            await transport.setOnlinePresence(buildConnection(), {
                clientIdentifier: '+5511999999999',
                presence: 'unavailable',
            });
            expect(client.sendPresence).toHaveBeenCalledWith(
                'omni-conn_1',
                '5511999999999',
                'unavailable',
                0,
            );
        });

        it('não chama o client se a conexão não tem evolutionInstanceName', async () => {
            await transport.setOnlinePresence(buildConnection({ evolutionInstanceName: null }), {
                clientIdentifier: '+5511999999999',
                presence: 'available',
            });
            expect(client.sendPresence).not.toHaveBeenCalled();
        });
    });
});
