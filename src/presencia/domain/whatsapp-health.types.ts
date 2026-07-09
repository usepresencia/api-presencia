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

/** Metadados de GET /{phone_number_id}?fields=display_phone_number,verified_name,platform_type,status */
export interface RawPhoneMetadata {
    display_phone_number?: string;
    verified_name?: string;
    platform_type?: string;
    status?: string;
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
