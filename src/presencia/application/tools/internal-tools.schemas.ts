import { z } from 'zod';

export const getMyScheduleArgsSchema = z.object({
    start_date: z.string().optional(),
    end_date: z.string().optional(),
});

export const createAppointmentInternalArgsSchema = z.object({
    contact_id: z.string().min(1),
    service_id: z.string().min(1),
    date_time: z.string().min(1),
    professional_profile_id: z.string().optional(),
    notes: z.string().optional(),
});

export const rescheduleAppointmentInternalArgsSchema = z.object({
    appointment_id: z.string().min(1),
    date_time: z.string().min(1),
});

export const cancelAppointmentInternalArgsSchema = z.object({
    appointment_id: z.string().min(1),
    cancellation_reason: z.string().optional(),
});

export const searchContactsArgsSchema = z.object({
    query: z.string().min(1),
});

export const getContactNextAppointmentArgsSchema = z.object({
    contact_id: z.string().min(1),
});

export const getContactHistoryArgsSchema = z.object({
    contact_id: z.string().min(1),
    limit: z.number().int().positive().default(10),
});

export const listTeamMembersArgsSchema = z.object({});

export const getTenantSummaryArgsSchema = z.object({});
