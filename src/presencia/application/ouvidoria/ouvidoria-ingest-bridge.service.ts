import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CloudinaryMediaService } from '@/shared/application/media/cloudinary-media.service';
import { WhatsAppChannelProvider } from '../../infrastructure/channels/whatsapp/whatsapp-channel.provider';

const FALLBACK_REPLY =
    'Desculpe, não consegui registrar sua mensagem agora. Tente novamente em instantes.';

// Mesmo marcador que a Persona genérica usa (presencia-prompt.builder.service.ts)
// pra dividir uma resposta em várias bolhas de WhatsApp. NUNCA usar '\n\n': o
// splitter (message-splitter.util.ts) trata '\n\n' como parágrafo e descarta
// qualquer parte com menos de 15 caracteres, o que apaga silenciosamente
// respostas curtas como "Qual a rua?" que a persona da ouvidoria gera de propósito.
const MSG_BREAK = '---MSG_BREAK---';

// Chamada de rede pra OpenAI (classificação, e possivelmente transcrição/visão
// antes dela) pode passar de 15s com folga. 45s cobre o pior caso sem deixar o
// webhook da Meta esperando indefinidamente.
const INGEST_TIMEOUT_MS = 45_000;

/**
 * Neutraliza, dentro de uma mensagem individual, qualquer ocorrência literal
 * do marcador de separação de bolhas. O parser do outro lado
 * (splitIntoMessageParts, Estratégia 1) faz `text.split(MSG_BREAK)` na string
 * inteira, sem nenhuma noção de linha, então um zero-width space só no início
 * de uma linha não bastaria: o split ainda casaria a substring normalmente.
 * Quebrar o próprio marcador com um caractere invisível (U+200B) no meio
 * garante que a substring exata nunca mais aparece, sem alterar a aparência
 * da mensagem pro cidadão.
 */
function sanitizeForBubbleSplit(message: string): string {
    if (!message.includes(MSG_BREAK)) return message;
    const ZERO_WIDTH_SPACE = '​';
    return message.split(MSG_BREAK).join(`---MSG${ZERO_WIDTH_SPACE}BREAK---`);
}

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

        // Se a mídia não resolveu, o parseIncoming (whatsapp-channel.provider.ts)
        // já deixou contentText como um placeholder cru tipo "[image]"/"[audio]",
        // que viraria texto sem sentido dentro da descrição da reclamação. Troca
        // por um sinal explícito que a persona da ouvidoria sabe interpretar e
        // pode pedir pro cidadão descrever em palavras.
        const mediaFailed = Boolean(params.mediaKind) && !contentImageUrl && !contentAudioUrl;
        const contentText = mediaFailed
            ? `[O cidadão enviou um(a) ${params.mediaKind === 'image' ? 'foto' : 'áudio'} que não pôde ser lido(a) automaticamente]`
            : params.contentText;

        try {
            const ingestSecret = this.config.get<string>('OUVIDORIA_INGEST_SECRET');
            const res = await fetch(`${baseUrl.replace(/\/$/, '')}/api/ingest`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(ingestSecret ? { 'x-internal-token': ingestSecret } : {}),
                },
                body: JSON.stringify({
                    tenantId: params.tenantId,
                    contactPhone: params.clientIdentifier,
                    contactNome: params.contactNome,
                    contentText,
                    contentImageUrl,
                    contentAudioUrl,
                }),
                signal: AbortSignal.timeout(INGEST_TIMEOUT_MS),
            });

            if (!res.ok) {
                this.logger.error(
                    `[OUVIDORIA_BRIDGE]: /api/ingest retornou ${res.status} para tenant ${params.tenantId}`,
                );
                return FALLBACK_REPLY;
            }

            const data = (await res.json()) as { replyMessages?: string[]; silent?: boolean };
            // silent: true é o ouvidoria-municipal avisando que ignorou de propósito
            // uma mensagem duplicada (ex: o WhatsApp do cidadão reentregando a mesma
            // mensagem com um id novo). Precisa ser checado ANTES do fallback abaixo,
            // senão um replyMessages vazio proposital vira uma resposta de erro
            // indevida pro cidadão.
            if (data.silent) {
                return '';
            }
            const replyMessages = data.replyMessages ?? [];
            if (replyMessages.length === 0) {
                // O classificador sempre gera pelo menos 1 mensagem no caminho normal
                // (schema exige mínimo 1); um array vazio aqui é inesperado, não um
                // "nada a dizer" legítimo. Sem esse fallback, o controller do webhook
                // trata string vazia como falha silenciosa e o cidadão não recebe nada.
                this.logger.warn(
                    `[OUVIDORIA_BRIDGE]: /api/ingest retornou replyMessages vazio para tenant ${params.tenantId}`,
                );
                return FALLBACK_REPLY;
            }
            return replyMessages.map(sanitizeForBubbleSplit).join(MSG_BREAK);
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
        if (!resolved) {
            this.logger.warn(
                `[OUVIDORIA_BRIDGE]: Não foi possível resolver mídia (${params.mediaKind}) do tenant ${params.tenantId}. Seguindo só com o texto.`,
            );
            return {};
        }

        const uploadedUrl = await this.cloudinaryMedia.uploadBuffer(resolved.buffer, {
            resourceType: params.mediaKind === 'image' ? 'image' : 'video',
            folder: 'ouvidoria-inbound',
        });
        if (!uploadedUrl) {
            this.logger.warn(
                `[OUVIDORIA_BRIDGE]: Falha ao subir mídia (${params.mediaKind}) do tenant ${params.tenantId} pro Cloudinary. Seguindo só com o texto.`,
            );
            return {};
        }

        return params.mediaKind === 'image'
            ? { contentImageUrl: uploadedUrl }
            : { contentAudioUrl: uploadedUrl };
    }
}
