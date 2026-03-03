import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { DOMAIN_EVENT_TOPIC, type IDomainEvent } from '../../domain/domain-event.types';

@Injectable()
export class DomainEventPersistenceListener {
    private readonly logger = new Logger(DomainEventPersistenceListener.name);

    constructor(private readonly prisma: PrismaService) {}

    @OnEvent(DOMAIN_EVENT_TOPIC, { async: true })
    async handle(event: IDomainEvent): Promise<void> {
        try {
            await this.prisma.domainEvent.create({
                data: {
                    tenantId: event.tenantId,
                    contactId: event.contactId ?? null,
                    conversationId: event.conversationId ?? null,
                    appointmentId: event.appointmentId ?? null,
                    type: event.type,
                    occurredAt: event.occurredAt,
                    payload: event.payload as object,
                    source: event.source,
                    correlationId: event.correlationId ?? null,
                    causationId: event.causationId ?? null,
                },
            });
        } catch (error) {
            this.logger.error(
                `Failed to persist domain event ${event.type}: ${error instanceof Error ? error.message : String(error)}`,
            );
        }
    }
}
