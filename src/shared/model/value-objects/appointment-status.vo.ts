/**
 * Value object: appointment status.
 * Rules: only valid transitions (pending -> confirmed -> finalized; or cancelled).
 */
export const AppointmentStatus = {
    pending: 'pending',
    confirmed: 'confirmed',
    finalized: 'finalized',
    cancelled: 'cancelled',
} as const;

export type AppointmentStatusType = (typeof AppointmentStatus)[keyof typeof AppointmentStatus];

const CAN_BE_CANCELLED: AppointmentStatusType[] = [
    AppointmentStatus.pending,
    AppointmentStatus.confirmed,
];
const CAN_BE_REVIEWED: AppointmentStatusType[] = [AppointmentStatus.finalized];

export function canCancelAppointment(status: AppointmentStatusType): boolean {
    return CAN_BE_CANCELLED.includes(status);
}

export function canReviewAppointment(status: AppointmentStatusType): boolean {
    return CAN_BE_REVIEWED.includes(status);
}
