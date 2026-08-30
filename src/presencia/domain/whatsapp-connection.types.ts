import type {
    WhatsAppConnectionType,
    WhatsAppConnectionStatus,
    WhatsAppConnectionMode,
    WhatsAppProvider,
} from '@prisma/client';
import type { WhatsAppBlocker } from './whatsapp-health.types';

export interface WhatsAppConnectionEntity {
    id: string;
    tenantId: string;
    phoneNumberId: string;
    whatsAppBusinessAccountId: string;
    accessToken: string | null;
    /** Sprint 2 #2.9 — data de expiração do token BYOA. Nulo = platform_exclusive ou não definido. */
    accessTokenExpiresAt: Date | null;
    facebookUserId: string | null;
    connectionType: WhatsAppConnectionType;
    phoneNumberMasked: string | null;
    displayName: string | null;
    isDefault: boolean;
    status: WhatsAppConnectionStatus;
    provider: WhatsAppProvider;
    /** Nome da instância na Evolution API ("omni-<connectionId>"). Null para conexões meta_cloud. */
    evolutionInstanceName: string | null;
    detectedMode: WhatsAppConnectionMode;
    /** PIN de duas etapas cifrado (AES-256-GCM). Nunca em texto puro. */
    twoStepPin: string | null;
    healthBlockers: WhatsAppBlocker[] | null;
    canReceive: boolean;
    canSendBusinessInitiated: boolean;
    lastHealthCheckAt: Date | null;
    /** Raw da Meta: GREEN/YELLOW/RED/UNKNOWN. Null se nunca consultado. */
    qualityRating: string | null;
    /** Raw da Meta (WABA): "verified", "pending", etc. Null se nunca consultado. */
    businessVerificationStatus: string | null;
    /** Raw da Meta (número): "TIER_1K", "TIER_10K" etc. Null se nunca consultado. */
    messagingLimitTier: string | null;
    /** Soma de conversation_analytics do dia corrente (WABA). Null se nunca consultado. */
    conversationsUsedToday: number | null;
    /** Quando conversationsUsedToday foi calculado — fica velho até o próximo refresh. */
    usageCheckedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
}

export interface CreateWhatsAppConnectionData {
    tenantId: string;
    phoneNumberId: string;
    whatsAppBusinessAccountId: string;
    accessToken: string | null;
    facebookUserId?: string | null;
    connectionType?: WhatsAppConnectionType;
    phoneNumberMasked?: string | null;
    displayName?: string | null;
    isDefault?: boolean;
    status: WhatsAppConnectionStatus;
    provider?: WhatsAppProvider;
}

export interface UpdateWhatsAppConnectionData {
    displayName?: string | null;
    isDefault?: boolean;
}

export interface UpdateWhatsAppConnectionTokenData {
    accessToken: string | null;
    facebookUserId?: string | null;
}

export interface UpdateWhatsAppConnectionStatusData {
    status: WhatsAppConnectionStatus;
}

export interface UpdateWhatsAppConnectionHealthData {
    detectedMode?: WhatsAppConnectionMode;
    twoStepPin?: string | null;
    healthBlockers?: WhatsAppBlocker[] | null;
    canReceive?: boolean;
    canSendBusinessInitiated?: boolean;
    lastHealthCheckAt?: Date | null;
    phoneNumberMasked?: string | null;
    qualityRating?: string | null;
    businessVerificationStatus?: string | null;
    messagingLimitTier?: string | null;
    conversationsUsedToday?: number | null;
    usageCheckedAt?: Date | null;
    evolutionInstanceName?: string;
    phoneNumberId?: string;
    whatsAppBusinessAccountId?: string;
}
