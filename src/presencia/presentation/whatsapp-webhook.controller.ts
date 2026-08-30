/**
 * Webhook da Meta para WhatsApp: verificação (GET) e recebimento de mensagens (POST).
 * @module presencia/presentation
 * @author Presencia <@presencia.com.br>
 */
import {
    Body,
    Controller,
    Get,
    Logger,
    Post,
    Query,
    UnauthorizedException,
    UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MetaSignatureGuard } from './guards/meta-signature.guard';
import { ChannelProviderRegistry } from '../application/channel-provider.registry';
import { WhatsAppInboundMessageService } from '../application/whatsapp-inbound-message.service';
import { extractStateEventWabaIds } from '../infrastructure/channels/whatsapp/whatsapp.utils';
import { WhatsAppActivationService } from '../application/whatsapp-activation.service';
import type { IWhatsAppConnectionRepository } from '../domain/whatsapp-connection.repository.interface';
import { RedisService } from '@/shared/infrastructure/cache/redis.service';
import { Inject } from '@nestjs/common';

const CHANNEL_WHATSAPP = 'whatsapp' as const;

@Controller('webhook/whatsapp')
export class WhatsappWebhookController {
    private readonly logger = new Logger(WhatsappWebhookController.name);
    // BUG 3.3: Substituído Set<string> in-memory (memory leak, não funciona em multi-pod)
    // por Redis com setNx + TTL de 1h — atômico e distribuído.

    constructor(
        private readonly channelRegistry: ChannelProviderRegistry,
        private readonly config: ConfigService,
        private readonly redis: RedisService,
        private readonly activationService: WhatsAppActivationService,
        @Inject('IWhatsAppConnectionRepository')
        private readonly whatsappConnectionRepo: IWhatsAppConnectionRepository,
        private readonly inboundMessageService: WhatsAppInboundMessageService,
    ) {}

    @Get()
    verify(
        @Query('hub.mode') mode: string,
        @Query('hub.verify_token') token: string,
        @Query('hub.challenge') challenge: string,
    ): string {
        const expectedToken = this.config.get<string>('WHATSAPP_WEBHOOK_VERIFY_TOKEN');
        if (mode === 'subscribe' && expectedToken && token === expectedToken) {
            return challenge;
        }
        throw new UnauthorizedException('Verification failed');
    }

    @Post()
    @UseGuards(MetaSignatureGuard)
    async handleWebhook(@Body() body: unknown): Promise<void> {
        try {
            // Eventos de estado da Meta (pagamento, verificação, display name):
            // re-roda o health em background e segue o fluxo normal de mensagens.
            const stateWabaIds = extractStateEventWabaIds(body);
            if (stateWabaIds.length > 0) {
                void this.refreshConnectionsHealth(stateWabaIds);
            }

            const provider = this.channelRegistry.get(CHANNEL_WHATSAPP);
            if (!provider) {
                return;
            }
            const normalized = await provider.parseIncoming(body);
            if (!normalized) {
                return;
            }

            // 🔐 Deduplicação via Redis — atômica, distribuída, TTL 1h
            // BUG 3.3: setNx retorna false se a chave JÁ EXISTE (duplicata)
            const externalId = (normalized.metadata as { externalId?: string })?.externalId;
            if (externalId) {
                const isNew = await this.redis.setNx(`wh:meta:${externalId}`, '1', 3600);
                if (!isNew) {
                    this.logger.debug(
                        `[WEBHOOK_DEDUP]: Duplicate webhook ignored (externalId=${externalId})`,
                    );
                    return;
                }
            }

            await this.inboundMessageService.ingest(normalized);
        } catch (error) {
            // Log error but don't re-throw to prevent webhook re-delivery from Meta
            this.logger.error(
                `[WEBHOOK_ERROR]: Failed to process webhook: ${
                    error instanceof Error ? error.message : String(error)
                }`,
                error instanceof Error ? error.stack : undefined,
            );
            // Return silently (HTTP 200) to prevent Meta from re-sending the webhook
            return;
        }
    }

    /** Localiza as conexões dos WABAs afetados e re-roda o health sem bloquear o webhook. */
    private async refreshConnectionsHealth(wabaIds: string[]): Promise<void> {
        for (const wabaId of wabaIds) {
            try {
                const connections = await this.whatsappConnectionRepo.findManyByWabaId(wabaId);
                for (const connection of connections) {
                    await this.activationService.refreshHealth(connection);
                }
            } catch (err) {
                this.logger.error(
                    `[WEBHOOK_STATE_EVENT]: Falha ao atualizar health do WABA ${wabaId}: ${
                        err instanceof Error ? err.message : String(err)
                    }`,
                );
            }
        }
    }
}
