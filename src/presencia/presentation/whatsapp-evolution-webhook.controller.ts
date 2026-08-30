import { Body, Controller, Logger, Post, Query, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { WhatsAppEvolutionActivationService } from '../application/whatsapp-evolution-activation.service';

interface EvolutionWebhookBody {
    event?: string;
    instance?: string;
    data?: { state?: string };
}

/**
 * Webhook da Evolution API para eventos de conexão (CONNECTION_UPDATE). A
 * Evolution não assina o payload como a Meta (sem HMAC), então a autenticidade
 * é verificada por um token compartilhado (EVOLUTION_WEBHOOK_SECRET) embutido
 * na própria URL configurada via /webhook/set — nunca exposto no payload.
 * @module presencia/presentation
 * @author Presencia <@presencia.com.br>
 */
@Controller('webhook/whatsapp/evolution')
export class WhatsappEvolutionWebhookController {
    private readonly logger = new Logger(WhatsappEvolutionWebhookController.name);

    constructor(
        private readonly evolutionActivation: WhatsAppEvolutionActivationService,
        private readonly config: ConfigService,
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
        if (!body.instance || !body.data?.state) {
            this.logger.warn('[WhatsappEvolutionWebhookController] Payload incompleto, ignorando');
            return;
        }
        await this.evolutionActivation.handleWebhookEvent({
            instance: body.instance,
            data: { state: body.data.state },
        });
    }
}
