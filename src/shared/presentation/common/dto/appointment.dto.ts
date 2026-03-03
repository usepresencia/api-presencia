import type { AppointmentStatus } from '@prisma/client';

/**
 * Preview of an appointment (e.g. next appointment).
 */
export interface AppointmentPreviewDto {
    id: string;
    professionalName: string;
    dateTime: string;
    serviceName: string;
    status: AppointmentStatus;
}

/**
 * Professional summary inside appointment details.
 */
export interface AppointmentProfessionalDto {
    id: string;
    name: string;
    photoUrl: string | null;
    rating: number;
    reviewCount: number;
    role: string | null;
    isSponsor: boolean;
    isHomeService: boolean;
    isInPerson: boolean;
    isFavorite: boolean;
    badgeText: string | null;
}

/**
 * Full appointment details.
 */
export interface AppointmentDetailsDto {
    id: string;
    dateTime: string;
    serviceName: string;
    serviceId: string | null;
    status: AppointmentStatus;
    professional: AppointmentProfessionalDto;
    price: number | null;
    paymentMethod: string | null;
    addressSnapshot: string | null;
    notes: string | null;
}

/**
 * Card item for appointment lists.
 */
export interface AppointmentCardItemDto {
    id: string;
    serviceName: string;
    professionalName: string;
    professionalPhotoUrl: string | null;
    dateTime: string;
    status: AppointmentStatus;
    cancellationReason: string | null;
    addressSnapshot: string | null;
    notes: string | null;
    price: number | null;
    paymentMethod: string | null;
}
