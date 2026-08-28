/**
 * Tipos do endpoint message_templates da Meta Graph API.
 * @module presencia/domain
 * @author Presencia <@presencia.com.br>
 */

export type MetaTemplateStatus =
    | 'APPROVED'
    | 'PENDING'
    | 'REJECTED'
    | 'PAUSED'
    | 'DISABLED'
    | 'IN_APPEAL'
    | 'PENDING_DELETION';

/** Item de GET /{waba_id}/message_templates?fields=name,status,category,language */
export interface RawMessageTemplate {
    id: string;
    name: string;
    status: MetaTemplateStatus;
    category: string;
    language: string;
}

export interface CreateMessageTemplatePayload {
    name: string;
    language: string;
    category: string;
    bodyText?: string;
}

export type CreateTemplateResult =
    | { ok: true; id: string; status: string; category: string }
    | { ok: false; errorMessage: string; errorUserMsg?: string };
