import { Inject, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { ChannelProviderRegistry } from '../channel-provider.registry';
import type { IConversationRepository } from '../../domain/conversation.repository.interface';
import type { IMessageRepository } from '../../domain/message.repository.interface';
import { DomainEventEmitterService } from '../events/domain-event-emitter.service';
import { NotificationDeliveryService } from '../notifications/notification-delivery.service';
import { TemplateResolverService } from '../notifications/template-resolver.service';

export interface OutboundRequest {
    tenantId: string;
    contactId: string;
    triggerType: string;
    appointmentId?: string;
    payload?: Record<string, unknown>;
    triggerTaskId?: string;
}

export type OutboundResult =
    | { sent: true }
    | { sent: false; reason: 'contact_unavailable' | 'frequency_limit' };

@Injectable()
export class OutboundOrchestratorService {
    private readonly logger = new Logger(OutboundOrchestratorService.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly channelRegistry: ChannelProviderRegistry,
        @Inject('IConversationRepository')
        private readonly conversationRepo: IConversationRepository,
        @Inject('IMessageRepository')
        private readonly messageRepo: IMessageRepository,
        private readonly domainEventEmitter: DomainEventEmitterService,
        private readonly notificationDelivery: NotificationDeliveryService,
        private readonly templateResolver: TemplateResolverService,
    ) {}

    async send(request: OutboundRequest): Promise<OutboundResult> {
        const contact = await this.prisma.contact.findUnique({
            where: { id: request.contactId },
            select: { id: true, name: true, phoneE164: true, isBlocked: true },
        });

        if (!contact || contact.isBlocked || !contact.phoneE164) {
            this.logger.warn(
                `Outbound skipped for contact ${request.contactId}: ${!contact ? 'not found' : contact.isBlocked ? 'blocked' : 'no phone'}`,
            );
            return { sent: false, reason: 'contact_unavailable' };
        }

        const appointmentInfo = request.appointmentId
            ? await this.loadAppointmentInfo(request.appointmentId)
            : { serviceName: 'agendamento', date: '', time: '' };

        const message = this.templateResolver.resolve({
            contactName: contact.name ?? 'cliente',
            serviceName: appointmentInfo.serviceName,
            date: appointmentInfo.date,
            time: appointmentInfo.time,
            triggerType: request.triggerType,
        });

        const conversation = await this.findOrCreateConversation(
            request.tenantId,
            contact.phoneE164,
            request.contactId,
        );

        await this.messageRepo.create(conversation.id as string, {
            sender: 'presencia',
            channel: 'whatsapp',
            contentText: message,
        });

        const provider = this.channelRegistry.get('whatsapp');
        if (provider) {
            await provider.sendMessage({
                tenantId: request.tenantId,
                clientIdentifier: contact.phoneE164 as string,
                content: message,
            });
        }

        await this.prisma.contact.update({
            where: { id: contact.id },
            data: { lastOutboundAt: new Date(), lastMessageAt: new Date() },
        });

        this.domainEventEmitter.emit({
            type: 'MESSAGE_OUTBOUND_AI',
            tenantId: request.tenantId,
            contactId: request.contactId,
            conversationId: conversation.id,
            appointmentId: request.appointmentId,
            occurredAt: new Date(),
            payload: { triggerType: request.triggerType, contentLength: message.length },
            source: 'PRESENCIA',
        });

        const deliveryResult = await this.notificationDelivery.createAndSend({
            tenantId: request.tenantId,
            contactId: request.contactId,
            channel: 'WHATSAPP',
            templateKey: request.triggerType,
            content: message,
            triggerTaskId: request.triggerTaskId,
            cooldownGroup: `${request.triggerType}:${request.contactId}`,
        });

        if (deliveryResult === null) {
            return { sent: false, reason: 'frequency_limit' };
        }

        return { sent: true };
    }

    private async loadAppointmentInfo(appointmentId?: string): Promise<{
        serviceName: string;
        date: string;
        time: string;
    }> {
        if (!appointmentId) {
            return { serviceName: 'agendamento', date: '', time: '' };
        }

        const appointment = await this.prisma.appointment.findUnique({
            where: { id: appointmentId },
            include: { service: { select: { name: true } } },
        });

        if (!appointment) {
            return { serviceName: 'agendamento', date: '', time: '' };
        }

        // dt e horario de agenda (relogio de parede de Brasilia gravado como UTC),
        // entao formatamos com timeZone: 'UTC' pra nao depender do fuso do servidor.
        const dt = appointment.dateTime;
        const date = dt.toLocaleDateString('pt-BR', {
            day: '2-digit',
            month: '2-digit',
            timeZone: 'UTC',
        });
        const time = dt.toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'UTC',
        });
        const serviceName = appointment.service?.name ?? 'agendamento';

        return { serviceName, date, time };
    }

    private async findOrCreateConversation(tenantId: string, phoneE164: string, contactId: string) {
        const existing = await this.prisma.conversation.findUnique({
            where: { tenantId_clientIdentifier: { tenantId, clientIdentifier: phoneE164 } },
        });

        if (existing) {
            if (existing.contactId !== contactId) {
                return this.prisma.conversation.update({
                    where: { id: existing.id },
                    data: { contactId },
                });
            }
            return existing;
        }

        return this.prisma.conversation.create({
            data: {
                tenantId,
                clientIdentifier: phoneE164,
                contactId,
                channel: 'whatsapp',
            },
        });
    }
}
