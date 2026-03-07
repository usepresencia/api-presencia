import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DOMAIN_EVENT_TOPIC, type IDomainEvent } from '../../domain/domain-event.types';

@Injectable()
export class DomainEventEmitterService {
    constructor(private readonly eventEmitter: EventEmitter2) {}

    emit(event: IDomainEvent): void {
        this.eventEmitter.emit(DOMAIN_EVENT_TOPIC, event);
    }

    emitMany(events: IDomainEvent[]): void {
        for (const event of events) {
            this.eventEmitter.emit(DOMAIN_EVENT_TOPIC, event);
        }
    }
}
