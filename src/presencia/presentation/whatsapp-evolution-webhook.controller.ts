import { Body, Controller, Logger, Post } from '@nestjs/common';
import { WhatsAppEvolutionActivationService } from '../application/whatsapp-evolution-activation.service';

interface EvolutionWebhookBody {
    event?: string;
    instance?: string;
    data?: { state?: string };
}

/**
 * Webhook da Evolution API para eventos de conexão (CONNECTION_UPDATE). Sem
 * assinatura HMAC (a Evolution não assina o payload como a Meta) — a
 * autenticidade vem de o endpoint só ser conhecido pela própria instância que
 * o backend configurou via /webhook/set.
 * @module presencia/presentation
 * @author Presencia <@presencia.com.br>
 */
@Controller('webhook/whatsapp/evolution')
export class WhatsappEvolutionWebhookController {
    private readonly logger = new Logger(WhatsappEvolutionWebhookController.name);

    constructor(private readonly evolutionActivation: WhatsAppEvolutionActivationService) {}

    @Post()
    async handleWebhook(@Body() body: EvolutionWebhookBody): Promise<void> {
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
