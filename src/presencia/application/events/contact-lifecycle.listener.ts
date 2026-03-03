import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { DOMAIN_EVENT_TOPIC, type IDomainEvent } from '../../domain/domain-event.types';
import { DomainEventEmitterService } from './domain-event-emitter.service';

type ContactStage = 'new' | 'engaged' | 'customer' | 'loyal' | 'inactive';

const STAGE_ORDER: Record<ContactStage, number> = {
    new: 0,
    engaged: 1,
    customer: 2,
    loyal: 3,
    inactive: -1,
};

@Injectable()
export class ContactLifecycleListener {
    private readonly logger = new Logger(ContactLifecycleListener.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly eventEmitter: DomainEventEmitterService,
    ) {}

    @OnEvent(DOMAIN_EVENT_TOPIC, { async: true })
    async handle(event: IDomainEvent): Promise<void> {
        if (!event.contactId) return;

        let targetStage: ContactStage | null = null;

        switch (event.type) {
            case 'MESSAGE_INBOUND':
                targetStage = 'engaged';
                break;
            case 'APPOINTMENT_CREATED':
            case 'APPOINTMENT_CONFIRMED':
                targetStage = 'customer';
                break;
            case 'APPOINTMENT_COMPLETED': {
                const finalizedCount = await this.prisma.appointment.count({
                    where: {
                        contactId: event.contactId,
                        status: 'finalized',
                    },
                });
                targetStage = finalizedCount >= 3 ? 'loyal' : 'customer';
                break;
            }
            default:
                return;
        }

        if (!targetStage) return;

        try {
            const contact = await this.prisma.contact.findUnique({
                where: { id: event.contactId },
                select: { id: true, stage: true, tenantId: true },
            });

            if (!contact) return;

            const currentStage = contact.stage as ContactStage;

            if (
                currentStage === 'inactive' ||
                STAGE_ORDER[targetStage] <= STAGE_ORDER[currentStage]
            ) {
                return;
            }

            await this.prisma.contact.update({
                where: { id: contact.id },
                data: { stage: targetStage },
            });

            this.eventEmitter.emit({
                type: 'CONTACT_STAGE_CHANGED',
                tenantId: contact.tenantId,
                contactId: contact.id,
                occurredAt: new Date(),
                payload: { from: currentStage, to: targetStage },
                source: 'SYSTEM',
                correlationId: event.correlationId,
            });
        } catch (error) {
            this.logger.error(
                `Failed to update contact lifecycle for ${event.contactId}: ${error instanceof Error ? error.message : String(error)}`,
            );
        }
    }
}
