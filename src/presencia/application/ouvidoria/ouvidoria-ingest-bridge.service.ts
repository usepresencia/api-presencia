import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Ponte entre o webhook do WhatsApp (api-presencia) e o pipeline de
 * classificação de reclamações do ouvidoria-municipal. Tenants com plano
 * "ouvidoria" não usam a Persona/PresenciaService genérica (agendamento de
 * serviços): a mensagem é encaminhada pro /api/ingest do ouvidoria-municipal,
 * que decide se já é uma reclamação completa, cria a Task no setor certo e
 * devolve o texto de resposta pro cidadão.
 * @module presencia/application/ouvidoria
 */
@Injectable()
export class OuvidoriaIngestBridgeService {
    private readonly logger = new Logger(OuvidoriaIngestBridgeService.name);

    constructor(private readonly config: ConfigService) {}

    async handleIncomingMessage(params: {
        tenantId: string;
        clientIdentifier: string;
        contentText: string;
        contactNome?: string;
    }): Promise<string> {
        const baseUrl = this.config.get<string>('OUVIDORIA_MUNICIPAL_URL');
        if (!baseUrl) {
            this.logger.error(
                '[OUVIDORIA_BRIDGE]: OUVIDORIA_MUNICIPAL_URL não configurado, não é possível encaminhar a mensagem.',
            );
            return 'Desculpe, não consegui registrar sua mensagem agora. Tente novamente em instantes.';
        }

        try {
            const res = await fetch(`${baseUrl.replace(/\/$/, '')}/api/ingest`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    tenantId: params.tenantId,
                    contactPhone: params.clientIdentifier,
                    contactNome: params.contactNome,
                    contentText: params.contentText,
                }),
                signal: AbortSignal.timeout(15_000),
            });

            if (!res.ok) {
                this.logger.error(
                    `[OUVIDORIA_BRIDGE]: /api/ingest retornou ${res.status} para tenant ${params.tenantId}`,
                );
                return 'Desculpe, não consegui registrar sua mensagem agora. Tente novamente em instantes.';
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
            return 'Desculpe, não consegui registrar sua mensagem agora. Tente novamente em instantes.';
        }
    }
}
