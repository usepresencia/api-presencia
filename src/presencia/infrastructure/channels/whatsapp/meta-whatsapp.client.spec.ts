import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { MetaWhatsAppClient } from './meta-whatsapp.client';

function jsonResponse(status: number, body: unknown): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
    });
}

describe('MetaWhatsAppClient', () => {
    let client: MetaWhatsAppClient;
    const fetchMock = vi.fn();

    beforeEach(() => {
        vi.stubGlobal('fetch', fetchMock);
        fetchMock.mockReset();
        const config = {
            get: (key: string) =>
                key === 'META_REDIRECT_URI' ? 'https://app.example/redirect' : undefined,
        } as unknown as ConfigService;
        client = new MetaWhatsAppClient(config);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe('exchangeCodeForToken', () => {
        it('devolve o access_token em caso de sucesso', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(200, { access_token: 'tok_123' }));
            const token = await client.exchangeCodeForToken('code_x', 'app_id', 'app_secret');
            expect(token).toBe('tok_123');
            const url = String(fetchMock.mock.calls[0][0]);
            expect(url).toContain('/oauth/access_token');
            expect(url).toContain('code=code_x');
        });

        it('devolve null em erro HTTP', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(400, { error: { message: 'bad code' } }));
            const token = await client.exchangeCodeForToken('code_x', 'app_id', 'app_secret');
            expect(token).toBeNull();
        });
    });

    describe('subscribeAppToWaba', () => {
        it('POST em /{wabaId}/subscribed_apps com appsecret_proof', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true }));
            const ok = await client.subscribeAppToWaba('waba_1', 'tok', 'secret');
            expect(ok).toBe(true);
            const [url, init] = fetchMock.mock.calls[0];
            expect(String(url)).toContain('/waba_1/subscribed_apps');
            expect(String((init as RequestInit).body)).toContain('appsecret_proof=');
        });

        it('devolve false em erro HTTP', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(403, {}));
            expect(await client.subscribeAppToWaba('waba_1', 'tok', 'secret')).toBe(false);
        });
    });

    describe('getPhoneHealth', () => {
        it('devolve o campo health_status do payload', async () => {
            fetchMock.mockResolvedValueOnce(
                jsonResponse(200, {
                    health_status: { can_send_message: 'BLOCKED', entities: [] },
                    id: 'phone_1',
                }),
            );
            const health = await client.getPhoneHealth('phone_1', 'tok');
            expect(health).toEqual({ can_send_message: 'BLOCKED', entities: [] });
            expect(String(fetchMock.mock.calls[0][0])).toContain('fields=health_status');
        });

        it('devolve null em erro HTTP ou de rede', async () => {
            fetchMock.mockRejectedValueOnce(new Error('network down'));
            expect(await client.getPhoneHealth('phone_1', 'tok')).toBeNull();
        });
    });

    describe('getPhoneMetadata', () => {
        it('devolve display_phone_number e platform_type', async () => {
            fetchMock.mockResolvedValueOnce(
                jsonResponse(200, {
                    display_phone_number: '+55 45 9153-2894',
                    platform_type: 'NOT_APPLICABLE',
                    status: 'PENDING',
                }),
            );
            const meta = await client.getPhoneMetadata('phone_1', 'tok');
            expect(meta?.display_phone_number).toBe('+55 45 9153-2894');
        });
    });

    describe('registerPhone', () => {
        it('POST /{phoneId}/register com messaging_product e pin', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true }));
            const result = await client.registerPhone('phone_1', '123456', 'tok');
            expect(result).toEqual({ ok: true });
            const [url, init] = fetchMock.mock.calls[0];
            expect(String(url)).toContain('/phone_1/register');
            const body = JSON.parse(String((init as RequestInit).body));
            expect(body).toMatchObject({ messaging_product: 'whatsapp', pin: '123456' });
        });

        it('devolve errorCode e errorMessage da Meta em falha', async () => {
            fetchMock.mockResolvedValueOnce(
                jsonResponse(400, {
                    error: { code: 133005, message: 'Two step verification PIN mismatch' },
                }),
            );
            const result = await client.registerPhone('phone_1', '123456', 'tok');
            expect(result).toEqual({
                ok: false,
                errorCode: 133005,
                errorMessage: 'Two step verification PIN mismatch',
            });
        });

        it('devolve errorSubcode e errorUserMsg quando a Meta os inclui na resposta', async () => {
            fetchMock.mockResolvedValueOnce(
                jsonResponse(400, {
                    error: {
                        code: 100,
                        message: 'Invalid parameter',
                        error_subcode: 2388001,
                        error_user_msg: 'Esse número já está registrado em uma conta do WhatsApp.',
                    },
                }),
            );
            const result = await client.registerPhone('phone_1', '123456', 'tok');
            expect(result).toEqual({
                ok: false,
                errorCode: 100,
                errorMessage: 'Invalid parameter',
                errorSubcode: 2388001,
                errorUserMsg: 'Esse número já está registrado em uma conta do WhatsApp.',
            });
        });
    });

    describe('getMessageTemplates', () => {
        it('devolve a lista de templates em caso de sucesso', async () => {
            fetchMock.mockResolvedValueOnce(
                jsonResponse(200, {
                    data: [
                        {
                            id: '1',
                            name: 'hello_world',
                            status: 'APPROVED',
                            category: 'UTILITY',
                            language: 'pt_BR',
                        },
                    ],
                }),
            );
            const templates = await client.getMessageTemplates('waba_1', 'tok');
            expect(templates).toEqual([
                {
                    id: '1',
                    name: 'hello_world',
                    status: 'APPROVED',
                    category: 'UTILITY',
                    language: 'pt_BR',
                },
            ]);
            const url = String(fetchMock.mock.calls[0][0]);
            expect(url).toContain('/waba_1/message_templates');
            expect(url).toContain('fields=name%2Cstatus%2Ccategory%2Clanguage%2Ccomponents');
        });

        it('devolve null em erro HTTP', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(403, {}));
            expect(await client.getMessageTemplates('waba_1', 'tok')).toBeNull();
        });

        it('devolve null em erro de rede', async () => {
            fetchMock.mockRejectedValueOnce(new Error('network down'));
            expect(await client.getMessageTemplates('waba_1', 'tok')).toBeNull();
        });
    });

    describe('createMessageTemplate', () => {
        it('devolve ok com id/status/category em caso de sucesso', async () => {
            fetchMock.mockResolvedValueOnce(
                jsonResponse(200, { id: 'tpl_1', status: 'PENDING', category: 'UTILITY' }),
            );
            const result = await client.createMessageTemplate('waba_1', 'tok', {
                name: 'hello_world',
                language: 'pt_BR',
                category: 'UTILITY',
                bodyText: 'Olá!',
            });
            expect(result).toEqual({
                ok: true,
                id: 'tpl_1',
                status: 'PENDING',
                category: 'UTILITY',
            });
            const [, init] = fetchMock.mock.calls[0];
            const body = JSON.parse(String((init as RequestInit).body));
            expect(body.components).toEqual([{ type: 'BODY', text: 'Olá!' }]);
        });

        it('devolve ok:false com errorUserMsg quando a Meta rejeita por política', async () => {
            fetchMock.mockResolvedValueOnce(
                jsonResponse(400, {
                    error: {
                        message: 'Invalid parameter',
                        error_user_msg:
                            'O texto do template contém linguagem promocional não permitida.',
                    },
                }),
            );
            const result = await client.createMessageTemplate('waba_1', 'tok', {
                name: 'promo',
                language: 'pt_BR',
                category: 'MARKETING',
            });
            expect(result).toEqual({
                ok: false,
                errorMessage: 'Invalid parameter',
                errorUserMsg: 'O texto do template contém linguagem promocional não permitida.',
            });
        });

        it('devolve ok:false em erro de rede', async () => {
            fetchMock.mockRejectedValueOnce(new Error('network down'));
            const result = await client.createMessageTemplate('waba_1', 'tok', {
                name: 'x',
                language: 'pt_BR',
                category: 'UTILITY',
            });
            expect(result.ok).toBe(false);
        });

        it('monta HEADER, FOOTER e BUTTONS quando presentes no payload', async () => {
            fetchMock.mockResolvedValueOnce(
                jsonResponse(200, { id: 'tpl_2', status: 'PENDING', category: 'MARKETING' }),
            );
            await client.createMessageTemplate('waba_1', 'tok', {
                name: 'promo_completo',
                language: 'pt_BR',
                category: 'MARKETING',
                bodyText: 'Olá {{1}}, aproveite {{2}}!',
                bodyExamples: ['Ana', '20% de desconto'],
                header: { format: 'TEXT', text: 'Oferta especial' },
                footerText: 'Responda SAIR para descadastrar',
                buttons: [
                    { type: 'QUICK_REPLY', text: 'Quero' },
                    { type: 'URL', text: 'Ver oferta', url: 'https://presencia.com.br/promo' },
                    { type: 'PHONE_NUMBER', text: 'Ligar', phoneNumber: '+5511999999999' },
                ],
            });
            const [, init] = fetchMock.mock.calls[0];
            const body = JSON.parse(String((init as RequestInit).body));
            expect(body.components).toEqual([
                { type: 'HEADER', format: 'TEXT', text: 'Oferta especial' },
                {
                    type: 'BODY',
                    text: 'Olá {{1}}, aproveite {{2}}!',
                    example: { body_text: [['Ana', '20% de desconto']] },
                },
                { type: 'FOOTER', text: 'Responda SAIR para descadastrar' },
                {
                    type: 'BUTTONS',
                    buttons: [
                        { type: 'QUICK_REPLY', text: 'Quero' },
                        { type: 'URL', text: 'Ver oferta', url: 'https://presencia.com.br/promo' },
                        { type: 'PHONE_NUMBER', text: 'Ligar', phone_number: '+5511999999999' },
                    ],
                },
            ]);
        });

        it('monta HEADER de mídia com example.header_handle', async () => {
            fetchMock.mockResolvedValueOnce(
                jsonResponse(200, { id: 'tpl_3', status: 'PENDING', category: 'MARKETING' }),
            );
            await client.createMessageTemplate('waba_1', 'tok', {
                name: 'promo_imagem',
                language: 'pt_BR',
                category: 'MARKETING',
                header: { format: 'IMAGE', mediaHandle: '4::handle123' },
            });
            const [, init] = fetchMock.mock.calls[0];
            const body = JSON.parse(String((init as RequestInit).body));
            expect(body.components[0]).toEqual({
                type: 'HEADER',
                format: 'IMAGE',
                example: { header_handle: ['4::handle123'] },
            });
        });
    });

    describe('createUploadSession', () => {
        it('devolve o id da sessão em caso de sucesso', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(200, { id: 'upload:abc123' }));
            const id = await client.createUploadSession(
                'app_1',
                'tok',
                'foto.jpg',
                12345,
                'image/jpeg',
            );
            expect(id).toBe('upload:abc123');
            const url = String(fetchMock.mock.calls[0][0]);
            expect(url).toContain('/app_1/uploads');
            expect(url).toContain('file_name=foto.jpg');
            expect(url).toContain('file_length=12345');
            expect(url).toContain('file_type=image%2Fjpeg');
        });

        it('devolve null em erro HTTP', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(400, {}));
            expect(
                await client.createUploadSession('app_1', 'tok', 'foto.jpg', 12345, 'image/jpeg'),
            ).toBeNull();
        });
    });

    describe('uploadTemplateMedia', () => {
        it('devolve o handle (h) em caso de sucesso', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(200, { h: '4::abc123handle' }));
            const bytes = Buffer.from('conteudo-fake');
            const handle = await client.uploadTemplateMedia(
                'upload:abc123',
                'tok',
                bytes,
                'image/jpeg',
            );
            expect(handle).toBe('4::abc123handle');
            const [url, init] = fetchMock.mock.calls[0];
            expect(String(url)).toContain('/upload:abc123');
            const headers = (init as RequestInit).headers as Record<string, string>;
            expect(headers.Authorization).toBe('OAuth tok');
            expect(headers.file_offset).toBe('0');
        });

        it('devolve null em erro HTTP', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(400, {}));
            const bytes = Buffer.from('x');
            expect(
                await client.uploadTemplateMedia('upload:abc123', 'tok', bytes, 'image/jpeg'),
            ).toBeNull();
        });
    });

    describe('deleteMessageTemplate', () => {
        it('devolve true em caso de sucesso, usando name na query', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(200, { success: true }));
            const ok = await client.deleteMessageTemplate('waba_1', 'tok', 'hello_world');
            expect(ok).toBe(true);
            const url = String(fetchMock.mock.calls[0][0]);
            expect(url).toContain('name=hello_world');
            const [, init] = fetchMock.mock.calls[0];
            expect((init as RequestInit).method).toBe('DELETE');
        });

        it('devolve false em erro HTTP', async () => {
            fetchMock.mockResolvedValueOnce(jsonResponse(404, {}));
            expect(await client.deleteMessageTemplate('waba_1', 'tok', 'x')).toBe(false);
        });
    });
});
