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
    /** TODO(evolution): rotear envio/ativação por este campo quando houver segundo provedor. */
    provider: WhatsAppProvider;
    detectedMode: WhatsAppConnectionMode;
    /** PIN de duas etapas cifrado (AES-256-GCM). Nunca em texto puro. */
    twoStepPin: string | null;
    healthBlockers: WhatsAppBlocker[] | null;
    canReceive: boolean;
    canSendBusinessInitiated: boolean;
    lastHealthCheckAt: Date | null;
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
}
