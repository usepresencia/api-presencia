import { Injectable } from '@nestjs/common';
import { AppointmentStatus as PrismaStatus } from '@prisma/client';
import { AppointmentEntity } from '@/shared/model/entities/appointment.entity';
import type { IAppointmentRepository } from '@/shared/model/repositories/appointment.repository.interface';
import type { AppointmentStatusType } from '@/shared/model/value-objects/appointment-status.vo';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { STATUS_MAP } from '@/shared/infrastructure/persistence/appointment-status.mapper';
import { agendaNow } from '@/shared/utils/agenda-clock';

type AppointmentRow = {
    id: string;
    tenantId: string;
    contactId: string;
    professionalProfileId: string;
    serviceId: string | null;
    dateTime: Date;
    status: string;
    totalPrice: unknown;
    paymentMethod: string | null;
    addressSnapshot: string | null;
    notes: string | null;
    cancellationReason: string | null;
    serviceDurationSnapshot?: number | null;
    servicePriceSnapshot?: unknown;
    serviceNameSnapshot?: string | null;
    professionalNameSnapshot?: string | null;
};

@Injectable()
export class AppointmentPrismaRepository implements IAppointmentRepository {
    constructor(private readonly prisma: PrismaService) {}

    /** Busca um agendamento pelo ID garantindo que pertence ao contato. */
    async findById(id: string, contactId: string): Promise<AppointmentEntity | null> {
        const apt = await this.prisma.appointment.findFirst({
            where: { id, contactId },
            include: { professionalProfile: true, service: true },
        });
        if (!apt) return null;
        return this.toEntity(apt as AppointmentRow);
    }

    /** Retorna o próximo agendamento futuro (pending/confirmed) do contato, ordenado por data. */
    async findNextByContactId(contactId: string): Promise<AppointmentEntity | null> {
        const apt = await this.prisma.appointment.findFirst({
            where: {
                contactId,
                status: { in: [PrismaStatus.pending, PrismaStatus.confirmed] },
                dateTime: { gte: agendaNow() },
            },
            orderBy: { dateTime: 'asc' },
            include: { professionalProfile: true, service: true },
        });
        if (!apt) return null;
        return this.toEntity(apt as AppointmentRow);
    }

    /** Lista agendamentos de um contato filtrados por status. */
    async findManyByContactIdAndStatus(
        contactId: string,
        status: AppointmentStatusType,
    ): Promise<AppointmentEntity[]> {
        const list = await this.prisma.appointment.findMany({
            where: { contactId, status: STATUS_MAP[status] },
            orderBy: { dateTime: 'desc' },
            include: { professionalProfile: true, service: true },
        });
        return list.map((a: AppointmentRow) => this.toEntity(a));
    }

    /** Lista agendamentos de um profissional com filtros opcionais de status e intervalo de datas. */
    async findManyByProfessionalProfileId(
        tenantId: string,
        professionalProfileId: string,
        filters?: {
            status?: AppointmentStatusType;
            dateFrom?: Date;
            dateTo?: Date;
        },
    ): Promise<AppointmentEntity[]> {
        if (!tenantId || !professionalProfileId) {
            throw new Error('tenantId e professionalProfileId são obrigatórios para consulta');
        }
        const where: {
            tenantId: string;
            professionalProfileId: string;
            status?: PrismaStatus;
            dateTime?: { gte?: Date; lte?: Date };
        } = { tenantId, professionalProfileId };
        if (filters?.status) where.status = STATUS_MAP[filters.status];
        const dateTime = this.buildDateFilter(filters);
        if (dateTime) where.dateTime = dateTime;
        const list = await this.prisma.appointment.findMany({
            where,
            orderBy: { dateTime: 'desc' },
            include: { professionalProfile: true, service: true, contact: true },
        });
        return list.map((a: AppointmentRow) => this.toEntity(a));
    }

    /** Retorna contagens de agendamentos agrupadas por status para um profissional. */
    async getCountsByProfessionalProfileId(
        tenantId: string,
        professionalProfileId: string,
        filters?: { dateFrom?: Date; dateTo?: Date },
    ): Promise<{ pending: number; confirmed: number; finalized: number; cancelled: number }> {
        if (!tenantId || !professionalProfileId) {
            throw new Error('tenantId e professionalProfileId são obrigatórios para contagem');
        }
        const where: {
            tenantId: string;
            professionalProfileId: string;
            dateTime?: { gte?: Date; lte?: Date };
        } = { tenantId, professionalProfileId };
        const dateTime = this.buildDateFilter(filters);
        if (dateTime) where.dateTime = dateTime;
        const groups = await this.prisma.appointment.groupBy({
            by: ['status'],
            where: {
                ...where,
                status: {
                    in: [
                        PrismaStatus.pending,
                        PrismaStatus.confirmed,
                        PrismaStatus.finalized,
                        PrismaStatus.cancelled,
                    ],
                },
            },
            _count: { id: true },
        });
        const counts = { pending: 0, confirmed: 0, finalized: 0, cancelled: 0 };
        for (const g of groups) {
            if (g.status === PrismaStatus.pending) counts.pending = g._count.id;
            else if (g.status === PrismaStatus.confirmed) counts.confirmed = g._count.id;
            else if (g.status === PrismaStatus.finalized) counts.finalized = g._count.id;
            else if (g.status === PrismaStatus.cancelled) counts.cancelled = g._count.id;
        }
        return counts;
    }

    /** Retorna o próximo agendamento futuro (pending/confirmed) do profissional, ordenado por data. */
    async findNextByProfessionalProfileId(
        tenantId: string,
        professionalProfileId: string,
    ): Promise<AppointmentEntity | null> {
        const apt = await this.prisma.appointment.findFirst({
            where: {
                tenantId,
                professionalProfileId,
                status: { in: [PrismaStatus.pending, PrismaStatus.confirmed] },
                dateTime: { gte: agendaNow() },
            },
            orderBy: { dateTime: 'asc' },
            include: { professionalProfile: true, service: true, contact: true },
        });
        if (!apt) return null;
        return this.toEntity(apt as AppointmentRow);
    }

    /** Busca um agendamento pelo ID garantindo que pertence ao profissional e ao tenant. */
    async findByIdAndProfessionalProfileId(
        id: string,
        tenantId: string,
        professionalProfileId: string,
    ): Promise<AppointmentEntity | null> {
        const apt = await this.prisma.appointment.findFirst({
            where: { id, tenantId, professionalProfileId },
            include: { professionalProfile: true, service: true, contact: true },
        });
        if (!apt) return null;
        return this.toEntity(apt as AppointmentRow);
    }

    /** Persiste um novo agendamento e retorna o ID gerado. */
    async save(entity: AppointmentEntity): Promise<string> {
        const created = await this.prisma.appointment.create({
            data: {
                tenantId: entity.tenantId,
                contactId: entity.contactId,
                professionalProfileId: entity.professionalProfileId,
                serviceId: entity.serviceId,
                dateTime: entity.dateTime,
                status: STATUS_MAP[entity.status],
                totalPrice: entity.totalPrice?.getValue() ?? undefined,
                paymentMethod: entity.paymentMethod as 'on_site' | 'pix' | 'card' | undefined,
                addressSnapshot: entity.addressSnapshot ?? undefined,
                notes: entity.notes ?? undefined,
                serviceNameSnapshot: entity.serviceNameSnapshot ?? undefined,
                serviceDurationSnapshot: entity.serviceDurationSnapshot ?? undefined,
                servicePriceSnapshot: entity.servicePriceSnapshot ?? undefined,
                professionalNameSnapshot: entity.professionalNameSnapshot ?? undefined,
                ...(entity.items.length > 0
                    ? {
                          items: {
                              create: entity.items.map(item => ({
                                  serviceId: item.serviceId,
                                  nameSnapshot: item.nameSnapshot,
                                  priceSnapshot: item.priceSnapshot,
                                  durationSnapshot: item.durationSnapshot,
                                  occupiesSchedule: item.occupiesSchedule,
                                  quantity: item.quantity,
                                  position: item.position,
                              })),
                          },
                      }
                    : {}),
            },
        });
        return created.id;
    }

    /** Atualiza a data/hora de um agendamento. */
    async updateDateTime(id: string, dateTime: Date): Promise<void> {
        await this.prisma.appointment.update({
            where: { id },
            data: { dateTime },
        });
    }

    /** Atualiza o status de um agendamento, opcionalmente registrando o motivo de cancelamento. */
    async updateStatus(
        id: string,
        status: AppointmentStatusType,
        cancellationReason?: string | null,
    ): Promise<void> {
        await this.prisma.appointment.update({
            where: { id },
            data: {
                status: STATUS_MAP[status],
                cancellationReason: cancellationReason ?? undefined,
            },
        });
    }

    private buildDateFilter(filters?: {
        dateFrom?: Date;
        dateTo?: Date;
    }): { gte?: Date; lte?: Date } | undefined {
        if (!filters?.dateFrom && !filters?.dateTo) return undefined;
        const dateTime: { gte?: Date; lte?: Date } = {};
        if (filters.dateFrom) dateTime.gte = filters.dateFrom;
        if (filters.dateTo) dateTime.lte = filters.dateTo;
        return dateTime;
    }

    private toEntity(a: AppointmentRow): AppointmentEntity {
        return AppointmentEntity.fromPersistence({
            id: a.id,
            tenantId: a.tenantId,
            contactId: a.contactId,
            professionalProfileId: a.professionalProfileId,
            serviceId: a.serviceId,
            dateTime: a.dateTime,
            status: a.status,
            totalPrice: a.totalPrice != null ? Number(a.totalPrice) : null,
            paymentMethod: a.paymentMethod,
            addressSnapshot: a.addressSnapshot,
            notes: a.notes,
            cancellationReason: a.cancellationReason,
            serviceDurationSnapshot: a.serviceDurationSnapshot ?? null,
            servicePriceSnapshot:
                a.servicePriceSnapshot != null ? Number(a.servicePriceSnapshot) : null,
            serviceNameSnapshot: a.serviceNameSnapshot ?? null,
            professionalNameSnapshot: a.professionalNameSnapshot ?? null,
        });
    }
}
