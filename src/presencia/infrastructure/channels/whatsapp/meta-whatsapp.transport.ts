import { Injectable, InternalServerErrorException, Logger, Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { generateAppsecretProof } from './whatsapp.utils';
import { WhatsAppConnectionType } from '@prisma/client';
import type { IWhatsAppTransport } from '../../../domain/whatsapp-transport.interface';
import type { WhatsAppConnectionEntity } from '../../../domain/whatsapp-connection.types';
import type {
    NormalizedIncomingMessage,
    SendMessageParams,
} from '../../../domain/messaging-channel.provider';
import type { IWhatsAppConnectionRepository } from '../../../domain/whatsapp-connection.repository.interface';
import { DomainEventEmitterService } from '../../../application/events/domain-event-emitter.service';
import { normalizePhoneNumber } from '@/shared/utils/phone-normalizer.util';

const META_GRAPH_VERSION = 'v25.0';

interface WhatsAppWebhookValue {
    metadata?: { phone_number_id?: string };
    contacts?: Array<{
        profile?: { name?: string };
    }>;
    messages?: Array<{
        id?: string;
        from: string;
        type: string;
        text?: { body: string };
        image?: { id?: string; caption?: string };
        audio?: { id: string };
        context?: { id?: string };
    }>;
}

interface WhatsAppWebhookPayload {
    entry?: Array<{
        changes?: Array<{
            value?: WhatsAppWebhookValue;
        }>;
    }>;
}

/**
 * Transporte WhatsApp via Meta Cloud API (Graph API v25.0). Lógica movida de
 * WhatsAppChannelProvider sem mudar comportamento — quem resolve a conexão
 * agora é o chamador (WhatsAppChannelProvider), não este transporte.
 * @module presencia/infrastructure/channels/whatsapp
 * @author Presencia <@presencia.com.br>
 */
@Injectable()
export class MetaWhatsAppTransport implements IWhatsAppTransport {
    private readonly logger = new Logger(MetaWhatsAppTransport.name);

    constructor(
        @Inject('IWhatsAppConnectionRepository')
        private readonly connectionRepo: IWhatsAppConnectionRepository,
        private readonly config: ConfigService,
        private readonly domainEventEmitter: DomainEventEmitterService,
    ) {}

    /** @param payload - Raw WhatsApp webhook body. @returns Normalized message or null if no actionable message. */
    async parseIncoming(payload: unknown): Promise<NormalizedIncomingMessage | null> {
        const body = payload as WhatsAppWebhookPayload;
        const value = body.entry?.[0]?.changes?.[0]?.value;

        // Status updates e outros eventos não têm messages — ignorar silenciosamente
        if (!value?.messages?.length) {
            return null;
        }

        const msg = value.messages[0];
        const phoneNumberId = value.metadata?.phone_number_id;
        if (!phoneNumberId) {
            this.logger.warn('[MetaWhatsAppTransport] Webhook recebido sem phone_number_id');
            return null;
        }

        const connection = await this.connectionRepo.findByPhoneNumberId(phoneNumberId);
        if (!connection) {
            this.logger.warn(
                `[MetaWhatsAppTransport] Nenhuma conexão ativa encontrada para phone_number_id=${phoneNumberId} — mensagem descartada`,
            );
            return null;
        }

        const contentText =
            msg.text?.body ?? msg.image?.caption ?? (msg.type === 'text' ? '' : `[${msg.type}]`);
        const mediaId = msg.image?.id ?? msg.audio?.id ?? undefined;
        return {
            tenantId: connection.tenantId,
            connectionId: connection.id,
            clientIdentifier: normalizePhoneNumber(msg.from),
            contentText: contentText.trim() || '[no text]',
            channel: 'whatsapp',
            metadata: {
                externalId: msg.id ?? null,
                waId: msg.from,
                messageType: msg.type,
                profileName: value.contacts?.[0]?.profile?.name ?? null,
                replyToExternalId: msg.context?.id ?? undefined,
                mediaId,
                mediaKind: msg.image ? 'image' : msg.audio ? 'audio' : undefined,
            },
        };
    }

    /** @param params - tenantId, clientIdentifier, content; sends via WhatsApp Cloud API v25.0. */
    async sendMessage(
        connection: WhatsAppConnectionEntity,
        params: SendMessageParams,
    ): Promise<{ messageId: string | null }> {
        const appSecret = this.config.get<string>('META_APP_SECRET');
        const token = this.getEffectiveToken(connection);
        const proof = appSecret ? generateAppsecretProof(token, appSecret) : null;

        const baseUrl = `https://graph.facebook.com/${META_GRAPH_VERSION}/${connection.phoneNumberId}/messages`;
        const url = proof ? `${baseUrl}?appsecret_proof=${proof}` : baseUrl;

        const to = params.clientIdentifier.replace(/\D/g, '');
        if (!to) {
            throw new InternalServerErrorException('clientIdentifier inválido: não contém dígitos');
        }

        const body = params.templateName
            ? {
                  messaging_product: 'whatsapp',
                  recipient_type: 'individual',
                  to,
                  type: 'template',
                  template: {
                      name: params.templateName,
                      language: { code: params.templateLanguage || 'pt_BR' },
                      ...(params.templateParams?.length && {
                          components: [
                              {
                                  type: 'body',
                                  parameters: params.templateParams.map(text => ({
                                      type: 'text',
                                      text,
                                  })),
                              },
                          ],
                      }),
                  },
              }
            : {
                  messaging_product: 'whatsapp',
                  recipient_type: 'individual',
                  to,
                  ...(params.replyToExternalId && {
                      context: { message_id: params.replyToExternalId },
                  }),
                  type: 'text',
                  text: { body: params.content },
              };

        const res = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify(body as object),
        });

        if (!res.ok) {
            const text = await res.text();

            // Sprint 2 #2.9b — detectar token expirado/inválido (Meta error code 190).
            // Atualiza o status da conexão e emite evento para que o listener notifique o admin.
            if (res.status === 401) {
                try {
                    const errBody = JSON.parse(text) as { error?: { code?: number } };
                    if (errBody.error?.code === 190) {
                        this.logger.error(
                            `[WHATSAPP_TOKEN_EXPIRED]: Token inválido/expirado para tenant ${params.tenantId}, ` +
                                `connection ${connection.id} (Meta error code 190)`,
                        );
                        await this.connectionRepo.updateStatus(connection.id, { status: 'error' });
                        this.domainEventEmitter.emit({
                            type: 'WHATSAPP_TOKEN_EXPIRED',
                            tenantId: params.tenantId,
                            occurredAt: new Date(),
                            payload: {
                                connectionId: connection.id,
                                phoneNumberId: connection.phoneNumberId,
                            },
                            source: 'WHATSAPP',
                        });
                    }
                } catch {
                    // body parse failed — fall through to generic error
                }
            }

            // Round 4 fix (I4): se a mensagem tinha citação (context.message_id), a
            // Meta pode rejeitar só por causa dela (ex.: wamid muito antigo/deletado)
            // — sem isso, o turno inteiro derrubava (webhook aborta bolhas restantes;
            // citação manual do profissional nem chega a ser enviada nem persistida)
            // por causa de um problema que é só da citação, não da mensagem em si.
            // Tenta reenviar UMA vez sem `context` (texto normal, sem citação) antes
            // de lançar a exceção. Se o retry também falhar, cai no tratamento de
            // erro original abaixo (log + throw).
            if (params.replyToExternalId) {
                const retryBody: Record<string, unknown> = { ...(body as Record<string, unknown>) };
                delete retryBody.context;

                this.logger.warn(
                    `[MetaWhatsAppTransport] Falha ao enviar com citação (status ${res.status}), ` +
                        `reenviando sem context.message_id (tenant ${params.tenantId})`,
                );

                const retryRes = await fetch(url, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${token}`,
                    },
                    body: JSON.stringify(retryBody),
                });

                if (retryRes.ok) {
                    const retryResponseBody = (await retryRes.json()) as {
                        messages?: { id?: string }[];
                    };
                    return { messageId: retryResponseBody.messages?.[0]?.id ?? null };
                }
            }

            this.logger.error(`[MetaWhatsAppTransport] WhatsApp API error: ${res.status} ${text}`);
            throw new InternalServerErrorException('Falha ao enviar mensagem WhatsApp');
        }

        const responseBody = (await res.json()) as { messages?: { id?: string }[] };
        return { messageId: responseBody.messages?.[0]?.id ?? null };
    }

    /**
     * Envia indicador de digitação ("typing...") e marca mensagem como lida.
     * Específico da WhatsApp Cloud API — acoplado ao message_id inbound.
     *
     * O indicador desaparece automaticamente após 25s ou quando uma
     * mensagem é enviada (o que ocorrer primeiro).
     */
    async sendTypingIndicator(
        connection: WhatsAppConnectionEntity,
        params: { clientIdentifier: string; messageId: string; delayMs: number },
    ): Promise<void> {
        await this.postStatusUpdate(
            connection,
            {
                messaging_product: 'whatsapp',
                status: 'read',
                message_id: params.messageId,
                typing_indicator: { type: 'text' },
            },
            'TYPING_INDICATOR_ERROR',
            params.messageId,
        );
    }

    /**
     * Marca a mensagem inbound como lida (double-check azul), sem acionar o
     * indicador de "digitando..." — usado logo após receber a mensagem,
     * antes de a IA começar a gerar a resposta.
     */
    async markAsRead(
        connection: WhatsAppConnectionEntity,
        params: { clientIdentifier: string; messageId: string },
    ): Promise<void> {
        await this.postStatusUpdate(
            connection,
            { messaging_product: 'whatsapp', status: 'read', message_id: params.messageId },
            'MARK_AS_READ_ERROR',
            params.messageId,
        );
    }

    /**
     * No-op — a Meta Cloud API não expõe nenhuma API de presença/online pro
     * negócio (só o typing indicator, preso a uma mensagem específica).
     */
    async setOnlinePresence(): Promise<void> {}

    private async postStatusUpdate(
        connection: WhatsAppConnectionEntity,
        body: Record<string, unknown>,
        errorTag: string,
        messageId: string,
    ): Promise<void> {
        const token = this.getEffectiveToken(connection);
        const appSecret = this.config.get<string>('META_APP_SECRET');
        const proof = appSecret ? generateAppsecretProof(token, appSecret) : null;

        const baseUrl = `https://graph.facebook.com/${META_GRAPH_VERSION}/${connection.phoneNumberId}/messages`;
        const url = proof ? `${baseUrl}?appsecret_proof=${proof}` : baseUrl;

        try {
            const res = await fetch(url, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify(body),
            });
            // fetch só rejeita em falha de rede — uma resposta 4xx/5xx da Meta
            // (ex.: message_id já marcado como lido numa chamada anterior) resolve
            // normalmente e passava batido aqui, sem log nenhum. Sem isso, um
            // status update que a Meta rejeita silenciosamente é indistinguível
            // de um que funcionou.
            if (!res.ok) {
                const responseBody = await res.text().catch(() => '');
                this.logger.warn(
                    `[${errorTag}]: Meta respondeu ${res.status} para message_id=${messageId}: ${responseBody}`,
                );
            }
        } catch (error) {
            // Logar mas não bloquear — best-effort
            this.logger.warn(
                `[${errorTag}]: ${error instanceof Error ? error.message : String(error)}`,
            );
        }
    }

    /**
     * Resolve um media id recebido no webhook (imagem/áudio) para os bytes
     * originais: 1) consulta a Graph API pelo media id pra pegar a URL
     * temporária de download, 2) baixa os bytes com o mesmo token da conexão
     * (a URL da Meta exige Bearer, não é publicamente acessível). Usado só
     * quando alguém (ex.: o bridge da ouvidoria) precisa repassar a mídia pra
     * um serviço externo (OpenAI), que não teria como autenticar contra a Meta.
     */
    async resolveIncomingMedia(
        connection: WhatsAppConnectionEntity,
        mediaId: string,
    ): Promise<{ buffer: Buffer; mimeType: string } | null> {
        const token = this.getEffectiveToken(connection);
        const appSecret = this.config.get<string>('META_APP_SECRET');
        const proof = appSecret ? generateAppsecretProof(token, appSecret) : null;

        const metaUrl = `https://graph.facebook.com/${META_GRAPH_VERSION}/${mediaId}${proof ? `?appsecret_proof=${proof}` : ''}`;

        try {
            const metaRes = await fetch(metaUrl, {
                headers: { Authorization: `Bearer ${token}` },
            });
            if (!metaRes.ok) {
                this.logger.error(
                    `[WHATSAPP_MEDIA_RESOLVE]: Graph API retornou ${metaRes.status} pro media id ${mediaId}`,
                );
                return null;
            }
            const meta = (await metaRes.json()) as { url?: string; mime_type?: string };
            if (!meta.url) return null;

            const mediaRes = await fetch(meta.url, {
                headers: { Authorization: `Bearer ${token}` },
            });
            if (!mediaRes.ok) {
                this.logger.error(
                    `[WHATSAPP_MEDIA_DOWNLOAD]: Falha ao baixar mídia ${mediaId} (status ${mediaRes.status})`,
                );
                return null;
            }

            const buffer = Buffer.from(await mediaRes.arrayBuffer());
            return { buffer, mimeType: meta.mime_type ?? 'application/octet-stream' };
        } catch (error) {
            this.logger.error(
                `[WHATSAPP_MEDIA_RESOLVE]: Falha ao resolver media id ${mediaId}: ${
                    error instanceof Error ? error.message : String(error)
                }`,
            );
            return null;
        }
    }

    private getEffectiveToken(connection: WhatsAppConnectionEntity): string {
        if (connection.connectionType === WhatsAppConnectionType.platform_exclusive) {
            const systemToken = this.config.get<string>('META_SYSTEM_USER_TOKEN');
            if (!systemToken) {
                throw new InternalServerErrorException('META_SYSTEM_USER_TOKEN não configurado');
            }
            return systemToken;
        }
        if (!connection.accessToken) {
            throw new InternalServerErrorException('accessToken ausente para conexão coex');
        }
        return connection.accessToken;
    }
}
