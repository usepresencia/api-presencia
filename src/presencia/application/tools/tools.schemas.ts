import { z } from 'zod';

export const listServicesArgsSchema = z.object({
    tenantId: z.string().min(1),
});

export const getAvailableSlotsArgsSchema = z.object({
    tenantId: z.string().min(1),
    professionalProfileId: z.string().min(1),
    date: z.string().min(1),
    serviceId: z.string().optional(),
});

export const getProfessionalProfileArgsSchema = z.object({
    tenantId: z.string().min(1),
    professionalProfileId: z.string().min(1),
});

export const listAppointmentsArgsSchema = z.object({
    tenantId: z.string().min(1),
    contactId: z.string().min(1),
});

export const createAppointmentArgsSchema = z.object({
    tenantId: z.string().min(1),
    contactId: z.string().min(1),
    professionalProfileId: z.string().min(1),
    serviceId: z.string().optional(),
    dateTime: z.string().min(1),
    notes: z.string().optional(),
});

export const confirmAppointmentArgsSchema = z.object({
    appointmentId: z.string().min(1),
});

export const cancelAppointmentArgsSchema = z.object({
    appointmentId: z.string().min(1),
    cancellationReason: z.string().optional(),
});

export const rescheduleAppointmentArgsSchema = z.object({
    appointmentId: z.string().min(1),
    dateTime: z.string().min(1),
});

export const getNextAppointmentArgsSchema = z.object({
    contactId: z.string().min(1),
});

export const submitReviewArgsSchema = z.object({
    appointmentId: z.string().min(1),
    contactId: z.string().min(1),
    rating: z.number().min(1).max(5),
    comment: z.string().optional(),
});

export const updateContactNameArgsSchema = z.object({
    name: z.string().min(1),
});

export const replyToMessageArgsSchema = z.object({
    messageIndex: z.number().int().positive(),
    content: z.string().min(1),
});

export const addOrderItemArgsSchema = z.object({
    serviceId: z.string().min(1),
    quantity: z.number().int().min(1).optional(),
});

export const removeOrderItemArgsSchema = z.object({
    serviceId: z.string().min(1),
});

export const setOrderDetailsArgsSchema = z.object({
    dateTime: z.string().min(1).optional(),
    address: z.string().min(1).optional(),
    notes: z.string().optional(),
    professionalProfileId: z.string().min(1).optional(),
});

export const submitOrderArgsSchema = z.object({});

export const TOOL_ARG_SCHEMAS: Record<string, ReturnType<typeof z.object>> = {
    list_services: listServicesArgsSchema,
    get_available_slots: getAvailableSlotsArgsSchema,
    get_professional_profile: getProfessionalProfileArgsSchema,
    list_appointments: listAppointmentsArgsSchema,
    create_appointment: createAppointmentArgsSchema,
    confirm_appointment: confirmAppointmentArgsSchema,
    cancel_appointment: cancelAppointmentArgsSchema,
    reschedule_appointment: rescheduleAppointmentArgsSchema,
    get_next_appointment: getNextAppointmentArgsSchema,
    submit_review: submitReviewArgsSchema,
    update_contact_name: updateContactNameArgsSchema,
    add_order_item: addOrderItemArgsSchema,
    remove_order_item: removeOrderItemArgsSchema,
    set_order_details: setOrderDetailsArgsSchema,
    submit_order: submitOrderArgsSchema,
};
