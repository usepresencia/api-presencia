import type {
    RawHealthStatus,
    WhatsAppBlocker,
    WhatsAppHealth,
} from '../domain/whatsapp-health.types';

/** Número não vinculado à Cloud API: precisa de POST /{phone_number_id}/register. */
export const ERROR_CODE_NOT_REGISTERED = 141000;

/** Links de resolução na Meta por error_code conhecido. */
const ACTION_URLS: Record<number, string> = {
    141000: 'https://business.facebook.com/wa/manage/phone-numbers/',
    141006: 'https://business.facebook.com/billing_hub/accounts',
    141010: 'https://business.facebook.com/settings/security-center',
};

/**
 * Traduz o health_status da Meta na estrutura que dirige a ativação.
 * Função pura: sem I/O, testável com fixtures.
 *
 * Autoridade das decisões (spec, "Regra de detecção"):
 * - needsRegister: presença do code 141000.
 * - canReceive: número vinculado à Cloud API (sem 141000).
 * - canSendBusinessInitiated: can_send_message global AVAILABLE ou LIMITED.
 * - mode: 141000 ⇒ cloud_api pendente; vinculado e funcional ⇒ coexistence
 *   (conservador até validarmos payload real de coexistência); senão unknown.
 */
export function mapWhatsAppHealth(raw: RawHealthStatus | null): WhatsAppHealth {
    if (!raw) {
        return {
            canReceive: false,
            canSendBusinessInitiated: false,
            mode: 'unknown',
            needsRegister: false,
            blockers: [],
        };
    }

    const blockers: WhatsAppBlocker[] = [];
    for (const entity of raw.entities ?? []) {
        for (const err of entity.errors ?? []) {
            blockers.push({
                code: err.error_code,
                entity: entity.entity_type,
                message: err.error_description ?? '',
                solution: err.possible_solution ?? '',
                ...(ACTION_URLS[err.error_code] && { actionUrl: ACTION_URLS[err.error_code] }),
            });
        }
        for (const info of entity.additional_info ?? []) {
            blockers.push({ code: 0, entity: entity.entity_type, message: info, solution: '' });
        }
    }

    const needsRegister = blockers.some(b => b.code === ERROR_CODE_NOT_REGISTERED);
    const canReceive = !needsRegister;
    const canSendBusinessInitiated =
        raw.can_send_message === 'AVAILABLE' || raw.can_send_message === 'LIMITED';

    let mode: WhatsAppHealth['mode'] = 'unknown';
    if (needsRegister) {
        mode = 'cloud_api';
    } else if (canReceive && canSendBusinessInitiated) {
        mode = 'coexistence';
    }

    return { canReceive, canSendBusinessInitiated, mode, needsRegister, blockers };
}
