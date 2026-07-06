import { describe, it, expect } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { EncryptionService } from './encryption.service';

const VALID_KEY = 'a'.repeat(64); // 32 bytes em hex

function makeService(key: string | undefined): EncryptionService {
    const config = { get: () => key } as unknown as ConfigService;
    return new EncryptionService(config);
}

describe('EncryptionService', () => {
    it('decrypt(encrypt(x)) devolve x', () => {
        const service = makeService(VALID_KEY);
        const encrypted = service.encrypt('123456');
        expect(service.decrypt(encrypted)).toBe('123456');
    });

    it('saída tem formato iv:authTag:ciphertext em base64', () => {
        const service = makeService(VALID_KEY);
        const parts = service.encrypt('123456').split(':');
        expect(parts).toHaveLength(3);
        for (const part of parts) {
            expect(Buffer.from(part, 'base64').toString('base64')).toBe(part);
        }
        // IV de 12 bytes e authTag de 16 bytes (GCM)
        expect(Buffer.from(parts[0], 'base64')).toHaveLength(12);
        expect(Buffer.from(parts[1], 'base64')).toHaveLength(16);
    });

    it('ciphertext difere do plaintext e varia entre chamadas (IV aleatório)', () => {
        const service = makeService(VALID_KEY);
        const a = service.encrypt('123456');
        const b = service.encrypt('123456');
        expect(a).not.toContain('123456');
        expect(a).not.toBe(b);
    });

    it('lança erro claro se ENCRYPTION_KEY ausente', () => {
        const service = makeService(undefined);
        expect(() => service.encrypt('x')).toThrow(/ENCRYPTION_KEY/);
    });

    it('lança erro claro se ENCRYPTION_KEY tem tamanho inválido', () => {
        const service = makeService('abc123');
        expect(() => service.encrypt('x')).toThrow(/ENCRYPTION_KEY/);
    });

    it('decrypt falha se o payload foi adulterado', () => {
        const service = makeService(VALID_KEY);
        const [iv, tag, ct] = service.encrypt('123456').split(':');
        const tampered = Buffer.from(ct, 'base64');
        tampered[0] ^= 0xff;
        expect(() => service.decrypt(`${iv}:${tag}:${tampered.toString('base64')}`)).toThrow();
    });
});
