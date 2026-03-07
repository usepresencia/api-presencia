import type { AppointmentEntity } from '@/shared/model/entities/appointment.entity';
import type { AppointmentStatusType } from '@/shared/model/value-objects/appointment-status.vo';

/**
 * Appointment repository contract (Model / Domain).
 * Infrastructure implementation uses Prisma.
 */
export interface IAppointmentRepository {
    findById(id: string, contactId: string): Promise<AppointmentEntity | null>;

    findNextByContactId(contactId: string): Promise<AppointmentEntity | null>;

    findManyByContactIdAndStatus(
        contactId: string,
        status: AppointmentStatusType,
    ): Promise<AppointmentEntity[]>;

    findManyByProfessionalProfileId(
        tenantId: string,
        professionalProfileId: string,
        filters?: {
            status?: AppointmentStatusType;
            dateFrom?: Date;
            dateTo?: Date;
        },
    ): Promise<AppointmentEntity[]>;

    getCountsByProfessionalProfileId(
        tenantId: string,
        professionalProfileId: string,
        filters?: { dateFrom?: Date; dateTo?: Date },
    ): Promise<{ pending: number; confirmed: number; finalized: number; cancelled: number }>;

    findNextByProfessionalProfileId(
        tenantId: string,
        professionalProfileId: string,
    ): Promise<AppointmentEntity | null>;

    findByIdAndProfessionalProfileId(
        id: string,
        tenantId: string,
        professionalProfileId: string,
    ): Promise<AppointmentEntity | null>;

    save(entity: AppointmentEntity): Promise<string>;

    updateStatus(
        id: string,
        status: AppointmentStatusType,
        cancellationReason?: string | null,
    ): Promise<void>;

    updateDateTime(id: string, dateTime: Date): Promise<void>;
}
