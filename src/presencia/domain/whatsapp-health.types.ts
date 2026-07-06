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
