import {
    BadRequestException,
    ConflictException,
    Inject,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { AppointmentStatus as PrismaStatus, ContactStage } from '@prisma/client';
import { AppointmentStatus } from '@/shared/model/value-objects/appointment-status.vo';
import type { IAppointmentRepository } from '@/shared/model/repositories/appointment.repository.interface';
import type { IServiceRepository } from '@/shared/model/repositories/service.repository.interface';
import {
    APPOINTMENT_REPOSITORY,
    SERVICE_REPOSITORY,
} from '@/shared/infrastructure/persistence/agenda-persistence.module';
import {
    fromPrismaStatus,
    toPrismaStatus,
} from '@/shared/infrastructure/persistence/appointment-status.mapper';
import { AvailabilitySlotsService } from '@/shared/application/availability/availability-slots.service';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { AppointmentEntity } from '@/shared/model/entities/appointment.entity';
import type { CreateProfessionalAppointmentDto } from '@/professional/presentation/dto/create-appointment.dto';
import { ProfessionalContactsService } from '@/professional/application/contacts/contacts.service';
import { AppointmentNotificationService } from '@/shared/application/notifications/appointment-notification.service';
import { DomainEventEmitterService } from '@/presencia/application/events/domain-event-emitter.service';

export interface ProfessionalAppointmentCardDto {
    id: string;
    dateTime: string;
    serviceName: string;
    clientName: string;
    status: PrismaStatus;
    cancellationReason: string | null;
    addressSnapshot: string | null;
    notes: string | null;
    price: number | null;
    priceCents: number | null;
}

export interface ProfessionalAppointmentDetailsDto {
    id: string;
    dateTime: string;
    serviceName: string;
    serviceId: string | null;
    status: PrismaStatus;
    clientName: string;
    contactId: string;
    contactStage: ContactStage | null;
    price: number | null;
    addressSnapshot: string | null;
    notes: string | null;
    cancellationReason: string | null;
}

export interface ProfessionalAppointmentNextDto {
    id: string;
    dateTime: string;
    serviceName: string;
    clientName: string;
    status: PrismaStatus;
}

export interface ProfessionalAppointmentStatsItemDto {
    id: string;
    professionalProfileId: string;
    serviceId: string | null;
    dateTime: string;
    notes: string | null;
    status: PrismaStatus;
    serviceName: string | null;
    contactName: string | null;
    priceCents: number | null;
}

export interface ProfessionalAppointmentStatsDto {
    pending: number;
    confirmed: number;
    finalized: number;
    cancelled: number;
    /** Soma das janelas de disponibilidade no período (horas). */
    availableHours?: number;
    /** Soma das durações dos agendamentos no período (horas). */
    occupiedHours?: number;
    /** Horas ainda disponíveis no período: availableHours - occupiedHours (>= 0). */
    remainingHours?: number;
    estimatedRevenueCents?: number;
    upcomingAppointments?: ProfessionalAppointmentStatsItemDto[];
    recentAppointments?: ProfessionalAppointmentStatsItemDto[];
}

export interface AutomationActivityEventDto {
    id?: string;
    occurredAt: string;
    description: string;
}

export interface PendingClientReviewItemDto {
    appointmentId: string;
    serviceName: string;
    date: string;
    clientName: string;
}

const STATS_ARRAY_MAX = 5;
const DEFAULT_SERVICE_DURATION_MINUTES = 30;

const AUTOMATION_ACTIVITY_MAX = 5;

@Injectable()
export class ProfessionalAppointmentsService {
    constructor(
        @Inject(APPOINTMENT_REPOSITORY)
        private readonly appointmentRepo: IAppointmentRepository,
        @Inject(SERVICE_REPOSITORY)
        private readonly serviceRepo: IServiceRepository,
        private readonly availabilitySlotsService: AvailabilitySlotsService,
        private readonly contactsService: ProfessionalContactsService,
        private readonly prisma: PrismaService,
        private readonly appointmentNotifications: AppointmentNotificationService,
        private readonly domainEvents: DomainEventEmitterService,
    ) {}

    /**
     * Creates an appointment for a contact (manual booking by the professional).
     */
    async create(
        tenantId: string,
        professionalProfileId: string,
        dto: CreateProfessionalAppointmentDto,
    ): Promise<{ id: string }> {
        const contact = await this.contactsService.findById(tenantId, dto.contactId);
        if (!contact) {
            throw new NotFoundException('Contato não encontrado');
        }

        const service = await this.serviceRepo.findByIdAndProfessionalId(
            dto.serviceId,
            professionalProfileId,
        );
        if (!service) {
            throw new BadRequestException('Serviço não encontrado para o profissional');
        }

        const dateTime = new Date(dto.dateTime);
        if (dateTime.getTime() < Date.now()) {
            throw new BadRequestException('Agendamento não pode ser no passado');
        }

        const dateStr = dto.dateTime.slice(0, 10);
        const dayStart = new Date(dateStr + 'T00:00:00');
        const dayEnd = new Date(dateStr + 'T23:59:59.999');
        const sameDayAppointments = await this.appointmentRepo.findManyByProfessionalProfileId(
            tenantId,
            professionalProfileId,
            { dateFrom: dayStart, dateTo: dayEnd },
        );
        const newStartMs = dateTime.getTime();
        const newDurationMs = service.durationMinutes * 60 * 1000;
        const newEndMs = newStartMs + newDurationMs;
        const hasOverlap = sameDayAppointments.some(apt => {
            if (apt.status === AppointmentStatus.cancelled) return false;
            const existingStartMs = apt.dateTime.getTime();
            const existingDurationMin =
                apt.serviceDurationSnapshot ?? DEFAULT_SERVICE_DURATION_MINUTES;
            const existingEndMs = existingStartMs + existingDurationMin * 60 * 1000;
            return newStartMs < existingEndMs && existingStartMs < newEndMs;
        });
        if (hasOverlap) {
            throw new ConflictException('Horário já ocupado. Escolha outro horário.');
        }

        const totalPrice = dto.price ?? service.getPriceValue();
        const entity = AppointmentEntity.create({
            id: `temp-${Date.now()}`,
            tenantId,
            contactId: dto.contactId,
            professionalProfileId,
            serviceId: dto.serviceId,
            dateTime,
            status: AppointmentStatus.confirmed,
            totalPrice,
            addressSnapshot: dto.addressSnapshot ?? null,
            notes: dto.notes ?? null,
        });

        try {
            const id = await this.appointmentRepo.save(entity);
            this.domainEvents.emit({
                type: 'APPOINTMENT_CREATED',
                tenantId,
                contactId: dto.contactId,
                appointmentId: id,
                occurredAt: new Date(),
                payload: { dateTime: dateTime.toISOString() },
                source: 'PROFESSIONAL',
            });
            return { id };
        } catch (err: unknown) {
            const code =
                err && typeof err === 'object' && 'code' in err
                    ? (err as { code: string }).code
                    : '';
            if (code === 'P2002') {
                throw new ConflictException('Horário já ocupado. Escolha outro horário.');
            }
            throw err;
        }
    }

    async listMyAppointments(
        tenantId: string,
        professionalProfileId: string,
        filters: { status?: PrismaStatus; dateFrom?: Date; dateTo?: Date },
    ): Promise<ProfessionalAppointmentCardDto[]> {
        const statusVo = filters.status ? fromPrismaStatus(filters.status) : undefined;
        const list = await this.appointmentRepo.findManyByProfessionalProfileId(
            tenantId,
            professionalProfileId,
            {
                status: statusVo,
                dateFrom: filters.dateFrom,
                dateTo: filters.dateTo,
            },
        );
        const contactIds = [...new Set(list.map(a => a.contactId))];
        const serviceIds = [...new Set(list.map(a => a.serviceId).filter(Boolean))] as string[];
        const contacts =
            contactIds.length > 0
                ? await this.prisma.contact.findMany({
                      where: { id: { in: contactIds }, deletedAt: null },
                      select: { id: true, name: true },
                  })
                : [];
        const contactMap = new Map(
            contacts.map(c => [c.id, c.name ?? 'Cliente']) as Iterable<readonly [string, string]>,
        );
        const serviceMap = new Map<string, string>();
        for (const id of serviceIds) {
            const s = await this.serviceRepo.findById(id);
            serviceMap.set(id, s?.name ?? 'Serviço');
        }
        return list.map(a => {
            const priceValue =
                a.totalPrice != null ? a.totalPrice.getValue() : (a.servicePriceSnapshot ?? null);
            const priceCentsValue =
                a.totalPrice != null
                    ? Math.round(a.totalPrice.getValue() * 100)
                    : a.servicePriceSnapshot != null
                      ? Math.round(a.servicePriceSnapshot * 100)
                      : null;
            return {
                id: a.id,
                dateTime: a.dateTime.toISOString(),
                serviceName: a.serviceId ? (serviceMap.get(a.serviceId) ?? 'Serviço') : 'Serviço',
                clientName: contactMap.get(a.contactId) ?? 'Cliente',
                status: toPrismaStatus(a.status),
                cancellationReason: a.cancellationReason,
                addressSnapshot: a.addressSnapshot,
                notes: a.notes,
                price: priceValue,
                priceCents: priceCentsValue,
            };
        });
    }

    async getMyAppointmentStats(
        tenantId: string,
        professionalProfileId: string,
        dateFrom?: Date,
        dateTo?: Date,
    ): Promise<ProfessionalAppointmentStatsDto> {
        const counts = await this.appointmentRepo.getCountsByProfessionalProfileId(
            tenantId,
            professionalProfileId,
            { dateFrom, dateTo },
        );
        const result: ProfessionalAppointmentStatsDto = {
            pending: counts.pending,
            confirmed: counts.confirmed,
            finalized: counts.finalized,
            cancelled: counts.cancelled,
        };

        const hasPeriod = dateFrom != null && dateTo != null;
        const now = new Date();

        if (hasPeriod) {
            result.availableHours = await this.availabilitySlotsService.getTotalHoursInRange(
                tenantId,
                professionalProfileId,
                dateFrom,
                dateTo,
            );
        }

        const listForPeriod = hasPeriod
            ? await this.appointmentRepo.findManyByProfessionalProfileId(
                  tenantId,
                  professionalProfileId,
                  { dateFrom, dateTo },
              )
            : await this.appointmentRepo.findManyByProfessionalProfileId(
                  tenantId,
                  professionalProfileId,
              );

        const contactIds = [...new Set(listForPeriod.map(a => a.contactId))];
        const serviceIds = [
            ...new Set(listForPeriod.map(a => a.serviceId).filter(Boolean)),
        ] as string[];
        const contacts =
            contactIds.length > 0
                ? await this.prisma.contact.findMany({
                      where: { id: { in: contactIds }, deletedAt: null },
                      select: { id: true, name: true },
                  })
                : [];
        const contactMap = new Map(
            contacts.map(c => [c.id, c.name ?? 'Cliente']) as Iterable<readonly [string, string]>,
        );
        const serviceMap = new Map<string, string>();
        for (const id of serviceIds) {
            const s = await this.serviceRepo.findById(id);
            serviceMap.set(id, s?.name ?? 'Serviço');
        }

        const toItem = (a: (typeof listForPeriod)[0]): ProfessionalAppointmentStatsItemDto => ({
            id: a.id,
            professionalProfileId: a.professionalProfileId,
            serviceId: a.serviceId,
            dateTime: a.dateTime.toISOString(),
            notes: a.notes,
            status: toPrismaStatus(a.status),
            serviceName: a.serviceId ? (serviceMap.get(a.serviceId) ?? null) : null,
            contactName: contactMap.get(a.contactId) ?? null,
            priceCents:
                a.totalPrice != null
                    ? Math.round(a.totalPrice.getValue() * 100)
                    : a.servicePriceSnapshot != null
                      ? Math.round(a.servicePriceSnapshot * 100)
                      : null,
        });

        if (hasPeriod) {
            const forRevenueAndOccupied = listForPeriod.filter(
                a =>
                    a.status !== AppointmentStatus.cancelled &&
                    (a.status === AppointmentStatus.pending ||
                        a.status === AppointmentStatus.confirmed ||
                        a.status === AppointmentStatus.finalized),
            );
            let occupiedHours = 0;
            let estimatedRevenueCents = 0;
            for (const a of forRevenueAndOccupied) {
                const durationMinutes =
                    a.serviceDurationSnapshot ?? DEFAULT_SERVICE_DURATION_MINUTES;
                occupiedHours += durationMinutes / 60;
                const price =
                    a.totalPrice != null ? a.totalPrice.getValue() : (a.servicePriceSnapshot ?? 0);
                estimatedRevenueCents += Math.round(price * 100);
            }
            result.occupiedHours = occupiedHours;
            result.remainingHours = Math.max(0, (result.availableHours ?? 0) - occupiedHours);
            result.estimatedRevenueCents = estimatedRevenueCents;

            const upcoming = listForPeriod
                .filter(
                    a =>
                        (a.status === AppointmentStatus.pending ||
                            a.status === AppointmentStatus.confirmed) &&
                        a.dateTime.getTime() >= now.getTime(),
                )
                .sort((x, y) => x.dateTime.getTime() - y.dateTime.getTime())
                .slice(0, STATS_ARRAY_MAX)
                .map(toItem);
            result.upcomingAppointments = upcoming;

            const recent = listForPeriod
                .filter(
                    a =>
                        a.status === AppointmentStatus.finalized ||
                        a.status === AppointmentStatus.cancelled,
                )
                .sort((x, y) => y.dateTime.getTime() - x.dateTime.getTime())
                .slice(0, STATS_ARRAY_MAX)
                .map(toItem);
            result.recentAppointments = recent;
        } else {
            const recent = listForPeriod
                .filter(
                    a =>
                        a.status === AppointmentStatus.finalized ||
                        a.status === AppointmentStatus.cancelled,
                )
                .sort((x, y) => y.dateTime.getTime() - x.dateTime.getTime())
                .slice(0, STATS_ARRAY_MAX)
                .map(toItem);
            result.recentAppointments = recent;
        }

        return result;
    }

    /**
     * Próximos agendamentos a partir de hoje (pending/confirmed), ordenados por data asc, limitados a limit.
     */
    async getUpcomingAppointments(
        tenantId: string,
        professionalProfileId: string,
        limit = STATS_ARRAY_MAX,
    ): Promise<ProfessionalAppointmentStatsItemDto[]> {
        const now = new Date();
        const startOfToday = new Date(now);
        startOfToday.setHours(0, 0, 0, 0);
        const endOfNextMonth = new Date(now.getFullYear(), now.getMonth() + 2, 0, 23, 59, 59, 999);

        const list = await this.appointmentRepo.findManyByProfessionalProfileId(
            tenantId,
            professionalProfileId,
            { dateFrom: startOfToday, dateTo: endOfNextMonth },
        );

        const contactIds = [...new Set(list.map(a => a.contactId))];
        const serviceIds = [...new Set(list.map(a => a.serviceId).filter(Boolean))] as string[];
        const contacts =
            contactIds.length > 0
                ? await this.prisma.contact.findMany({
                      where: { id: { in: contactIds }, deletedAt: null },
                      select: { id: true, name: true },
                  })
                : [];
        const contactMap = new Map(
            contacts.map(c => [c.id, c.name ?? 'Cliente']) as Iterable<readonly [string, string]>,
        );
        const serviceMap = new Map<string, string>();
        for (const id of serviceIds) {
            const s = await this.serviceRepo.findById(id);
            serviceMap.set(id, s?.name ?? 'Serviço');
        }

        const toItem = (a: (typeof list)[0]): ProfessionalAppointmentStatsItemDto => ({
            id: a.id,
            professionalProfileId: a.professionalProfileId,
            serviceId: a.serviceId,
            dateTime: a.dateTime.toISOString(),
            notes: a.notes,
            status: toPrismaStatus(a.status),
            serviceName: a.serviceId ? (serviceMap.get(a.serviceId) ?? null) : null,
            contactName: contactMap.get(a.contactId) ?? null,
            priceCents:
                a.totalPrice != null
                    ? Math.round(a.totalPrice.getValue() * 100)
                    : a.servicePriceSnapshot != null
                      ? Math.round(a.servicePriceSnapshot * 100)
                      : null,
        });

        return list
            .filter(
                a =>
                    (a.status === AppointmentStatus.pending ||
                        a.status === AppointmentStatus.confirmed) &&
                    a.dateTime.getTime() >= now.getTime(),
            )
            .sort((x, y) => x.dateTime.getTime() - y.dateTime.getTime())
            .slice(0, limit)
            .map(toItem);
    }

    /**
     * Atendimentos recentes: finalized/cancelled ou pending/confirmed com data/hora já passada (para trás a partir de hoje), limitados a limit.
     */
    async getRecentAppointments(
        tenantId: string,
        professionalProfileId: string,
        limit = STATS_ARRAY_MAX,
    ): Promise<ProfessionalAppointmentStatsItemDto[]> {
        const now = new Date();
        const startOfDaysAgo30 = new Date(now);
        startOfDaysAgo30.setDate(startOfDaysAgo30.getDate() - 30);
        startOfDaysAgo30.setHours(0, 0, 0, 0);

        const list = await this.appointmentRepo.findManyByProfessionalProfileId(
            tenantId,
            professionalProfileId,
            { dateFrom: startOfDaysAgo30, dateTo: now },
        );

        const contactIds = [...new Set(list.map(a => a.contactId))];
        const serviceIds = [...new Set(list.map(a => a.serviceId).filter(Boolean))] as string[];
        const contacts =
            contactIds.length > 0
                ? await this.prisma.contact.findMany({
                      where: { id: { in: contactIds }, deletedAt: null },
                      select: { id: true, name: true },
                  })
                : [];
        const contactMap = new Map(
            contacts.map(c => [c.id, c.name ?? 'Cliente']) as Iterable<readonly [string, string]>,
        );
        const serviceMap = new Map<string, string>();
        for (const id of serviceIds) {
            const s = await this.serviceRepo.findById(id);
            serviceMap.set(id, s?.name ?? 'Serviço');
        }

        const toItem = (a: (typeof list)[0]): ProfessionalAppointmentStatsItemDto => ({
            id: a.id,
            professionalProfileId: a.professionalProfileId,
            serviceId: a.serviceId,
            dateTime: a.dateTime.toISOString(),
            notes: a.notes,
            status: toPrismaStatus(a.status),
            serviceName: a.serviceId ? (serviceMap.get(a.serviceId) ?? null) : null,
            contactName: contactMap.get(a.contactId) ?? null,
            priceCents:
                a.totalPrice != null
                    ? Math.round(a.totalPrice.getValue() * 100)
                    : a.servicePriceSnapshot != null
                      ? Math.round(a.servicePriceSnapshot * 100)
                      : null,
        });

        return list
            .filter(
                a =>
                    a.dateTime.getTime() < now.getTime() &&
                    (a.status === AppointmentStatus.finalized ||
                        a.status === AppointmentStatus.cancelled ||
                        a.status === AppointmentStatus.pending ||
                        a.status === AppointmentStatus.confirmed),
            )
            .sort((x, y) => y.dateTime.getTime() - x.dateTime.getTime())
            .slice(0, limit)
            .map(toItem);
    }

    async getNext(
        tenantId: string,
        professionalProfileId: string,
    ): Promise<ProfessionalAppointmentNextDto | null> {
        const next = await this.appointmentRepo.findNextByProfessionalProfileId(
            tenantId,
            professionalProfileId,
        );
        if (!next) return null;
        const contact = await this.prisma.contact.findFirst({
            where: { id: next.contactId, deletedAt: null },
            select: { name: true },
        });
        const service = next.serviceId ? await this.serviceRepo.findById(next.serviceId) : null;
        return {
            id: next.id,
            dateTime: next.dateTime.toISOString(),
            serviceName: service?.name ?? 'Serviço',
            clientName: contact?.name ?? 'Cliente',
            status: toPrismaStatus(next.status),
        };
    }

    /**
     * @param tenantId - Tenant context.
     * @param professionalProfileId - Professional profile id (must own the appointment).
     * @param appointmentId - Appointment id.
     * @returns Appointment details with client info, or null if not found or not owned by profile.
     */
    async getById(
        tenantId: string,
        professionalProfileId: string,
        appointmentId: string,
    ): Promise<ProfessionalAppointmentDetailsDto | null> {
        const apt = await this.appointmentRepo.findByIdAndProfessionalProfileId(
            appointmentId,
            tenantId,
            professionalProfileId,
        );
        if (!apt) return null;
        const contact = await this.prisma.contact.findFirst({
            where: { id: apt.contactId, deletedAt: null },
            select: { name: true, stage: true },
        });
        const service = apt.serviceId ? await this.serviceRepo.findById(apt.serviceId) : null;
        return {
            id: apt.id,
            dateTime: apt.dateTime.toISOString(),
            serviceName: service?.name ?? 'Serviço',
            serviceId: apt.serviceId,
            status: toPrismaStatus(apt.status),
            clientName: contact?.name ?? 'Cliente',
            contactId: apt.contactId,
            contactStage: contact?.stage ?? null,
            price: apt.totalPrice?.getValue() ?? apt.servicePriceSnapshot ?? null,
            addressSnapshot: apt.addressSnapshot,
            notes: apt.notes,
            cancellationReason: apt.cancellationReason,
        };
    }

    async cancel(
        tenantId: string,
        professionalProfileId: string,
        appointmentId: string,
        reason?: string,
    ): Promise<void> {
        const apt = await this.appointmentRepo.findByIdAndProfessionalProfileId(
            appointmentId,
            tenantId,
            professionalProfileId,
        );
        if (!apt) throw new NotFoundException('Agendamento não encontrado');
        if (apt.status === AppointmentStatus.cancelled) {
            throw new BadRequestException('Agendamento já está cancelado');
        }
        if (apt.status === AppointmentStatus.finalized) {
            throw new BadRequestException('Agendamento finalizado não pode ser cancelado');
        }
        await this.appointmentRepo.updateStatus(appointmentId, AppointmentStatus.cancelled, reason);
        await this.appointmentNotifications.notifyStatusChanged(
            appointmentId,
            AppointmentStatus.cancelled,
        );
        this.domainEvents.emit({
            type: 'APPOINTMENT_CANCELLED',
            tenantId,
            contactId: apt.contactId,
            appointmentId: apt.id,
            occurredAt: new Date(),
            payload: { cancellationReason: reason ?? null },
            source: 'PROFESSIONAL',
        });
    }

    async finalize(
        tenantId: string,
        professionalProfileId: string,
        appointmentId: string,
    ): Promise<void> {
        const apt = await this.appointmentRepo.findByIdAndProfessionalProfileId(
            appointmentId,
            tenantId,
            professionalProfileId,
        );
        if (!apt) throw new NotFoundException('Agendamento não encontrado');
        if (apt.status !== AppointmentStatus.confirmed) {
            throw new BadRequestException('Apenas agendamentos confirmados podem ser finalizados');
        }
        await this.appointmentRepo.updateStatus(appointmentId, AppointmentStatus.finalized);
        await this.appointmentNotifications.notifyStatusChanged(
            appointmentId,
            AppointmentStatus.finalized,
        );
        this.domainEvents.emit({
            type: 'APPOINTMENT_COMPLETED',
            tenantId,
            contactId: apt.contactId,
            appointmentId: apt.id,
            occurredAt: new Date(),
            payload: { dateTime: apt.dateTime.toISOString() },
            source: 'PROFESSIONAL',
        });
    }

    /**
     * Lista avaliações pendentes: atendimentos finalizados em que o profissional ainda não enviou sinal (DomainEvent PROFESSIONAL_SIGNAL).
     */
    async getPendingClientReviews(
        tenantId: string,
        professionalProfileId: string,
    ): Promise<PendingClientReviewItemDto[]> {
        const appointmentIdsWithSignal = await this.prisma.domainEvent.findMany({
            where: {
                tenantId,
                type: 'PROFESSIONAL_SIGNAL',
                appointmentId: { not: null },
            },
            select: { appointmentId: true },
            distinct: ['appointmentId'],
        });
        const idsWithSignal = new Set(
            appointmentIdsWithSignal
                .map(e => e.appointmentId)
                .filter((id): id is string => id != null) as Iterable<string>,
        );

        const appointments = await this.prisma.appointment.findMany({
            where: {
                tenantId,
                professionalProfileId,
                status: 'finalized',
                id: { notIn: [...idsWithSignal] },
            },
            orderBy: { dateTime: 'desc' },
            include: {
                contact: { select: { name: true } },
                service: { select: { name: true } },
            },
        });

        return appointments.map(a => ({
            appointmentId: a.id,
            serviceName: a.serviceNameSnapshot ?? a.service?.name ?? 'Atendimento',
            date: a.dateTime.toISOString(),
            clientName: a.contact?.name ?? 'Cliente',
        }));
    }

    /**
     * Lista os últimos eventos de automação do tenant para o profissional (máx. 5).
     * Usado no card Minha recepção.
     */
    async getAutomationActivity(
        tenantId: string,
        professionalProfileId: string,
    ): Promise<AutomationActivityEventDto[]> {
        const list = await this.prisma.automationActivityEvent.findMany({
            where: {
                tenantId,
                OR: [{ professionalProfileId: null }, { professionalProfileId }],
            },
            orderBy: { occurredAt: 'desc' },
            take: AUTOMATION_ACTIVITY_MAX,
        });
        return list.map(e => ({
            id: e.id,
            occurredAt: e.occurredAt.toISOString(),
            description: e.description,
        }));
    }
}
