import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { initializeFirebase } from './firebase.config';

const PEM_BEGIN = '-----BEGIN PRIVATE KEY-----';
const PEM_END = '-----END PRIVATE KEY-----';

/**
 * Normaliza a chave privada PEM para o formato esperado pelo Firebase:
 * - Converte \\n literais (de env vars) em newlines reais.
 * - Se a chave estiver em linha única, quebra o corpo base64 em linhas de 64 caracteres.
 */
export function normalizePrivateKeyPem(raw: string): string {
    const key = raw.replace(/\\n/g, '\n').trim();
    if (key.includes('\n')) return key;

    const beginIdx = key.indexOf(PEM_BEGIN);
    const endIdx = key.indexOf(PEM_END);
    if (beginIdx === -1 || endIdx === -1) return key;

    const body = key.slice(beginIdx + PEM_BEGIN.length, endIdx).replace(/\s/g, '');
    const lines = body.match(/.{1,64}/g) ?? [];
    return `${PEM_BEGIN}\n${lines.join('\n')}\n${PEM_END}\n`;
}

/**
 * Inicializa o Firebase Admin ao subir o AuthModule usando config validado (Zod).
 * @module shared/infrastructure/auth
 * @author Presencia <@presencia.com.br>
 */
@Injectable()
export class FirebaseInitService implements OnModuleInit {
    private readonly logger = new Logger(FirebaseInitService.name);

    constructor(private readonly config: ConfigService) {}

    onModuleInit(): void {
        const projectId = this.config.get<string>('FIREBASE_PROJECT_ID');
        const clientEmail = this.config.get<string>('FIREBASE_CLIENT_EMAIL');
        const rawPrivateKey = this.config.get<string>('FIREBASE_PRIVATE_KEY');
        if (!projectId || !clientEmail || !rawPrivateKey) {
            this.logger.warn('Firebase credentials not set; auth will fail.');
            return;
        }
        const privateKey = normalizePrivateKeyPem(rawPrivateKey);
        initializeFirebase({ projectId, clientEmail, privateKey }, this.logger);
    }
}
