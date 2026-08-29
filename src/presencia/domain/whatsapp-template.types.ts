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

export type TemplateHeaderFormat = 'TEXT' | 'IMAGE' | 'VIDEO' | 'DOCUMENT';
export type TemplateButtonType = 'QUICK_REPLY' | 'URL' | 'PHONE_NUMBER' | 'COPY_CODE';

export interface RawTemplateButton {
    type: TemplateButtonType;
    text: string;
    url?: string;
    phone_number?: string;
}

export interface RawTemplateComponent {
    type: 'HEADER' | 'BODY' | 'FOOTER' | 'BUTTONS';
    format?: TemplateHeaderFormat;
    text?: string;
    buttons?: RawTemplateButton[];
}

/** Item de GET /{waba_id}/message_templates?fields=name,status,category,language,components */
export interface RawMessageTemplate {
    id: string;
    name: string;
    status: MetaTemplateStatus;
    category: string;
    language: string;
    components?: RawTemplateComponent[];
}

export interface TemplateHeaderInput {
    format: TemplateHeaderFormat;
    /** Obrigatório quando format === 'TEXT'. */
    text?: string;
    /** Obrigatório quando format !== 'TEXT', vem do endpoint de upload. */
    mediaHandle?: string;
}

export interface TemplateButtonInput {
    type: TemplateButtonType;
    text: string;
    url?: string;
    phoneNumber?: string;
}

export interface CreateMessageTemplatePayload {
    name: string;
    language: string;
    category: string;
    bodyText?: string;
    /** Um valor de exemplo por variável {{n}} detectada em bodyText, na ordem. */
    bodyExamples?: string[];
    header?: TemplateHeaderInput;
    footerText?: string;
    buttons?: TemplateButtonInput[];
}

/** Forma plana devolvida pela listagem, independente da origem (Meta real ou sandbox). */
export interface FlatTemplateFields {
    bodyText: string | null;
    headerFormat: TemplateHeaderFormat | null;
    headerText: string | null;
    headerMediaHandle: string | null;
    footerText: string | null;
    buttons: TemplateButtonInput[];
}

export type CreateTemplateResult =
    | { ok: true; id: string; status: string; category: string }
    | { ok: false; errorMessage: string; errorUserMsg?: string };
