export interface ContactBehaviorSnapshot {
    id: string;
    tenantId: string;
    contactId: string;
    totalAppointments: number;
    completedCount: number;
    cancelledCount: number;
    noShowCount: number;
    rescheduledCount: number;
    confirmedOnTimeCount: number;
    attendanceRate: number;
    noShowRate: number;
    rescheduleRate: number;
    confirmationRate: number;
    reliabilityScore: number;
    avgResponseTimeMinutes: number | null;
    lastVisitAt: Date | null;
    daysSinceLastVisit: number | null;
    isRecurrent: boolean;
    avgDaysBetweenVisits: number | null;
    lifetimeValue: number;
    recentCancellations: Array<{ date: string; reason: string | null }>;
}

export type BehaviorPolicy = 'SMOOTH' | 'STRICT';

export function deriveBehaviorPolicy(score: number): BehaviorPolicy {
    return score >= 0.7 ? 'SMOOTH' : 'STRICT';
}

export interface IBehaviorSnapshotRepository {
    findByContactId(tenantId: string, contactId: string): Promise<ContactBehaviorSnapshot | null>;

    upsert(
        tenantId: string,
        contactId: string,
        data: Partial<Omit<ContactBehaviorSnapshot, 'id' | 'tenantId' | 'contactId'>>,
    ): Promise<ContactBehaviorSnapshot>;
}
