import type { WhatsAppConnectionType, WhatsAppConnectionStatus } from '@prisma/client';

export interface WhatsAppConnectionEntity {
    id: string;
    tenantId: string;
    phoneNumberId: string;
    whatsAppBusinessAccountId: string;
    accessToken: string;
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
    accessToken: string;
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
    accessToken: string;
    facebookUserId?: string | null;
}

export interface UpdateWhatsAppConnectionStatusData {
    status: WhatsAppConnectionStatus;
}
