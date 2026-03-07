import { AppointmentStatus as PrismaStatus } from '@prisma/client';
import {
    AppointmentStatus,
    type AppointmentStatusType,
} from '@/shared/model/value-objects/appointment-status.vo';

export const STATUS_MAP: Record<AppointmentStatusType, PrismaStatus> = {
    [AppointmentStatus.pending]: PrismaStatus.pending,
    [AppointmentStatus.confirmed]: PrismaStatus.confirmed,
    [AppointmentStatus.finalized]: PrismaStatus.finalized,
    [AppointmentStatus.cancelled]: PrismaStatus.cancelled,
};

export function toPrismaStatus(vo: AppointmentStatusType): PrismaStatus {
    return STATUS_MAP[vo];
}

export function fromPrismaStatus(prisma: PrismaStatus): AppointmentStatusType {
    switch (prisma) {
        case PrismaStatus.pending:
            return AppointmentStatus.pending;
        case PrismaStatus.confirmed:
            return AppointmentStatus.confirmed;
        case PrismaStatus.finalized:
            return AppointmentStatus.finalized;
        case PrismaStatus.cancelled:
            return AppointmentStatus.cancelled;
        default:
            return AppointmentStatus.pending;
    }
}
