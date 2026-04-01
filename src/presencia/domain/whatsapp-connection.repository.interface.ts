import type {
    WhatsAppConnectionEntity,
    CreateWhatsAppConnectionData,
    UpdateWhatsAppConnectionData,
    UpdateWhatsAppConnectionTokenData,
    UpdateWhatsAppConnectionStatusData,
} from './whatsapp-connection.types';

export interface IWhatsAppConnectionRepository {
    create(data: CreateWhatsAppConnectionData): Promise<WhatsAppConnectionEntity>;

    findById(id: string): Promise<WhatsAppConnectionEntity | null>;

    findByTenantAndId(tenantId: string, id: string): Promise<WhatsAppConnectionEntity | null>;

    findManyByTenantId(tenantId: string): Promise<WhatsAppConnectionEntity[]>;

    findDefaultByTenantId(tenantId: string): Promise<WhatsAppConnectionEntity | null>;

    findByPhoneNumberId(phoneNumberId: string): Promise<WhatsAppConnectionEntity | null>;

    update(id: string, data: UpdateWhatsAppConnectionData): Promise<WhatsAppConnectionEntity>;

    updateToken(id: string, data: UpdateWhatsAppConnectionTokenData): Promise<void>;

    findByFacebookUserId(facebookUserId: string): Promise<WhatsAppConnectionEntity[]>;

    updateStatus(id: string, data: UpdateWhatsAppConnectionStatusData): Promise<void>;

    setDefault(tenantId: string, connectionId: string): Promise<void>;

    delete(id: string): Promise<void>;
}
