import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { FrequencyControlService } from './frequency-control.service';
import { DomainEventEmitterService } from '../events/domain-event-emitter.service';

export interface CreateDeliveryParams {
    tenantId: string;
    contactId?: string;
    userId?: string;
    channel: 'WHATSAPP' | 'APP_PUSH' | 'IN_APP' | 'EMAIL';
    templateKey?: string;
    content: string;
    triggerTaskId?: string;
    cooldownGroup?: string;
}

@Injectable()
export class NotificationDeliveryService {
    private readonly logger = new Logger(NotificationDeliveryService.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly frequencyControl: FrequencyControlService,
        private readonly domainEventEmitter: DomainEventEmitterService,
    ) {}

    async createAndSend(params: CreateDeliveryParams): Promise<{ id: string } | null> {
        if (params.contactId) {
            const canSend = await this.frequencyControl.canSend({
                tenantId: params.tenantId,
                contactId: params.contactId,
                cooldownGroup: params.cooldownGroup,
            });
            if (!canSend) {
                this.logger.debug(
                    `Notification skipped for contact ${params.contactId} (frequency limit)`,
                );
                return null;
            }
        }

        const delivery = await this.prisma.notificationDelivery.create({
            data: {
                tenantId: params.tenantId,
                contactId: params.contactId ?? null,
                userId: params.userId ?? null,
                channel: params.channel,
                templateKey: params.templateKey ?? null,
                content: params.content,
                triggerTaskId: params.triggerTaskId ?? null,
                cooldownGroup: params.cooldownGroup ?? null,
                status: 'SENT',
                sentAt: new Date(),
            },
        });

        this.domainEventEmitter.emit({
            type: 'NOTIFICATION_SENT',
            tenantId: params.tenantId,
            contactId: params.contactId,
            occurredAt: new Date(),
            payload: {
                deliveryId: delivery.id,
                channel: params.channel,
                templateKey: params.templateKey,
            },
            source: 'SYSTEM',
        });

        return { id: delivery.id };
    }

    async markDelivered(id: string): Promise<void> {
        const delivery = await this.prisma.notificationDelivery.update({
            where: { id },
            data: { deliveredAt: new Date(), status: 'DELIVERED' },
        });

        this.domainEventEmitter.emit({
            type: 'NOTIFICATION_DELIVERED',
            tenantId: delivery.tenantId,
            contactId: delivery.contactId ?? undefined,
            occurredAt: new Date(),
            payload: { deliveryId: id },
            source: 'SYSTEM',
        });
    }

    async markRead(id: string): Promise<void> {
        const delivery = await this.prisma.notificationDelivery.update({
            where: { id },
            data: { readAt: new Date(), status: 'READ' },
        });

        this.domainEventEmitter.emit({
            type: 'NOTIFICATION_READ',
            tenantId: delivery.tenantId,
            contactId: delivery.contactId ?? undefined,
            occurredAt: new Date(),
            payload: { deliveryId: id },
            source: 'SYSTEM',
        });
    }
}
