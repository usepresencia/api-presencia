import { generateAppsecretProof } from './whatsapp.utils';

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
});
