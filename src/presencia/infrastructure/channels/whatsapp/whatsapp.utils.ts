import { createHmac } from 'crypto';

/**
 * Gera o appsecret_proof para autenticação de chamadas à API do Meta/WhatsApp.
 * @see https://developers.facebook.com/docs/graph-api/security/#appsecret_proof
 *
 * @param accessToken - Token de acesso do usuário ou sistema
 * @param appSecret - App Secret da aplicação Meta
 * @returns Hash HMAC-SHA256 em hexadecimal
 */
export function generateAppsecretProof(accessToken: string, appSecret: string): string {
    return createHmac('sha256', appSecret).update(accessToken).digest('hex');
}
