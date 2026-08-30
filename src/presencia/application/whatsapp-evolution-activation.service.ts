import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { WhatsAppConnectionStatus, WhatsAppConnectionType, WhatsAppProvider } from '@prisma/client';
import { EvolutionWhatsAppClient } from '../infrastructure/channels/whatsapp/evolution-whatsapp.client';
import type { IWhatsAppConnectionRepository } from '../domain/whatsapp-connection.repository.interface';
import type { WhatsAppConnectionEntity } from '../domain/whatsapp-connection.types';

interface EvolutionWebhookPayload {
    instance: string;
    data: { state: string };
}

/**
 * Orquestra o ciclo de vida da conexão via Evolution API (QR Code não-oficial):
 * criar instância, configurar webhook, processar eventos de conexão/desconexão
 * e limpar a instância no logout. Envio/recebimento de mensagem fica fora —
 * reservado para a futura WhatsAppTransportFactory.
 * @module presencia/application
 * @author Presencia <@presencia.com.br>
 */
@Injectable()
export class WhatsAppEvolutionActivationService {
    private readonly logger = new Logger(WhatsAppEvolutionActivationService.name);

    constructor(
        private readonly evolutionClient: EvolutionWhatsAppClient,
        @Inject('IWhatsAppConnectionRepository')
        private readonly connectionRepo: IWhatsAppConnectionRepository,
        private readonly config: ConfigService,
    ) {}

    /** Cria a conexão pending, a instância na Evolution e devolve o QR Code inicial. */
    async start(tenantId: string): Promise<{ connectionId: string; qrCodeBase64: string }> {
        const tempPlaceholder = `evolution-pending-${randomUUID()}`;
        const connection = await this.connectionRepo.create({
            tenantId,
            phoneNumberId: tempPlaceholder,
            whatsAppBusinessAccountId: tempPlaceholder,
            accessToken: null,
            connectionType: WhatsAppConnectionType.coex,
            status: WhatsAppConnectionStatus.pending_verification,
            provider: WhatsAppProvider.evolution,
        });

        const instanceName = `omni-${connection.id}`;
        const created = await this.evolutionClient.createInstance(instanceName);
        if (!created) {
            await this.connectionRepo.delete(connection.id);
            throw new BadRequestException(
                'Falha ao criar instância na Evolution API. Tente novamente.',
            );
        }

        await this.connectionRepo.updateHealth(connection.id, {
            evolutionInstanceName: instanceName,
            phoneNumberId: instanceName,
            whatsAppBusinessAccountId: instanceName,
        });

        const webhookSecret = this.config.get<string>('EVOLUTION_WEBHOOK_SECRET') ?? '';
        const webhookUrl = `${this.config.get<string>('API_PUBLIC_URL') ?? ''}/webhook/whatsapp/evolution?token=${webhookSecret}`;
        const webhookOk = await this.evolutionClient.setWebhook(instanceName, webhookUrl, [
            'CONNECTION_UPDATE',
            'MESSAGES_UPSERT',
        ]);
        if (!webhookOk) {
            // Sem webhook o pareamento nunca é detectado, mesmo que o usuário
            // escaneie com sucesso — a conexão ficaria presa em pending_verification
            // pra sempre. Melhor desfazer aqui do que devolver um QR que nunca vai
            // completar o fluxo.
            await this.evolutionClient.deleteInstance(instanceName);
            await this.connectionRepo.delete(connection.id);
            throw new BadRequestException(
                'Falha ao configurar o webhook da conexão. Tente novamente.',
            );
        }

        return { connectionId: connection.id, qrCodeBase64: created.qrCodeBase64 };
    }

    /** Gera um QR Code novo para uma conexão evolution existente (o anterior expirou). */
    async regenerateQrCode(
        tenantId: string,
        connectionId: string,
    ): Promise<{ qrCodeBase64: string }> {
        const connection = await this.connectionRepo.findByTenantAndId(tenantId, connectionId);
        if (!connection || !connection.evolutionInstanceName) {
            throw new NotFoundException('Conexão Evolution não encontrada');
        }
        const result = await this.evolutionClient.regenerateQrCode(
            connection.evolutionInstanceName,
        );
        if (!result) {
            throw new BadRequestException('Falha ao gerar novo QR Code. Tente novamente.');
        }
        return result;
    }

    /** Processa o webhook CONNECTION_UPDATE da Evolution. Nunca lança. */
    async handleWebhookEvent(payload: EvolutionWebhookPayload): Promise<void> {
        const connection = await this.connectionRepo.findByEvolutionInstanceName(payload.instance);
        if (!connection) {
            this.logger.warn(
                `[WhatsAppEvolutionActivationService] Webhook para instância desconhecida: ${payload.instance}`,
            );
            return;
        }

        if (payload.data.state === 'open') {
            const number = await this.evolutionClient.fetchInstanceNumber(payload.instance);
            await this.connectionRepo.updateHealth(connection.id, {
                ...(number && { phoneNumberId: number, phoneNumberMasked: number }),
                canReceive: true,
                canSendBusinessInitiated: true,
                lastHealthCheckAt: new Date(),
            });
            await this.connectionRepo.updateStatus(connection.id, {
                status: WhatsAppConnectionStatus.connected,
            });
            return;
        }

        if (payload.data.state === 'close') {
            await this.connectionRepo.updateHealth(connection.id, {
                canReceive: false,
                canSendBusinessInitiated: false,
            });
            await this.connectionRepo.updateStatus(connection.id, {
                status: WhatsAppConnectionStatus.disconnected,
            });
        }
    }

    /** Logout + remoção best-effort da instância na Evolution (chamado pelo delete da conexão). */
    async disconnect(connection: WhatsAppConnectionEntity): Promise<void> {
        if (!connection.evolutionInstanceName) return;
        await this.evolutionClient.logout(connection.evolutionInstanceName);
        await this.evolutionClient.deleteInstance(connection.evolutionInstanceName);
    }
}
