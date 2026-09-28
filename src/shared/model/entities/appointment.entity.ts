import {
    AppointmentStatus,
    type AppointmentStatusType,
    canCancelAppointment,
    canReviewAppointment,
} from '@/shared/model/value-objects/appointment-status.vo';
import { Money } from '@/shared/model/value-objects/money.vo';
import { agendaNow } from '@/shared/utils/agenda-clock';

/** Snapshot de um serviço lançado num agendamento (ver AppointmentItem no schema). */
export interface AppointmentItemSnapshot {
    serviceId: string | null;
    nameSnapshot: string;
    priceSnapshot: number;
    durationSnapshot: number;
    occupiesSchedule: boolean;
    quantity: number;
    position: number;
}

/**
 * Domain entity: Appointment.
 * Rules: only pending/confirmed can be cancelled; only finalized can be reviewed; future dateTime on create; tenantId required.
 */
export class AppointmentEntity {
    private constructor(
        public readonly id: string,
        public readonly tenantId: string,
        public readonly contactId: string,
        public readonly professionalProfileId: string,
        public readonly serviceId: string | null,
        public readonly dateTime: Date,
        public readonly status: AppointmentStatusType,
        public readonly totalPrice: Money | null,
        public readonly paymentMethod: string | null,
        public readonly addressSnapshot: string | null,
        public readonly notes: string | null,
        public readonly cancellationReason: string | null,
        public readonly serviceDurationSnapshot: number | null = null,
        public readonly servicePriceSnapshot: number | null = null,
        public readonly serviceNameSnapshot: string | null = null,
        public readonly professionalNameSnapshot: string | null = null,
        public readonly items: AppointmentItemSnapshot[] = [],
    ) {}

    static create(params: {
        id: string;
        tenantId: string;
        contactId: string;
        professionalProfileId: string;
        serviceId: string | null;
        dateTime: Date;
        status?: AppointmentStatusType;
        totalPrice?: number | null;
        paymentMethod?: string | null;
        addressSnapshot?: string | null;
        notes?: string | null;
        cancellationReason?: string | null;
        serviceNameSnapshot?: string | null;
        serviceDurationSnapshot?: number | null;
        servicePriceSnapshot?: number | null;
        professionalNameSnapshot?: string | null;
        items?: AppointmentItemSnapshot[];
    }): AppointmentEntity {
        if (!params.tenantId) throw new Error('TenantId é obrigatório');
        if (params.dateTime < agendaNow()) {
            throw new Error('Agendamento não pode ser no passado');
        }
        const price = params.totalPrice != null ? Money.create(params.totalPrice) : null;
        return new AppointmentEntity(
            params.id,
            params.tenantId,
            params.contactId,
            params.professionalProfileId,
            params.serviceId,
            params.dateTime,
            params.status ?? AppointmentStatus.pending,
            price,
            params.paymentMethod ?? null,
            params.addressSnapshot ?? null,
            params.notes ?? null,
            params.cancellationReason ?? null,
            params.serviceDurationSnapshot ?? null,
            params.servicePriceSnapshot != null ? params.servicePriceSnapshot : null,
            params.serviceNameSnapshot ?? null,
            params.professionalNameSnapshot ?? null,
            params.items ?? [],
        );
    }

    static fromPersistence(data: {
        id: string;
        tenantId: string;
        contactId: string;
        professionalProfileId: string;
        serviceId: string | null;
        dateTime: Date;
        status: string;
        totalPrice: number | null;
        paymentMethod: string | null;
        addressSnapshot: string | null;
        notes: string | null;
        cancellationReason: string | null;
        serviceDurationSnapshot?: number | null;
        servicePriceSnapshot?: number | null;
        serviceNameSnapshot?: string | null;
        professionalNameSnapshot?: string | null;
    }): AppointmentEntity {
        const status = data.status as AppointmentStatusType;
        const price = data.totalPrice != null ? Money.create(data.totalPrice) : null;
        const priceSnapshot =
            data.servicePriceSnapshot != null ? Number(data.servicePriceSnapshot) : null;
        return new AppointmentEntity(
            data.id,
            data.tenantId,
            data.contactId,
            data.professionalProfileId,
            data.serviceId,
            data.dateTime instanceof Date ? data.dateTime : new Date(data.dateTime),
            status,
            price,
            data.paymentMethod,
            data.addressSnapshot,
            data.notes,
            data.cancellationReason,
            data.serviceDurationSnapshot ?? null,
            priceSnapshot,
            data.serviceNameSnapshot ?? null,
            data.professionalNameSnapshot ?? null,
        );
    }

    /** Only pending or confirmed appointments can be cancelled. */
    canCancel(): boolean {
        return canCancelAppointment(this.status);
    }

    /** Reviews can only be created for finalized appointments. */
    canBeReviewed(): boolean {
        return canReviewAppointment(this.status);
    }

    isPast(): boolean {
        return this.dateTime < agendaNow();
    }
}
