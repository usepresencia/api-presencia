import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CloudinaryMediaService } from '@/shared/application/media/cloudinary-media.service';
import { WhatsAppChannelProvider } from '../../infrastructure/channels/whatsapp/whatsapp-channel.provider';

const FALLBACK_REPLY =
    'Desculpe, não consegui registrar sua mensagem agora. Tente novamente em instantes.';

/**
 * Ponte entre o webhook do WhatsApp (api-presencia) e o pipeline de
 * classificação de reclamações do ouvidoria-municipal. Tenants com plano
 * "ouvidoria" não usam a Persona/PresenciaService genérica (agendamento de
 * serviços): a mensagem é encaminhada pro /api/ingest do ouvidoria-municipal,
 * que decide se já é uma reclamação completa, cria a Task no setor certo e
 * devolve o texto de resposta pro cidadão.
 *
 * Imagem e áudio: a Meta só entrega um media id no webhook, cuja URL de
 * download exige o token da própria conexão WhatsApp (a OpenAI, que roda no
 * ouvidoria-municipal, não teria como autenticar contra a Meta). Por isso a
 * mídia é resolvida e baixada aqui (WhatsAppChannelProvider), e reenviada pro
 * Cloudinary só pra virar uma URL pública que o ouvidoria-municipal consiga
 * repassar direto pra OpenAI (transcrição de áudio / descrição de imagem).
 * @module presencia/application/ouvidoria
 */
@Injectable()
export class OuvidoriaIngestBridgeService {
    private readonly logger = new Logger(OuvidoriaIngestBridgeService.name);

    constructor(
        private readonly config: ConfigService,
        private readonly whatsappProvider: WhatsAppChannelProvider,
        private readonly cloudinaryMedia: CloudinaryMediaService,
    ) {}

    async handleIncomingMessage(params: {
        tenantId: string;
        clientIdentifier: string;
        contentText: string;
        contactNome?: string;
        mediaId?: string;
        mediaKind?: 'image' | 'audio';
    }): Promise<string> {
        const baseUrl = this.config.get<string>('OUVIDORIA_MUNICIPAL_URL');
        if (!baseUrl) {
            this.logger.error(
                '[OUVIDORIA_BRIDGE]: OUVIDORIA_MUNICIPAL_URL não configurado, não é possível encaminhar a mensagem.',
            );
            return FALLBACK_REPLY;
        }

        const { contentImageUrl, contentAudioUrl } = await this.resolveMedia(params);

        try {
            const res = await fetch(`${baseUrl.replace(/\/$/, '')}/api/ingest`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    tenantId: params.tenantId,
                    contactPhone: params.clientIdentifier,
                    contactNome: params.contactNome,
                    contentText: params.contentText,
                    contentImageUrl,
                    contentAudioUrl,
                }),
                signal: AbortSignal.timeout(15_000),
            });

            if (!res.ok) {
                this.logger.error(
                    `[OUVIDORIA_BRIDGE]: /api/ingest retornou ${res.status} para tenant ${params.tenantId}`,
                );
                return FALLBACK_REPLY;
            }

            const data = (await res.json()) as { replyMessages?: string[] };
            const replyMessages = data.replyMessages ?? [];
            return replyMessages.join('\n\n');
        } catch (err) {
            this.logger.error(
                `[OUVIDORIA_BRIDGE]: Falha ao chamar /api/ingest para tenant ${params.tenantId}: ${
                    err instanceof Error ? err.message : String(err)
                }`,
            );
            return FALLBACK_REPLY;
        }
    }

    private async resolveMedia(params: {
        tenantId: string;
        mediaId?: string;
        mediaKind?: 'image' | 'audio';
    }): Promise<{ contentImageUrl?: string; contentAudioUrl?: string }> {
        if (!params.mediaId || !params.mediaKind) return {};

        const resolved = await this.whatsappProvider.resolveIncomingMedia(
            params.tenantId,
            params.mediaId,
        );
        if (!resolved) return {};

        const uploadedUrl = await this.cloudinaryMedia.uploadBuffer(resolved.buffer, {
            resourceType: params.mediaKind === 'image' ? 'image' : 'video',
            folder: 'ouvidoria-inbound',
        });
        if (!uploadedUrl) return {};

        return params.mediaKind === 'image'
            ? { contentImageUrl: uploadedUrl }
            : { contentAudioUrl: uploadedUrl };
    }
}
