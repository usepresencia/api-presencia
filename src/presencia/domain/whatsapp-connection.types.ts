import type { WhatsAppConnectionType, WhatsAppConnectionStatus } from '@prisma/client';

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
