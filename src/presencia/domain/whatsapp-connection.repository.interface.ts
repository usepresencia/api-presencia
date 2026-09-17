import type {
    WhatsAppConnectionEntity,
    CreateWhatsAppConnectionData,
    UpdateWhatsAppConnectionData,
    UpdateWhatsAppConnectionTokenData,
    UpdateWhatsAppConnectionStatusData,
    UpdateWhatsAppConnectionHealthData,
} from './whatsapp-connection.types';

export interface IWhatsAppConnectionRepository {
    create(data: CreateWhatsAppConnectionData): Promise<WhatsAppConnectionEntity>;

    findById(id: string): Promise<WhatsAppConnectionEntity | null>;

    findByTenantAndId(tenantId: string, id: string): Promise<WhatsAppConnectionEntity | null>;

    findManyByTenantId(tenantId: string): Promise<WhatsAppConnectionEntity[]>;

    findDefaultByTenantId(tenantId: string): Promise<WhatsAppConnectionEntity | null>;

    findByPhoneNumberId(phoneNumberId: string): Promise<WhatsAppConnectionEntity | null>;

    /** Busca uma conexão Evolution pelo nome da instância (usado pelo webhook de estado). */
    findByEvolutionInstanceName(instanceName: string): Promise<WhatsAppConnectionEntity | null>;

    update(id: string, data: UpdateWhatsAppConnectionData): Promise<WhatsAppConnectionEntity>;

    updateToken(id: string, data: UpdateWhatsAppConnectionTokenData): Promise<void>;

    findByFacebookUserId(facebookUserId: string): Promise<WhatsAppConnectionEntity[]>;

    updateStatus(id: string, data: UpdateWhatsAppConnectionStatusData): Promise<void>;

    setDefault(tenantId: string, connectionId: string): Promise<void>;

    delete(id: string): Promise<void>;

    /** Cria ou atualiza pela unique (tenantId, phoneNumberId). Reconexão do mesmo número não duplica. */
    upsertByTenantAndPhone(data: CreateWhatsAppConnectionData): Promise<WhatsAppConnectionEntity>;

    /**
     * Marca como `disconnected` qualquer conexão `connected` de OUTROS tenants
     * com o mesmo phoneNumberId. Um número real da Meta só pode estar ativo
     * em um tenant por vez — sem isso, reconectar um número reciclado (ex.:
     * reaproveitado de um tenant antigo) deixa duas linhas `connected`
     * simultâneas, e o webhook (que resolve o tenant só pelo phoneNumberId)
     * pode entregar mensagens novas pro tenant antigo errado.
     */
    disconnectOthersByPhoneNumberId(phoneNumberId: string, exceptTenantId: string): Promise<void>;

    /** Persiste o resultado de um health check / ativação. */
    updateHealth(id: string, data: UpdateWhatsAppConnectionHealthData): Promise<void>;

    /** Todas as conexões de um WABA (para webhooks de estado da Meta). */
    findManyByWabaId(wabaId: string): Promise<WhatsAppConnectionEntity[]>;

    /** Todas as conexões `connected` de todos os tenants (cron de snapshot diário). */
    findAllConnected(): Promise<WhatsAppConnectionEntity[]>;
}
