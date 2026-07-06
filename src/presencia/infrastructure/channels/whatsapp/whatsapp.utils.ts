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

/** Campos de webhook que sinalizam mudança de estado da conta/número na Meta. */
const STATE_EVENT_FIELDS = new Set([
    'account_update',
    'phone_number_quality_update',
    'account_review_update',
    'phone_number_name_update',
]);

/**
 * Extrai os WABA ids de eventos de mudança de estado (não mensagens).
 * Usado para re-rodar o health check em background quando a Meta avisa
 * que algo mudou (pagamento, verificação, display name, qualidade).
 */
export function extractStateEventWabaIds(payload: unknown): string[] {
    const body = payload as {
        entry?: Array<{ id?: string; changes?: Array<{ field?: string }> }>;
    } | null;
    const ids = new Set<string>();
    for (const entry of body?.entry ?? []) {
        if (!entry?.id) continue;
        const hasStateEvent = (entry.changes ?? []).some(
            c => c?.field && STATE_EVENT_FIELDS.has(c.field),
        );
        if (hasStateEvent) ids.add(entry.id);
    }
    return [...ids];
}
