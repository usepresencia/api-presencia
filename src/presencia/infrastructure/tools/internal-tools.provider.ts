import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import {
    getMyScheduleArgsSchema,
    createAppointmentInternalArgsSchema,
    rescheduleAppointmentInternalArgsSchema,
    cancelAppointmentInternalArgsSchema,
    searchContactsArgsSchema,
    getContactNextAppointmentArgsSchema,
    getContactHistoryArgsSchema,
} from '../../application/tools/internal-tools.schemas';

@Injectable()
export class InternalToolsProvider {
    constructor(private readonly prisma: PrismaService) {}

    async getMySchedule(
        tenantId: string,
        professionalProfileId: string,
        rawArgs: unknown,
    ): Promise<unknown> {
        const args = getMyScheduleArgsSchema.parse(rawArgs);
        const today = new Date().toISOString().split('T')[0];
        const startDate = new Date(`${args.start_date ?? today}T00:00:00`);
        const endDate = new Date(`${args.end_date ?? args.start_date ?? today}T23:59:59`);

        return this.prisma.appointment.findMany({
            where: {
                tenantId,
                professionalProfileId,
                dateTime: { gte: startDate, lte: endDate },
            },
            include: {
                contact: { select: { name: true, phoneE164: true } },
                service: { select: { name: true } },
            },
            orderBy: { dateTime: 'asc' },
        });
    }

    async createAppointmentInternal(
        tenantId: string,
        authenticatedProfessionalProfileId: string,
        rawArgs: unknown,
    ): Promise<unknown> {
        const args = createAppointmentInternalArgsSchema.parse(rawArgs);
        return this.prisma.appointment.create({
            data: {
                tenantId,
                contactId: args.contact_id,
                serviceId: args.service_id,
                professionalProfileId:
                    args.professional_profile_id ?? authenticatedProfessionalProfileId,
                dateTime: new Date(args.date_time),
                notes: args.notes ?? null,
                status: 'pending',
            },
        });
    }

    async rescheduleAppointment(tenantId: string, rawArgs: unknown): Promise<unknown> {
        const args = rescheduleAppointmentInternalArgsSchema.parse(rawArgs);
        // Two-step: verify ownership before updating to ensure tenant isolation.
        const existing = await this.prisma.appointment.findFirst({
            where: { id: args.appointment_id, tenantId },
        });
        if (!existing) {
            return { error: 'Appointment not found or access denied' };
        }
        return this.prisma.appointment.update({
            where: { id: args.appointment_id },
            data: { dateTime: new Date(args.date_time) },
        });
    }

    async cancelAppointment(tenantId: string, rawArgs: unknown): Promise<unknown> {
        const args = cancelAppointmentInternalArgsSchema.parse(rawArgs);
        // Two-step: verify ownership before updating to ensure tenant isolation.
        const existing = await this.prisma.appointment.findFirst({
            where: { id: args.appointment_id, tenantId },
        });
        if (!existing) {
            return { error: 'Appointment not found or access denied' };
        }
        return this.prisma.appointment.update({
            where: { id: args.appointment_id },
            data: {
                status: 'cancelled',
                ...(args.cancellation_reason && {
                    cancellationReason: args.cancellation_reason,
                }),
            },
        });
    }

    async searchContacts(tenantId: string, rawArgs: unknown): Promise<unknown> {
        const args = searchContactsArgsSchema.parse(rawArgs);
        return this.prisma.contact.findMany({
            where: {
                tenantId,
                deletedAt: null,
                OR: [
                    { name: { contains: args.query, mode: 'insensitive' } },
                    { phoneE164: { contains: args.query } },
                ],
            },
            select: { id: true, name: true, phoneE164: true, email: true },
            take: 20,
        });
    }

    async getContactNextAppointment(tenantId: string, rawArgs: unknown): Promise<unknown> {
        const args = getContactNextAppointmentArgsSchema.parse(rawArgs);
        return this.prisma.appointment.findFirst({
            where: {
                tenantId,
                contactId: args.contact_id,
                dateTime: { gte: new Date() },
                status: { in: ['pending', 'confirmed'] },
            },
            include: {
                service: { select: { name: true } },
                professionalProfile: { select: { displayName: true } },
            },
            orderBy: { dateTime: 'asc' },
        });
    }

    async getContactHistory(tenantId: string, rawArgs: unknown): Promise<unknown> {
        const args = getContactHistoryArgsSchema.parse(rawArgs);
        return this.prisma.appointment.findMany({
            where: { tenantId, contactId: args.contact_id, dateTime: { lt: new Date() } },
            include: { service: { select: { name: true } } },
            orderBy: { dateTime: 'desc' },
            take: args.limit,
        });
    }

    async listTeamMembers(tenantId: string): Promise<unknown> {
        const members = await this.prisma.professionalProfile.findMany({
            where: { tenantId },
            select: { id: true, displayName: true },
            orderBy: { displayName: 'asc' },
        });
        return members.map(m => ({ id: m.id, name: m.displayName }));
    }

    async getTenantSummary(tenantId: string): Promise<unknown> {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const tomorrow = new Date(today);
        tomorrow.setDate(tomorrow.getDate() + 1);

        const [total, confirmed, pending, cancelled] = await Promise.all([
            this.prisma.appointment.count({
                where: { tenantId, dateTime: { gte: today, lt: tomorrow } },
            }),
            this.prisma.appointment.count({
                where: { tenantId, status: 'confirmed', dateTime: { gte: today, lt: tomorrow } },
            }),
            this.prisma.appointment.count({
                where: { tenantId, status: 'pending', dateTime: { gte: today, lt: tomorrow } },
            }),
            this.prisma.appointment.count({
                where: { tenantId, status: 'cancelled', dateTime: { gte: today, lt: tomorrow } },
            }),
        ]);

        return {
            date: today.toISOString().split('T')[0],
            total,
            confirmed,
            pending,
            cancelled,
        };
    }
}
