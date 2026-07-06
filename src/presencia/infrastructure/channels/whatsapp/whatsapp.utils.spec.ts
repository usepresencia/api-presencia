import { generateAppsecretProof, extractStateEventWabaIds } from './whatsapp.utils';

describe('whatsapp.utils', () => {
    describe('generateAppsecretProof', () => {
        it('gera hash HMAC-SHA256 determinístico', () => {
            const token = 'test-token-123';
            const secret = 'test-secret';
            const hash1 = generateAppsecretProof(token, secret);
            const hash2 = generateAppsecretProof(token, secret);
            expect(hash1).toBe(hash2);
        });

        it('segredos diferentes produzem hashes diferentes', () => {
            const token = 'same-token';
            const hash1 = generateAppsecretProof(token, 'secret-1');
            const hash2 = generateAppsecretProof(token, 'secret-2');
            expect(hash1).not.toBe(hash2);
        });

        it('tokens diferentes produzem hashes diferentes', () => {
            const secret = 'same-secret';
            const hash1 = generateAppsecretProof('token-1', secret);
            const hash2 = generateAppsecretProof('token-2', secret);
            expect(hash1).not.toBe(hash2);
        });

        it('retorna string hexadecimal (64 caracteres para SHA256)', () => {
            const result = generateAppsecretProof('token', 'secret');
            expect(typeof result).toBe('string');
            expect(/^[0-9a-f]{64}$/.test(result)).toBe(true);
        });

        it('funciona com strings vazias (válidas para HMAC)', () => {
            const hash = generateAppsecretProof('', '');
            expect(typeof hash).toBe('string');
            expect(hash.length).toBe(64);
        });
    });

    describe('extractStateEventWabaIds', () => {
        it('extrai o WABA id de eventos account_update', () => {
            const body = {
                object: 'whatsapp_business_account',
                entry: [
                    {
                        id: 'waba_1',
                        changes: [{ field: 'account_update', value: { event: 'DISABLED_UPDATE' } }],
                    },
                ],
            };
            expect(extractStateEventWabaIds(body)).toEqual(['waba_1']);
        });

        it('reconhece os quatro campos de estado', () => {
            for (const field of [
                'account_update',
                'phone_number_quality_update',
                'account_review_update',
                'phone_number_name_update',
            ]) {
                const body = { entry: [{ id: 'waba_x', changes: [{ field }] }] };
                expect(extractStateEventWabaIds(body)).toEqual(['waba_x']);
            }
        });

        it('ignora webhooks de mensagens e payloads malformados', () => {
            expect(
                extractStateEventWabaIds({
                    entry: [{ id: 'waba_1', changes: [{ field: 'messages' }] }],
                }),
            ).toEqual([]);
            expect(extractStateEventWabaIds(null)).toEqual([]);
            expect(extractStateEventWabaIds({})).toEqual([]);
            expect(extractStateEventWabaIds({ entry: [{}] })).toEqual([]);
        });

        it('deduplica WABA ids repetidos', () => {
            const body = {
                entry: [
                    { id: 'waba_1', changes: [{ field: 'account_update' }] },
                    { id: 'waba_1', changes: [{ field: 'phone_number_name_update' }] },
                ],
            };
            expect(extractStateEventWabaIds(body)).toEqual(['waba_1']);
        });
    });
});
