import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

const KEY_HEX_REGEX = /^[0-9a-fA-F]{64}$/;
const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

/**
 * Cifra e decifra credenciais em repouso com AES-256-GCM.
 * Formato do payload: `iv:authTag:ciphertext`, cada parte em base64.
 * A chave (32 bytes, hex) vem da variável de ambiente ENCRYPTION_KEY.
 * @module shared/infrastructure/crypto
 * @author Presencia <@presencia.com.br>
 */
@Injectable()
export class EncryptionService {
    constructor(private readonly config: ConfigService) {}

    encrypt(plaintext: string): string {
        const iv = randomBytes(IV_LENGTH);
        const cipher = createCipheriv(ALGORITHM, this.getKey(), iv);
        const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
        const authTag = cipher.getAuthTag();
        return `${iv.toString('base64')}:${authTag.toString('base64')}:${ciphertext.toString('base64')}`;
    }

    decrypt(payload: string): string {
        const parts = payload.split(':');
        if (parts.length !== 3) {
            throw new Error('Payload cifrado inválido: esperado formato iv:authTag:ciphertext');
        }
        const [iv, authTag, ciphertext] = parts.map(p => Buffer.from(p, 'base64'));
        if (iv.length !== IV_LENGTH) {
            throw new Error(
                `Payload cifrado inválido: IV com tamanho incorreto (esperado ${IV_LENGTH} bytes)`,
            );
        }
        if (authTag.length !== AUTH_TAG_LENGTH) {
            throw new Error(
                `Payload cifrado inválido: authTag com tamanho incorreto (esperado ${AUTH_TAG_LENGTH} bytes)`,
            );
        }
        const decipher = createDecipheriv(ALGORITHM, this.getKey(), iv);
        decipher.setAuthTag(authTag);
        return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    }

    private getKey(): Buffer {
        const hex = this.config.get<string>('ENCRYPTION_KEY');
        if (!hex || !KEY_HEX_REGEX.test(hex)) {
            throw new Error(
                'ENCRYPTION_KEY ausente ou inválida: esperado 64 caracteres hexadecimais (32 bytes). Gere com: openssl rand -hex 32',
            );
        }
        return Buffer.from(hex, 'hex');
    }
}
