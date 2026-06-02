/**
 * WhatsAppTokenExpiredListener
 *
 * Reage ao evento WHATSAPP_TOKEN_EXPIRED emitido pelo WhatsAppChannelProvider
 * quando a Meta API retorna 401 com error code 190 (token inválido/expirado).
 *
 * Responsabilidades:
 * 1. Logar alerta estruturado para sistemas de monitoring captarem
 * 2. Buscar o admin phone da política do tenant e registrar notificação pendente
 *
 * O token já foi marcado como `error` no banco pelo provider antes de emitir o evento.
 *
 * @module presencia/application/events
 * Sprint 2 #2.9c
 */
import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { DOMAIN_EVENT_TOPIC, type IDomainEvent } from '../../domain/domain-event.types';

@Injectable()
export class WhatsAppTokenExpiredListener {
    private readonly logger = new Logger(WhatsAppTokenExpiredListener.name);

    constructor(private readonly prisma: PrismaService) {}

    @OnEvent(DOMAIN_EVENT_TOPIC)
    async handle(event: IDomainEvent): Promise<void> {
        if (event.type !== 'WHATSAPP_TOKEN_EXPIRED') return;

        const { connectionId, phoneNumberId } = event.payload as {
            connectionId: string;
            phoneNumberId: string;
        };

        // Alerta estruturado — capturado por sistemas de monitoring/alerting em produção.
        this.logger.error(
            `[WHATSAPP_TOKEN_EXPIRED]: Token BYOA inválido/expirado detectado. ` +
                `tenant=${event.tenantId} connection=${connectionId} phoneNumberId=${phoneNumberId}. ` +
                `Ação necessária: renovar o access token WhatsApp no painel de conexões.`,
        );

        // Buscar admin phones para registrar notificação de ops
        try {
            const policy = await this.prisma.tenantPresenciaPolicy.findUnique({
                where: { tenantId: event.tenantId },
                select: { escalationAdminPhones: true },
            });

            const adminPhones =
                (policy as unknown as { escalationAdminPhones?: string[] } | null)
                    ?.escalationAdminPhones ?? [];

            if (adminPhones.length > 0) {
                // Registrar delivery de notificação para auditoria e futura integração
                // (ex: SMS, email, push via canal de ops quando disponível)
                await this.prisma.notificationDelivery.create({
                    data: {
                        tenantId: event.tenantId,
                        channel: 'IN_APP',
                        content:
                            `⚠️ Token WhatsApp expirado para o tenant. ` +
                            `phoneNumberId=${phoneNumberId}. Renovar em: Configurações > Integrações > WhatsApp.`,
                        status: 'SENT',
                        sentAt: new Date(),
                    },
                });

                this.logger.warn(
                    `[TOKEN_EXPIRY_OPS_ALERT]: ${adminPhones.length} admin(s) [${adminPhones.join(', ')}] devem ser ` +
                        `notificados sobre token expirado para tenant ${event.tenantId}. ` +
                        `Notificação IN_APP registrada.`,
                );
            }
        } catch (err) {
            // Não propagar — o alerta estruturado acima é suficiente para monitoring
            this.logger.error(
                `[TOKEN_EXPIRY_LISTENER_ERROR]: Falha ao processar evento: ` +
                    `${err instanceof Error ? err.message : String(err)}`,
            );
        }
    }
}
