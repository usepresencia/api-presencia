import {
    BadRequestException,
    ConflictException,
    Inject,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { AppointmentStatus as PrismaStatus } from '@prisma/client';
import type { IAppointmentRepository } from '@/shared/model/repositories/appointment.repository.interface';
import type { IProfessionalRepository } from '@/shared/model/repositories/professional.repository.interface';
import type { IServiceRepository } from '@/shared/model/repositories/service.repository.interface';
import type { IFavoriteRepository } from '@/shared/model/repositories/favorite.repository.interface';
import { AppointmentEntity } from '@/shared/model/entities/appointment.entity';
import { AppointmentStatus } from '@/shared/model/value-objects/appointment-status.vo';
import {
    APPOINTMENT_REPOSITORY,
    PROFESSIONAL_REPOSITORY,
    SERVICE_REPOSITORY,
    FAVORITE_REPOSITORY,
} from '@/shared/infrastructure/persistence/agenda-persistence.module';
import { AppointmentNotificationService } from '@/shared/application/notifications/appointment-notification.service';
import { DomainEventEmitterService } from '@/presencia/application/events/domain-event-emitter.service';
import { fromPrismaStatus } from '@/shared/infrastructure/persistence/appointment-status.mapper';
import { ContactLinkerService } from '@/shared/application/contacts/contact-linker.service';
import type { PlanItemDto } from '@/client/presentation/dto/create-appointments.dto';
import type {
    AppointmentCardItemDto,
    AppointmentDetailsDto,
    AppointmentPreviewDto,
} from '@/shared/presentation/common/dto/appointment.dto';

@Injectable()
export class AppointmentsService {
    constructor(
        @Inject(APPOINTMENT_REPOSITORY)
        private readonly appointmentRepo: IAppointmentRepository,
        @Inject(PROFESSIONAL_REPOSITORY)
        private readonly professionalRepo: IProfessionalRepository,
        @Inject(SERVICE_REPOSITORY)
        private readonly serviceRepo: IServiceRepository,
        @Inject(FAVORITE_REPOSITORY)
        private readonly favoriteRepo: IFavoriteRepository,
        private readonly contactLinker: ContactLinkerService,
        private readonly appointmentNotifications: AppointmentNotificationService,
        private readonly domainEvents: DomainEventEmitterService,
    ) {}

    /**
     * @param tenantId - Tenant context (unused for lookup; client is identified by userId).
     * @param userId - Authenticated client user id.
     * @returns Next upcoming appointment for the client, or null if none.
     */
    async getNext(tenantId: string, userId: string): Promise<AppointmentPreviewDto | null> {
        const contactId = await this.contactLinker.getOrCreateContactIdForUser(tenantId, userId);
        const next = await this.appointmentRepo.findNextByContactId(contactId);
        if (!next) return null;
        const professional = await this.professionalRepo.findById(next.professionalProfileId, {
            includeServices: false,
        });
        const service = next.serviceId ? await this.serviceRepo.findById(next.serviceId) : null;
        return {
            id: next.id,
            professionalName: professional?.displayName ?? '',
            dateTime: next.dateTime.toISOString(),
            serviceName: service?.name ?? 'Serviço',
            status: next.status as PrismaStatus,
        };
    }

    /**
     * @param tenantId - Tenant context.
     * @param id - Appointment id.
     * @param userId - Authenticated client user id (must own the appointment).
     * @returns Appointment details with professional info, or null if not found or not owned by user.
     */
    async getById(
        tenantId: string,
        id: string,
        userId: string,
    ): Promise<AppointmentDetailsDto | null> {
        const contactId = await this.contactLinker.getOrCreateContactIdForUser(tenantId, userId);
        const apt = await this.appointmentRepo.findById(id, contactId);
        if (!apt) return null;
        const professional = await this.professionalRepo.findById(apt.professionalProfileId, {
            includeServices: false,
        });
        const isFavorite = await this.favoriteRepo.exists(userId, apt.professionalProfileId);
        const service = apt.serviceId ? await this.serviceRepo.findById(apt.serviceId) : null;
        return {
            id: apt.id,
            dateTime: apt.dateTime.toISOString(),
            serviceName: service?.name ?? 'Serviço',
            serviceId: apt.serviceId,
            status: apt.status as PrismaStatus,
            professional: {
                id: professional?.id ?? '',
                name: professional?.displayName ?? '',
                photoUrl: professional?.photoUrl ?? null,
                rating: professional?.ratingAvg ?? 0,
                reviewCount: professional?.reviewCount ?? 0,
                role: professional?.roleTitle ?? null,
                isSponsor: professional?.isSponsor ?? false,
                isHomeService: professional?.isHomeService ?? false,
                isInPerson: professional?.isInPerson ?? true,
                isFavorite,
                badgeText: professional?.badgeText ?? null,
            },
            price: apt.totalPrice?.getValue() ?? apt.servicePriceSnapshot ?? null,
            paymentMethod: apt.paymentMethod,
            addressSnapshot: apt.addressSnapshot,
            notes: apt.notes,
        };
    }

    async create(
        tenantId: string,
        userId: string,
        items: PlanItemDto[],
    ): Promise<{ appointmentIds: string[] }> {
        if (!items.length) throw new BadRequestException('items não pode ser vazio');
        const contactId = await this.contactLinker.getOrCreateContactIdForUser(tenantId, userId);
        const ids: string[] = [];
        for (const item of items) {
            const dateTime = new Date(item.dateTime);
            const professional = await this.professionalRepo.findById(item.professionalProfileId, {
                includeServices: true,
            });
            if (!professional?.hasService(item.serviceId)) {
                throw new BadRequestException(
                    `Serviço ${item.serviceId} não encontrado para o profissional`,
                );
            }
            const service = await this.serviceRepo.findByIdAndProfessionalId(
                item.serviceId,
                item.professionalProfileId,
            );
            if (!service) {
                throw new BadRequestException(
                    `Serviço ${item.serviceId} não encontrado para o profissional`,
                );
            }
            const totalPrice = item.price ?? service.getPriceValue();
            const entity = AppointmentEntity.create({
                id: `temp-${Date.now()}-${ids.length}`,
                tenantId,
                contactId,
                professionalProfileId: item.professionalProfileId,
                serviceId: item.serviceId,
                dateTime,
                status: AppointmentStatus.confirmed,
                totalPrice,
                addressSnapshot: item.addressSnapshot ?? null,
            });
            try {
                const id = await this.appointmentRepo.save(entity);
                ids.push(id);
                this.domainEvents.emit({
                    type: 'APPOINTMENT_CREATED',
                    tenantId,
                    contactId,
                    appointmentId: id,
                    occurredAt: new Date(),
                    payload: { dateTime: dateTime.toISOString() },
                    source: 'APP',
                });
            } catch (err: unknown) {
                const code =
                    err && typeof err === 'object' && 'code' in err
                        ? (err as { code: string }).code
                        : '';
                if (code === 'P2002') {
                    throw new ConflictException(
                        'Horário já ocupado para este profissional. Escolha outro horário.',
                    );
                }
                throw err;
            }
        }
        return { appointmentIds: ids };
    }

    async cancel(
        tenantId: string,
        appointmentId: string,
        userId: string,
        reason?: string,
    ): Promise<void> {
        const contactId = await this.contactLinker.getOrCreateContactIdForUser(tenantId, userId);
        const apt = await this.appointmentRepo.findById(appointmentId, contactId);
        if (!apt) throw new NotFoundException('Agendamento não encontrado');
        await this.appointmentRepo.updateStatus(appointmentId, AppointmentStatus.cancelled, reason);
        await this.appointmentNotifications.notifyStatusChanged(
            appointmentId,
            AppointmentStatus.cancelled,
        );
        this.domainEvents.emit({
            type: 'APPOINTMENT_CANCELLED',
            tenantId,
            contactId,
            appointmentId,
            occurredAt: new Date(),
            payload: { cancellationReason: reason ?? null },
            source: 'APP',
        });
    }

    /**
     * @param tenantId - Tenant context.
     * @param userId - Authenticated client user id.
     * @param status - Filter by appointment status (pending, confirmed, finalized, cancelled).
     * @returns List of appointment cards for the client in the given status.
     */
    async listByStatus(
        tenantId: string,
        userId: string,
        status: PrismaStatus,
    ): Promise<AppointmentCardItemDto[]> {
        const contactId = await this.contactLinker.getOrCreateContactIdForUser(tenantId, userId);
        const statusVo = fromPrismaStatus(status);
        const list = await this.appointmentRepo.findManyByContactIdAndStatus(contactId, statusVo);
        const result: AppointmentCardItemDto[] = [];
        for (const a of list) {
            const professional = await this.professionalRepo.findById(a.professionalProfileId, {
                includeServices: false,
            });
            const service = a.serviceId ? await this.serviceRepo.findById(a.serviceId) : null;
            result.push({
                id: a.id,
                serviceName: service?.name ?? 'Serviço',
                professionalName: professional?.displayName ?? '',
                professionalPhotoUrl: professional?.photoUrl ?? null,
                dateTime: a.dateTime.toISOString(),
                status: a.status as PrismaStatus,
                cancellationReason: a.cancellationReason,
                addressSnapshot: a.addressSnapshot,
                notes: a.notes,
                price: a.totalPrice?.getValue() ?? a.servicePriceSnapshot ?? null,
                paymentMethod: a.paymentMethod,
            });
        }
        return result;
    }
}
