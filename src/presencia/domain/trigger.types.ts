export type TriggerType =
    | 'REMINDER_24H'
    | 'REMINDER_2H'
    | 'ACTIVE_CONFIRMATION'
    | 'POST_VISIT_FEEDBACK'
    | 'POST_VISIT_PRO_SIGNAL'
    | 'REENGAGE_30D'
    | 'FILL_GAP_OFFER'
    | 'RECURRENCE_SUGGEST'
    | 'WELCOME_SEQUENCE';

export type TriggerStatus =
    | 'PENDING'
    | 'RUNNING'
    | 'DONE'
    | 'FAILED'
    | 'CANCELLED'
    | 'SKIPPED'
    | 'SUPPRESSED'
    | 'EXPIRED';

export interface TriggerTask {
    id: string;
    tenantId: string;
    contactId: string | null;
    conversationId: string | null;
    appointmentId: string | null;
    type: TriggerType;
    scheduledFor: Date;
    status: TriggerStatus;
    priority: number;
    payload: Record<string, unknown> | null;
    idempotencyKey: string | null;
    attempts: number;
    maxAttempts: number;
    lastError: string | null;
    causedByEventId: string | null;
    correlationId: string | null;
    createdAt: Date;
    updatedAt: Date;
    executedAt: Date | null;
}

export interface ITriggerTaskRepository {
    create(data: Omit<TriggerTask, 'id' | 'createdAt' | 'updatedAt'>): Promise<TriggerTask>;

    findPendingDue(limit: number): Promise<TriggerTask[]>;

    updateStatus(id: string, status: TriggerStatus, error?: string): Promise<void>;

    cancelByAppointmentId(appointmentId: string): Promise<number>;

    existsByIdempotencyKey(key: string): Promise<boolean>;
}

export interface INotificationDeliveryRepository {
    create(data: {
        tenantId: string;
        contactId?: string;
        userId?: string;
        channel: string;
        templateKey?: string;
        content: string;
        triggerTaskId?: string;
        cooldownGroup?: string;
    }): Promise<{ id: string }>;

    countRecentByCooldownGroup(cooldownGroup: string, withinMinutes: number): Promise<number>;

    countRecentByContact(tenantId: string, contactId: string, withinHours: number): Promise<number>;
}
