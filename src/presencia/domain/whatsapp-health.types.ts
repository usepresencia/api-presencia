/**
 * Tipos do health_status da Meta e da estrutura consumível derivada dele.
 * @module presencia/domain
 * @author Presencia <@presencia.com.br>
 */

export interface WhatsAppBlocker {
    code: number;
    entity: 'PHONE_NUMBER' | 'WABA' | 'BUSINESS' | 'APP';
    /** Descrição do problema (da Meta ou nossa). */
    message: string;
    /** possible_solution da Meta ou orientação nossa. */
    solution: string;
    /** Link para resolver na Meta, quando aplicável. */
    actionUrl?: string;
}

export interface WhatsAppHealth {
    canReceive: boolean;
    canSendBusinessInitiated: boolean;
    mode: 'coexistence' | 'cloud_api' | 'unknown';
    /** true se blockers contém o code 141000 (número não vinculado à Cloud API). */
    needsRegister: boolean;
    blockers: WhatsAppBlocker[];
}

/** Erro por entidade dentro de health_status.entities[]. */
export interface RawHealthEntityError {
    error_code: number;
    error_description?: string;
    possible_solution?: string;
}

export interface RawHealthEntity {
    entity_type: 'PHONE_NUMBER' | 'WABA' | 'BUSINESS' | 'APP';
    id: string;
    can_send_message: 'AVAILABLE' | 'LIMITED' | 'BLOCKED';
    errors?: RawHealthEntityError[];
    additional_info?: string[];
}

/** Conteúdo de GET /{phone_number_id}?fields=health_status → campo health_status. */
export interface RawHealthStatus {
    can_send_message: 'AVAILABLE' | 'LIMITED' | 'BLOCKED';
    entities?: RawHealthEntity[];
}

/**
 * Metadados de
 * GET /{phone_number_id}?fields=display_phone_number,verified_name,platform_type,status,quality_rating,whatsapp_business_manager_messaging_limit
 * quality_rating: GREEN|YELLOW|RED|UNKNOWN. whatsapp_business_manager_messaging_limit
 * substitui o deprecated messaging_limit_tier (ex.: "TIER_1K", "TIER_10K").
 */
export interface RawPhoneMetadata {
    display_phone_number?: string;
    verified_name?: string;
    platform_type?: string;
    status?: string;
    quality_rating?: string;
    whatsapp_business_manager_messaging_limit?: string;
}

/** GET /{waba_id}?fields=business_verification_status */
export interface RawBusinessVerification {
    business_verification_status?: string;
}

/** Um data_point de GET /{waba_id}?fields=conversation_analytics.start(X).end(Y).granularity(DAILY) */
export interface RawConversationAnalyticsDataPoint {
    start: number;
    end: number;
    conversation: number;
    cost?: number;
}

export interface RawConversationAnalytics {
    conversation_analytics?: {
        data?: [{ data_points?: RawConversationAnalyticsDataPoint[] }];
    };
}

export type WhatsAppQualityRating = 'high' | 'medium' | 'low' | 'unknown';

export type WhatsAppQualityTrend = 'up' | 'down' | 'stable' | null;

export interface WhatsAppMessagingTier {
    /** Limite atual de conversas iniciadas pelo negócio em 24h corridas. Null = TIER_UNLIMITED. */
    current: number | null;
    /** Próximo tier acima do atual. Null se já no topo (TIER_UNLIMITED) ou tier não reconhecido. */
    next: number | null;
    usedToday: number;
}

export type RegisterResult =
    | { ok: true }
    | {
          ok: false;
          errorCode: number | null;
          errorMessage: string;
          /** error_subcode da Meta, quando presente (discrimina falhas dentro do mesmo code). */
          errorSubcode?: number;
          /** error_user_msg da Meta: mensagem já localizada e acionável, quando presente. */
          errorUserMsg?: string;
      };
