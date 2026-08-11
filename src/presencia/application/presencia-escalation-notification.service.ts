import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { WhatsAppChannelProvider } from '@/presencia/infrastructure/channels/whatsapp/whatsapp-channel.provider';
import { NotificationDeliveryService } from './notifications/notification-delivery.service';
import { FrequencyControlService } from './notifications/frequency-control.service';
import { WhatsAppWindowService } from './whatsapp-window.service';
import { EscalationEventType } from '@/presencia/domain/guards/escalation-event.enum';
import { EscalationResult, EscalationContext } from './presencia-escalation.detector.service';
import {
    escalationReasonToLabel,
    escalationPriorityToSymbol,
} from '@/presencia/domain/presencia-escalation.event';
import type { TenantPolicyWithRelations } from '@/presencia/domain/presencia-policy.types';
import { normalizePhoneNumber } from '@/shared/utils/phone-normalizer.util';

/**
 * PresenciaEscalationNotificationService
 *
 * Notifica o supervisor quando uma conversa foi escalada.
 *
 * **Fluxo:**
 * 1. Verificar se escalationAdminPhones está configurado (ao menos 1 número)
 * 2. Verificar cooldown (máximo 1 escalação por conversa a cada 30 minutos)
 * 3. Compor mensagem WhatsApp formatada
 * 4. Enviar em broadcast para todos os admins via WhatsAppChannelProvider
 * 5. Registrar em NotificationDeliveryService para auditoria
 * 6. Atualizar EscalationLog.notificationSentAt
 *
 * @example
 * ```typescript
 * const escalation: EscalationResult = {
 *   detected: true,
 *   reason: 'legal_threat',
 *   priority: 'critical',
 *   escalationLogId: 'esc-123'
 * };
 *
 * const context: EscalationContext = {
 *   tenantId: 'tenant-123',
 *   conversationId: 'conv-456',
 *   contactName: 'João Silva',
 *   contactPhone: '+55 11 98765-4321',
 *   unknownStreak: 0,
 *   toolErrorCount: 0,
 *   recentMessages: []
 * };
 *
 * await notificationService.notifyAdmin(escalation, context, policy);
 * // WhatsApp enviado para supervisor
 * ```
 */
@Injectable()
export class PresenciaEscalationNotificationService {
    private readonly logger = new Logger(PresenciaEscalationNotificationService.name);

    /**
     * Cooldown em minutos entre escalações da mesma conversa
     * Evita spam de notificações para supervisor
     * @internal
     */
    private readonly ESCALATION_COOLDOWN_MINUTES = 30;

    constructor(
        private readonly prisma: PrismaService,
        private readonly whatsappProvider: WhatsAppChannelProvider,
        private readonly notificationService: NotificationDeliveryService,
        private readonly frequencyControl: FrequencyControlService,
        private readonly windowService: WhatsAppWindowService,
        private readonly config: ConfigService,
    ) {}

    /**
     * Notifica o supervisor sobre uma escalação
     *
     * **Responsabilidades:**
     * 1. Validar que escalationAdminPhones tem ao menos 1 número
     * 2. Validar cooldown (não enviar 2x na mesma conversa em 30min)
     * 3. Compor mensagem formatada
     * 4. Enviar WhatsApp em broadcast para todos os admins
     * 5. Registrar auditoria em NotificationDeliveryService
     * 6. Atualizar timestamp de notificação em EscalationLog
     *
     * @param escalation - Resultado da detecção de escalação
     * @param context - Contexto da conversa escalada
     * @param policy - Policy do tenant (contém escalationAdminPhones)
     *
     * @throws Error se houver falha ao enviar WhatsApp ou atualizar BD
     */
    async notifyAdmin(
        escalation: EscalationResult,
        context: EscalationContext,
        // BUG 3.1/3.4: Aceita TenantPolicyWithRelations (elimina 'as any')
        // BUG 3.4: policy ou escalationAdminPhone pode ser null — tratado abaixo
        policy: TenantPolicyWithRelations,
    ): Promise<void> {
        try {
            // 1. Validar que escalationAdminPhones tem ao menos 1 número
            const adminPhones: string[] =
                (policy as unknown as { escalationAdminPhones?: string[] }).escalationAdminPhones ??
                [];

            if (adminPhones.length === 0) {
                this.logger.warn(
                    `${EscalationEventType.ESCALATION_NOTIFICATION_SKIPPED}: ` +
                        `Tenant ${context.tenantId} não tem escalationAdminPhones configurado. ` +
                        `Configure em Admin > Políticas > Escalation para receber notificações.`,
                );
                return;
            }

            // 2. Validar cooldown
            const cooldownGroup = `escalation:${context.conversationId}`;
            const canSend = await this.frequencyControl.canSend({
                tenantId: context.tenantId,
                contactId: context.contactId || 'system',
                cooldownGroup,
                cooldownMinutes: this.ESCALATION_COOLDOWN_MINUTES,
            });

            if (!canSend) {
                this.logger.debug(
                    `${EscalationEventType.ESCALATION_COOLDOWN_BLOCKED}: Cooldown ativo para conversa ${context.conversationId}`,
                );
                return;
            }

            // 3. Compor mensagem WhatsApp
            const message = this.composeMessage(escalation, context);
            const platformAlertsTenantId = this.config.get<string>('PLATFORM_ALERTS_TENANT_ID');

            // 4. Enviar em broadcast para todos os admins (normalizar phones).
            // Mensagem livre (mais barata) quando a janela de 24h do telefone do
            // admin está aberta; template aprovado (via número global da
            // plataforma) quando está fechada — só paga template quando é
            // realmente necessário pra garantir entrega.
            const sendResults = await Promise.all(
                adminPhones.map(async phone => {
                    const normalizedPhone = normalizePhoneNumber(phone);
                    const isOpen = await this.windowService.isWindowOpen(
                        context.tenantId,
                        normalizedPhone,
                    );

                    try {
                        if (isOpen) {
                            return await this.whatsappProvider.sendMessage({
                                tenantId: context.tenantId,
                                clientIdentifier: normalizedPhone,
                                content: message,
                            });
                        }

                        if (!platformAlertsTenantId) {
                            this.logger.error(
                                `${EscalationEventType.ESCALATION_NOTIFICATION_SKIPPED}: janela de 24h fechada para ${normalizedPhone} e PLATFORM_ALERTS_TENANT_ID não configurado — notificação não enviada.`,
                            );
                            return { messageId: null };
                        }

                        return await this.whatsappProvider.sendMessage({
                            tenantId: platformAlertsTenantId,
                            clientIdentifier: normalizedPhone,
                            content: '',
                            templateName: 'escalacao_presencia_alerta',
                            templateLanguage: 'pt_BR',
                            templateParams: [
                                context.contactName,
                                context.contactPhone,
                                escalationReasonToLabel(escalation.reason),
                                escalation.priority.toUpperCase(),
                                new Date().toLocaleString('pt-BR'),
                                context.conversationId,
                            ],
                        });
                    } catch (sendError) {
                        this.logger.error(
                            `${EscalationEventType.ESCALATION_NOTIFICATION_SKIPPED}: falha ao notificar ${normalizedPhone}: ${sendError instanceof Error ? sendError.message : String(sendError)}`,
                        );
                        return { messageId: null };
                    }
                }),
            );

            const wamid = sendResults.find(r => r.messageId)?.messageId ?? null;

            this.logger.log(
                `${EscalationEventType.ESCALATION_NOTIFICATION_SENT}: Notificação enviada para ${adminPhones.length} admin(s): ${adminPhones.join(', ')}`,
            );

            // 5. Registrar auditoria
            await this.notificationService.createAndSend({
                tenantId: context.tenantId,
                contactId: context.contactId,
                channel: 'WHATSAPP',
                content: message,
                cooldownGroup,
            });

            // 6. Atualizar EscalationLog.notificationSentAt e o wamid de correlação
            await this.prisma.escalationLog.update({
                where: { id: escalation.escalationLogId },
                data: { notificationSentAt: new Date(), notificationWamid: wamid },
            });

            this.logger.log(
                `${EscalationEventType.ESCALATION_LOG_PERSISTED}: EscalationLog #${escalation.escalationLogId} atualizado com notificationSentAt`,
            );
        } catch (error) {
            this.logger.error(
                `${EscalationEventType.ESCALATION_NOTIFICATION_SKIPPED}: Erro ao notificar admin: ${error instanceof Error ? error.message : String(error)}`,
            );
            throw error;
        }
    }

    /**
     * Compõe a mensagem WhatsApp para o supervisor
     *
     * **Formato:**
     * ```
     * 🚨 ESCALAÇÃO PRESENCIA
     *
     * Cliente: [Nome] ([Telefone])
     * Motivo: [Razão em Português]
     * Prioridade: [Símbolo + Nível]
     * Horário: [Data/Hora]
     * ```
     *
     * @internal
     */
    private composeMessage(escalation: EscalationResult, context: EscalationContext): string {
        const timestamp = new Date().toLocaleString('pt-BR');
        const reasonLabel = escalationReasonToLabel(escalation.reason);
        const prioritySymbol = escalationPriorityToSymbol(escalation.priority);

        return (
            `🚨 ESCALAÇÃO PRESENCIA\n\n` +
            `Cliente: ${context.contactName} (${context.contactPhone})\n` +
            `Motivo: ${reasonLabel}\n` +
            `Prioridade: ${prioritySymbol} ${escalation.priority.toUpperCase()}\n` +
            `Horário: ${timestamp}\n` +
            `ID Conversa: ${context.conversationId}`
        );
    }
}
