import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { generateAppsecretProof } from './whatsapp.utils';
import type {
    RawBusinessVerification,
    RawConversationAnalytics,
    RawHealthStatus,
    RawPhoneMetadata,
    RegisterResult,
} from '../../../domain/whatsapp-health.types';
import type {
    CreateMessageTemplatePayload,
    CreateTemplateResult,
    RawMessageTemplate,
} from '../../../domain/whatsapp-template.types';

const META_GRAPH_VERSION = 'v25.0';
const GRAPH_BASE = `https://graph.facebook.com/${META_GRAPH_VERSION}`;

/**
 * Wrapper fino sobre a Graph API do WhatsApp. Concentra todas as chamadas HTTP
 * do fluxo de conexão. Não conhece Prisma nem regra de negócio.
 * @module presencia/infrastructure/channels/whatsapp
 * @author Presencia <@presencia.com.br>
 */
@Injectable()
export class MetaWhatsAppClient {
    private readonly logger = new Logger(MetaWhatsAppClient.name);

    constructor(private readonly config: ConfigService) {}

    /** Troca o code do Embedded Signup pelo token do negócio. Null em falha. */
    async exchangeCodeForToken(
        code: string,
        appId: string,
        appSecret: string,
    ): Promise<string | null> {
        const redirectUri = this.config.get<string>('META_REDIRECT_URI') ?? '';
        const params = new URLSearchParams({
            client_id: appId,
            client_secret: appSecret,
            code,
            redirect_uri: redirectUri,
        });
        try {
            const res = await fetch(`${GRAPH_BASE}/oauth/access_token?${params.toString()}`);
            if (!res.ok) {
                const body = await res.text().catch(() => '');
                this.logger.error(
                    `[MetaWhatsAppClient] Falha ao trocar code por token: ${res.status} ${body}`,
                );
                return null;
            }
            const json = (await res.json()) as { access_token?: string };
            return json.access_token ?? null;
        } catch (err) {
            this.logger.error(`[MetaWhatsAppClient] Erro de rede na troca de code: ${String(err)}`);
            return null;
        }
    }

    /** Assina o app no WABA para receber webhooks. */
    async subscribeAppToWaba(
        wabaId: string,
        accessToken: string,
        appSecret: string,
    ): Promise<boolean> {
        const proof = generateAppsecretProof(accessToken, appSecret);
        try {
            const res = await fetch(`${GRAPH_BASE}/${wabaId}/subscribed_apps`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams({
                    access_token: accessToken,
                    appsecret_proof: proof,
                }),
            });
            if (!res.ok) {
                const body = await res.text().catch(() => '');
                this.logger.error(
                    `[MetaWhatsAppClient] Falha no subscribed_apps de ${wabaId}: ${res.status} ${body}`,
                );
            }
            return res.ok;
        } catch (err) {
            this.logger.error(`[MetaWhatsAppClient] Erro de rede no subscribe: ${String(err)}`);
            return false;
        }
    }

    /** health_status do número. Null em falha (rede/token); quem chama decide o fallback. */
    async getPhoneHealth(
        phoneNumberId: string,
        accessToken: string,
    ): Promise<RawHealthStatus | null> {
        try {
            const params = new URLSearchParams({
                fields: 'health_status',
                access_token: accessToken,
            });
            const res = await fetch(`${GRAPH_BASE}/${phoneNumberId}?${params.toString()}`);
            if (!res.ok) {
                const body = await res.text().catch(() => '');
                this.logger.error(
                    `[MetaWhatsAppClient] Falha no health_status de ${phoneNumberId}: ${res.status} ${body}`,
                );
                return null;
            }
            const json = (await res.json()) as { health_status?: RawHealthStatus };
            return json.health_status ?? null;
        } catch (err) {
            this.logger.error(`[MetaWhatsAppClient] Erro de rede no health: ${String(err)}`);
            return null;
        }
    }

    /**
     * Metadados do número (display_phone_number, platform_type, status,
     * quality_rating, whatsapp_business_manager_messaging_limit). Null em falha.
     */
    async getPhoneMetadata(
        phoneNumberId: string,
        accessToken: string,
    ): Promise<RawPhoneMetadata | null> {
        try {
            const params = new URLSearchParams({
                fields: 'display_phone_number,verified_name,platform_type,status,quality_rating,whatsapp_business_manager_messaging_limit',
                access_token: accessToken,
            });
            const res = await fetch(`${GRAPH_BASE}/${phoneNumberId}?${params.toString()}`);
            if (!res.ok) {
                const body = await res.text().catch(() => '');
                this.logger.error(
                    `[MetaWhatsAppClient] Falha nos metadados de ${phoneNumberId}: ${res.status} ${body}`,
                );
                return null;
            }
            return (await res.json()) as RawPhoneMetadata;
        } catch (err) {
            this.logger.error(`[MetaWhatsAppClient] Erro de rede nos metadados: ${String(err)}`);
            return null;
        }
    }

    /** Status de verificação do negócio (WABA). Null em falha. */
    async getBusinessVerification(
        wabaId: string,
        accessToken: string,
    ): Promise<RawBusinessVerification | null> {
        try {
            const params = new URLSearchParams({
                fields: 'business_verification_status',
                access_token: accessToken,
            });
            const res = await fetch(`${GRAPH_BASE}/${wabaId}?${params.toString()}`);
            if (!res.ok) {
                const body = await res.text().catch(() => '');
                this.logger.error(
                    `[MetaWhatsAppClient] Falha na verificação do negócio de ${wabaId}: ${res.status} ${body}`,
                );
                return null;
            }
            return (await res.json()) as RawBusinessVerification;
        } catch (err) {
            this.logger.error(
                `[MetaWhatsAppClient] Erro de rede na verificação do negócio: ${String(err)}`,
            );
            return null;
        }
    }

    /**
     * conversation_analytics do WABA, granularidade diária, restrito ao dia
     * corrente (meia-noite UTC até agora). Null em falha.
     */
    async getConversationAnalyticsToday(
        wabaId: string,
        accessToken: string,
    ): Promise<RawConversationAnalytics | null> {
        try {
            const now = Math.floor(Date.now() / 1000);
            const startOfDayUtc = Math.floor(
                new Date(new Date().toISOString().slice(0, 10)).getTime() / 1000,
            );
            const fields = `conversation_analytics.start(${startOfDayUtc}).end(${now}).granularity(DAILY)`;
            const params = new URLSearchParams({ fields, access_token: accessToken });
            const res = await fetch(`${GRAPH_BASE}/${wabaId}?${params.toString()}`);
            if (!res.ok) {
                const body = await res.text().catch(() => '');
                this.logger.error(
                    `[MetaWhatsAppClient] Falha no conversation_analytics de ${wabaId}: ${res.status} ${body}`,
                );
                return null;
            }
            return (await res.json()) as RawConversationAnalytics;
        } catch (err) {
            this.logger.error(
                `[MetaWhatsAppClient] Erro de rede no conversation_analytics: ${String(err)}`,
            );
            return null;
        }
    }

    /** Registra o número na Cloud API (POST /register). Sem retry: quem chama decide. */
    async registerPhone(
        phoneNumberId: string,
        pin: string,
        accessToken: string,
    ): Promise<RegisterResult> {
        try {
            const res = await fetch(`${GRAPH_BASE}/${phoneNumberId}/register`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${accessToken}`,
                },
                body: JSON.stringify({ messaging_product: 'whatsapp', pin }),
            });
            if (res.ok) return { ok: true };
            const json = (await res.json().catch(() => ({}))) as {
                error?: {
                    code?: number;
                    message?: string;
                    error_subcode?: number;
                    error_user_msg?: string;
                };
            };
            this.logger.error(
                `[MetaWhatsAppClient] Falha no register de ${phoneNumberId}: ${res.status} ${JSON.stringify(json)}`,
            );
            return {
                ok: false,
                errorCode: json.error?.code ?? null,
                errorMessage: json.error?.message ?? `HTTP ${res.status}`,
                errorSubcode: json.error?.error_subcode,
                errorUserMsg: json.error?.error_user_msg,
            };
        } catch (err) {
            return { ok: false, errorCode: null, errorMessage: String(err) };
        }
    }

    /**
     * Lista templates de mensagem do WABA (só a primeira página, sem paginação).
     * Null em falha (rede/token); quem chama decide o fallback.
     */
    async getMessageTemplates(
        wabaId: string,
        accessToken: string,
    ): Promise<RawMessageTemplate[] | null> {
        try {
            const params = new URLSearchParams({
                fields: 'name,status,category,language,components',
                access_token: accessToken,
            });
            const res = await fetch(
                `${GRAPH_BASE}/${wabaId}/message_templates?${params.toString()}`,
            );
            if (!res.ok) {
                const body = await res.text().catch(() => '');
                this.logger.error(
                    `[MetaWhatsAppClient] Falha ao listar templates de ${wabaId}: ${res.status} ${body}`,
                );
                return null;
            }
            const json = (await res.json()) as { data?: RawMessageTemplate[] };
            return json.data ?? [];
        } catch (err) {
            this.logger.error(
                `[MetaWhatsAppClient] Erro de rede ao listar templates: ${String(err)}`,
            );
            return null;
        }
    }

    /** Cria um template de mensagem real no WABA. Sujeito à revisão de política da Meta. */
    async createMessageTemplate(
        wabaId: string,
        accessToken: string,
        payload: CreateMessageTemplatePayload,
    ): Promise<CreateTemplateResult> {
        try {
            const res = await fetch(`${GRAPH_BASE}/${wabaId}/message_templates`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${accessToken}`,
                },
                body: JSON.stringify({
                    name: payload.name,
                    language: payload.language,
                    category: payload.category,
                    components: this.buildTemplateComponents(payload),
                }),
            });
            const json = (await res.json().catch(() => ({}))) as {
                id?: string;
                status?: string;
                category?: string;
                error?: { message?: string; error_user_msg?: string };
            };
            if (!res.ok || !json.id) {
                this.logger.error(
                    `[MetaWhatsAppClient] Falha ao criar template ${payload.name}: ${res.status} ${JSON.stringify(json)}`,
                );
                return {
                    ok: false,
                    errorMessage: json.error?.message ?? `HTTP ${res.status}`,
                    errorUserMsg: json.error?.error_user_msg,
                };
            }
            return {
                ok: true,
                id: json.id,
                status: json.status ?? 'PENDING',
                category: json.category ?? payload.category,
            };
        } catch (err) {
            return { ok: false, errorMessage: String(err) };
        }
    }

    /** Monta o array `components` da Meta a partir do payload completo (header/body/footer/buttons). */
    private buildTemplateComponents(
        payload: CreateMessageTemplatePayload,
    ): Record<string, unknown>[] {
        const components: Record<string, unknown>[] = [];
        if (payload.header) {
            components.push(
                payload.header.format === 'TEXT'
                    ? { type: 'HEADER', format: 'TEXT', text: payload.header.text }
                    : {
                          type: 'HEADER',
                          format: payload.header.format,
                          example: { header_handle: [payload.header.mediaHandle] },
                      },
            );
        }
        if (payload.bodyText) {
            components.push({
                type: 'BODY',
                text: payload.bodyText,
                ...(payload.bodyExamples?.length && {
                    example: { body_text: [payload.bodyExamples] },
                }),
            });
        }
        if (payload.footerText) {
            components.push({ type: 'FOOTER', text: payload.footerText });
        }
        if (payload.buttons?.length) {
            components.push({
                type: 'BUTTONS',
                buttons: payload.buttons.map(b => {
                    if (b.type === 'URL') return { type: 'URL', text: b.text, url: b.url };
                    if (b.type === 'PHONE_NUMBER')
                        return { type: 'PHONE_NUMBER', text: b.text, phone_number: b.phoneNumber };
                    return { type: b.type, text: b.text };
                }),
            });
        }
        return components;
    }

    /** Abre uma sessão de upload resumível (Resumable Upload API). Devolve "upload:<id>" ou null em falha. */
    async createUploadSession(
        appId: string,
        accessToken: string,
        fileName: string,
        fileLength: number,
        fileType: string,
    ): Promise<string | null> {
        try {
            const params = new URLSearchParams({
                file_name: fileName,
                file_length: String(fileLength),
                file_type: fileType,
                access_token: accessToken,
            });
            const res = await fetch(`${GRAPH_BASE}/${appId}/uploads?${params.toString()}`, {
                method: 'POST',
            });
            if (!res.ok) {
                const body = await res.text().catch(() => '');
                this.logger.error(
                    `[MetaWhatsAppClient] Falha ao abrir sessão de upload: ${res.status} ${body}`,
                );
                return null;
            }
            const json = (await res.json()) as { id?: string };
            return json.id ?? null;
        } catch (err) {
            this.logger.error(
                `[MetaWhatsAppClient] Erro de rede ao abrir sessão de upload: ${String(err)}`,
            );
            return null;
        }
    }

    /** Envia os bytes pra uma sessão de upload já aberta. Devolve o handle (h) ou null em falha. */
    async uploadTemplateMedia(
        uploadSessionId: string,
        accessToken: string,
        bytes: Buffer,
        mimeType: string,
    ): Promise<string | null> {
        try {
            const res = await fetch(`${GRAPH_BASE}/${uploadSessionId}`, {
                method: 'POST',
                headers: {
                    Authorization: `OAuth ${accessToken}`,
                    file_offset: '0',
                    'Content-Type': mimeType,
                },
                body: bytes as unknown as BodyInit,
            });
            if (!res.ok) {
                const body = await res.text().catch(() => '');
                this.logger.error(
                    `[MetaWhatsAppClient] Falha no upload de mídia: ${res.status} ${body}`,
                );
                return null;
            }
            const json = (await res.json()) as { h?: string };
            return json.h ?? null;
        } catch (err) {
            this.logger.error(
                `[MetaWhatsAppClient] Erro de rede no upload de mídia: ${String(err)}`,
            );
            return null;
        }
    }

    /** Remove um template real pelo nome (a Meta identifica templates por nome no delete, não por id). */
    async deleteMessageTemplate(
        wabaId: string,
        accessToken: string,
        templateName: string,
    ): Promise<boolean> {
        try {
            const params = new URLSearchParams({ name: templateName, access_token: accessToken });
            const res = await fetch(
                `${GRAPH_BASE}/${wabaId}/message_templates?${params.toString()}`,
                { method: 'DELETE' },
            );
            if (!res.ok) {
                const body = await res.text().catch(() => '');
                this.logger.error(
                    `[MetaWhatsAppClient] Falha ao remover template ${templateName}: ${res.status} ${body}`,
                );
            }
            return res.ok;
        } catch (err) {
            this.logger.error(
                `[MetaWhatsAppClient] Erro de rede ao remover template: ${String(err)}`,
            );
            return false;
        }
    }
}
