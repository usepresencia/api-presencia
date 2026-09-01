import { Body, Controller, Logger, Post, Query, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { WhatsAppEvolutionActivationService } from '../application/whatsapp-evolution-activation.service';
import { EvolutionWhatsAppTransport } from '../infrastructure/channels/whatsapp/evolution-whatsapp.transport';
import { WhatsAppInboundMessageService } from '../application/whatsapp-inbound-message.service';

interface EvolutionWebhookBody {
    event?: string;
    instance?: string;
    data?: Record<string, unknown>;
}

/**
 * Webhook da Evolution API: eventos de conexão (CONNECTION_UPDATE) e de
 * mensagem (MESSAGES_UPSERT). A Evolution não assina o payload como a Meta
 * (sem HMAC), então a autenticidade é verificada por um token compartilhado
 * (EVOLUTION_WEBHOOK_SECRET) embutido na própria URL configurada via
 * /webhook/set — nunca exposto no payload.
 * @module presencia/presentation
 * @author Presencia <@presencia.com.br>
 */
@Controller('webhook/whatsapp/evolution')
export class WhatsappEvolutionWebhookController {
    private readonly logger = new Logger(WhatsappEvolutionWebhookController.name);

    constructor(
        private readonly evolutionActivation: WhatsAppEvolutionActivationService,
        private readonly config: ConfigService,
        private readonly evolutionTransport: EvolutionWhatsAppTransport,
        private readonly inboundMessageService: WhatsAppInboundMessageService,
    ) {}

    @Post()
    async handleWebhook(
        @Body() body: EvolutionWebhookBody,
        @Query('token') token: string,
    ): Promise<void> {
        const expectedToken = this.config.get<string>('EVOLUTION_WEBHOOK_SECRET') ?? '';
        if (!expectedToken || token !== expectedToken) {
            throw new UnauthorizedException('Token inválido');
        }

        try {
            if (body.event === 'messages.upsert') {
                const normalized = await this.evolutionTransport.parseIncoming(body);
                if (normalized) {
                    await this.inboundMessageService.ingest(normalized);
                }
                return;
            }

            const state = (body.data as { state?: string } | undefined)?.state;
            if (!body.instance || !state) {
                this.logger.warn(
                    '[WhatsappEvolutionWebhookController] Payload incompleto, ignorando',
                );
                return;
            }
            await this.evolutionActivation.handleWebhookEvent({
                instance: body.instance,
                data: { state },
            });
        } catch (error) {
            // Retorna 200 mesmo em erro (auth já foi validada acima). O endpoint
            // dá await na pipeline inteira — deixar a exceção propagar faz a
            // Evolution reenfileirar o mesmo evento, virando tempestade de
            // reentregas. Mesmo comportamento do webhook da Meta.
            this.logger.error(
                `[EVOLUTION_WEBHOOK_ERROR]: falha ao processar webhook: ${
                    error instanceof Error ? error.message : String(error)
                }`,
                error instanceof Error ? error.stack : undefined,
            );
        }
    }
}
