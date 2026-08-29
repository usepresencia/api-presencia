import { calcPercentDelta } from './percent-delta.util';
import type {
    RawConversationAnalytics,
    RawHealthStatus,
    WhatsAppBlocker,
    WhatsAppHealth,
    WhatsAppMessagingTier,
    WhatsAppQualityRating,
    WhatsAppQualityTrend,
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
 * Copy pt-BR acionável para o blocker 141000: o texto da Meta é técnico e em
 * inglês, mas este código tem resolução automática dentro do Presencia
 * (o próprio activate/register), então vale a pena orientar o passo certo.
 */
const NOT_REGISTERED_MESSAGE_PT_BR = 'O número ainda não está registrado na Cloud API do WhatsApp.';
const NOT_REGISTERED_SOLUTION_PT_BR =
    'Reconecte o número no Presencia para concluir o registro automaticamente.';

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
            const isNotRegistered = err.error_code === ERROR_CODE_NOT_REGISTERED;
            blockers.push({
                code: err.error_code,
                entity: entity.entity_type,
                message: isNotRegistered
                    ? NOT_REGISTERED_MESSAGE_PT_BR
                    : (err.error_description ?? ''),
                solution: isNotRegistered
                    ? NOT_REGISTERED_SOLUTION_PT_BR
                    : (err.possible_solution ?? ''),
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

/** GREEN/YELLOW/RED da Meta → nossa escala. Qualquer outra coisa (ou ausente) = 'unknown'. */
export function mapQualityRating(raw: string | null | undefined): WhatsAppQualityRating {
    switch (raw?.toUpperCase()) {
        case 'GREEN':
            return 'high';
        case 'YELLOW':
            return 'medium';
        case 'RED':
            return 'low';
        default:
            return 'unknown';
    }
}

/**
 * Tiers documentados da Meta (whatsapp_business_manager_messaging_limit), em
 * ordem crescente. TIER_UNLIMITED não tem "próximo" nem limite numérico —
 * current fica null nesse caso (ver mapMessagingTier).
 */
const TIER_LIMITS: { key: string; limit: number }[] = [
    { key: 'TIER_50', limit: 50 },
    { key: 'TIER_250', limit: 250 },
    { key: 'TIER_1K', limit: 1_000 },
    { key: 'TIER_10K', limit: 10_000 },
    { key: 'TIER_100K', limit: 100_000 },
];

/** Traduz o tier raw da Meta + contagem do dia em algo consumível pela UI. */
export function mapMessagingTier(
    tierRaw: string | null | undefined,
    usedToday: number,
): WhatsAppMessagingTier | null {
    if (!tierRaw) return null;
    if (tierRaw === 'TIER_UNLIMITED') return { current: null, next: null, usedToday };

    const index = TIER_LIMITS.findIndex(t => t.key === tierRaw);
    if (index === -1) return { current: null, next: null, usedToday };

    const current = TIER_LIMITS[index].limit;
    const next = TIER_LIMITS[index + 1]?.limit ?? null;
    return { current, next, usedToday };
}

/** Soma conversation_analytics.data_points[].conversation do dia (0 se ausente/falha). */
export function sumConversationsToday(raw: RawConversationAnalytics | null): number {
    const points = raw?.conversation_analytics?.data?.[0]?.data_points ?? [];
    return points.reduce((total, point) => total + (point.conversation ?? 0), 0);
}

/** Ranking de severidade pra comparar duas leituras de quality_rating. Maior é melhor. */
const QUALITY_RANK: Record<string, number> = { GREEN: 3, YELLOW: 2, RED: 1 };

/**
 * Compara o quality_rating atual com o de um snapshot anterior.
 * Null quando não há baseline ou quando algum dos dois não é um rating reconhecido
 * (não dá pra comparar direção sem saber os dois pontos).
 */
export function mapQualityRatingTrend(
    current: string | null,
    previous: string | null,
): WhatsAppQualityTrend {
    if (!previous) return null;
    const currentRank = QUALITY_RANK[current?.toUpperCase() ?? ''];
    const previousRank = QUALITY_RANK[previous.toUpperCase()];
    if (currentRank === undefined || previousRank === undefined) return null;
    if (currentRank > previousRank) return 'up';
    if (currentRank < previousRank) return 'down';
    return 'stable';
}

/**
 * Variação percentual do uso de mensagens do dia vs. o snapshot anterior.
 * Null sem baseline ou quando o uso anterior era zero (divisão por zero).
 */
export function mapMessagingUsageTrend(current: number, previous: number | null): number | null {
    return calcPercentDelta(current, previous);
}
