/**
 * Port for listing appointments (for Presencia tools) by tenant and optional client.
 */
export interface ListAppointmentsItem {
    id: string;
    dateTime: Date;
    status: string;
    serviceName?: string;
    professionalName?: string;
    /**
     * Snapshot do endereço do atendimento no momento do agendamento.
     * Usado pelo Presencia para descrever o local sem consultar outras tabelas.
     */
    addressSnapshot?: string | null;
}

export interface IListAppointmentsForTenantPort {
    list(tenantId: string, contactId?: string): Promise<ListAppointmentsItem[]>;
}
