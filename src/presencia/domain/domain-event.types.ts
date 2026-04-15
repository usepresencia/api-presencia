export type DomainEventType =
    | 'MESSAGE_INBOUND'
    | 'MESSAGE_OUTBOUND_AI'
    | 'MESSAGE_OUTBOUND_HUMAN'
    | 'APPOINTMENT_CREATED'
    | 'APPOINTMENT_CONFIRMED'
    | 'APPOINTMENT_CANCELLED'
    | 'APPOINTMENT_RESCHEDULED'
    | 'APPOINTMENT_COMPLETED'
    | 'APPOINTMENT_NO_SHOW'
    | 'CONTACT_CREATED'
    | 'CONTACT_STAGE_CHANGED'
    | 'CONTACT_BLOCKED'
    | 'FLOW_COMPLETED'
    | 'FLOW_ABANDONED'
    | 'TRIGGER_FIRED'
    | 'TRIGGER_COMPLETED'
    | 'TRIGGER_FAILED'
    | 'TRIGGER_CANCELLED'
    | 'TRIGGER_SKIPPED'
    | 'TRIGGER_SUPPRESSED'
    | 'TRIGGER_EXPIRED'
    | 'NOTIFICATION_SENT'
    | 'NOTIFICATION_DELIVERED'
    | 'NOTIFICATION_READ'
    | 'ESCALATION_TRIGGERED'
    | 'PROFESSIONAL_SIGNAL'
    /** Sprint 2 #2.9 — token BYOA expirado/inválido (code:190 da Meta API) */
    | 'WHATSAPP_TOKEN_EXPIRED';

export type EventSource = 'WHATSAPP' | 'APP' | 'SYSTEM' | 'PROFESSIONAL' | 'PRESENCIA';

export interface IDomainEvent {
    type: DomainEventType;
    tenantId: string;
    contactId?: string;
    conversationId?: string;
    appointmentId?: string;
    occurredAt: Date;
    payload: Record<string, unknown>;
    source: EventSource;
    correlationId?: string;
    causationId?: string;
}

export const DOMAIN_EVENT_TOPIC = 'domain.event' as const;
