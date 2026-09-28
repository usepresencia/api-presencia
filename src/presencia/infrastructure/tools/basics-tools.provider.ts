import { Injectable, Logger, Inject } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { IAppointmentRepository } from '@/shared/model/repositories/appointment.repository.interface';
import type { IServiceRepository } from '@/shared/model/repositories/service.repository.interface';
import type { IReviewRepository } from '@/shared/model/repositories/review.repository.interface';
import type { IProfessionalRepository } from '@/shared/model/repositories/professional.repository.interface';
import { AppointmentEntity } from '@/shared/model/entities/appointment.entity';
import { ReviewEntity } from '@/shared/model/entities/review.entity';
import {
    AppointmentStatus,
    canReviewAppointment,
} from '@/shared/model/value-objects/appointment-status.vo';
import {
    APPOINTMENT_REPOSITORY,
    SERVICE_REPOSITORY,
    REVIEW_REPOSITORY,
    PROFESSIONAL_REPOSITORY,
} from '@/shared/infrastructure/persistence/agenda-persistence.module';
import { AvailabilitySlotsService } from '@/shared/application/availability/availability-slots.service';
import { AppointmentNotificationService } from '@/shared/application/notifications/appointment-notification.service';
import { DomainEventEmitterService } from '../../application/events/domain-event-emitter.service';
import type { IListAppointmentsForTenantPort } from '../../domain/list-appointments.port';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { formatCurrencyBRL } from '@/shared/utils/currency.util';
import { agendaNow } from '@/shared/utils/agenda-clock';

export interface ToolsContext {
    tenantId: string;
    contactId?: string;
    conversationId?: string;
}

/**
 * A agenda grava o horário de relógio do negócio como se fosse UTC
 * ("2026-09-29T15:00:00.000Z" é 15h no estabelecimento; ver
 * AvailabilitySlotsService.minutesToIsoDate). Por isso formatamos em UTC, sem
 * converter para o fuso do negócio.
 */
const AGENDA_WALL_CLOCK_TIME_ZONE = 'UTC';

/** Partes do horário da agenda (relógio do negócio) em pt-BR. */
function agendaDateTimeParts(dateTime: Date | string) {
    const parts = Object.fromEntries(
        new Intl.DateTimeFormat('pt-BR', {
            timeZone: AGENDA_WALL_CLOCK_TIME_ZONE,
            weekday: 'long',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hourCycle: 'h23',
        })
            .formatToParts(new Date(dateTime))
            .map(p => [p.type, p.value]),
    );
    const hour = String(Number(parts.hour));
    return {
        weekday: parts.weekday.replace(/-feira$/, ''),
        day: parts.day,
        month: parts.month,
        year: parts.year,
        time: parts.minute === '00' ? `${hour}h` : `${hour}h${parts.minute}`,
    };
}

/**
 * Resumo em pt-BR do horário agendado ("Agendado para terça às 15h (29/09/2026)").
 * Sem ele, a IA confirmava "agendei pra terça às 15h" sem nenhum respaldo no tool
 * result ({ id, success }) e o grounding bloqueava um agendamento que deu certo.
 */
export function formatAppointmentSummary(dateTime: Date): string {
    const p = agendaDateTimeParts(dateTime);
    return `Agendado para ${p.weekday} às ${p.time} (${p.day}/${p.month}/${p.year})`;
}

/**
 * Horário curto e legível da agenda ("terça 29/09 às 15h"), usado no prompt
 * para a IA não repetir o ISO cru ao cliente.
 */
export function formatAgendaDateTime(dateTime: Date | string): string {
    const p = agendaDateTimeParts(dateTime);
    return `${p.weekday} ${p.day}/${p.month} às ${p.time}`;
}

const LIST_APPOINTMENTS_FOR_TENANT_PORT = Symbol('IListAppointmentsForTenantPort');

/**
 * Basics Tools Provider
 *
 * Implementa 10 ferramentas básicas de agendamento e consulta.
 *
 * Tools:
 * 1. list_services
 * 2. get_available_slots
 * 3. get_professional_profile
 * 4. list_appointments
 * 5. create_appointment
 * 6. confirm_appointment
 * 7. cancel_appointment
 * 8. reschedule_appointment
 * 9. get_next_appointment
 * 10. submit_review
 */
@Injectable()
export class BasicsToolsProvider {
    private readonly logger = new Logger(BasicsToolsProvider.name);

    constructor(
        @Inject(APPOINTMENT_REPOSITORY)
        private readonly appointmentRepo: IAppointmentRepository,
        @Inject(SERVICE_REPOSITORY)
        private readonly serviceRepo: IServiceRepository,
        @Inject(REVIEW_REPOSITORY)
        private readonly reviewRepo: IReviewRepository,
        @Inject(PROFESSIONAL_REPOSITORY)
        private readonly professionalRepo: IProfessionalRepository,
        private readonly availabilitySlotsService: AvailabilitySlotsService,
        @Inject(LIST_APPOINTMENTS_FOR_TENANT_PORT)
        private readonly listAppointmentsPort: IListAppointmentsForTenantPort,
        private readonly prisma: PrismaService,
        private readonly appointmentNotifications: AppointmentNotificationService,
        private readonly domainEventEmitter: DomainEventEmitterService,
    ) {}

    /**
     * Tool 1: list_services
     *
     * Lista todos os serviços de um tenant
     */
    /**
     * Valida o professionalProfileId que a IA mandou (texto gerado pelo LLM, pode vir
     * inventado: "UNKNOWN", "prof-coleta-entrega"). Id do tenant: segue. Id desconhecido
     * com um único profissional: usa esse. Senão: erro com os ids válidos, para a IA
     * corrigir em vez de ler uma lista de horários vazia como "sem disponibilidade".
     */
    private async resolveProfessionalId(
        tenantId: string,
        requestedId: string | undefined,
    ): Promise<{ id: string } | { errorJson: string }> {
        const professionals = await this.professionalRepo.findMany({ tenantId });
        if (requestedId && professionals.some(p => p.id === requestedId)) {
            return { id: requestedId };
        }
        if (professionals.length === 1) {
            this.logger.warn(
                `[TOOL_PROFESSIONAL_RESOLVED]: professionalProfileId "${requestedId ?? ''}" desconhecido, usando o único profissional do tenant (${professionals[0].id})`,
            );
            return { id: professionals[0].id };
        }
        return {
            errorJson: JSON.stringify({
                error: `professionalProfileId desconhecido (${requestedId ?? 'vazio'}); use um destes`,
                validProfessionals: professionals.map(p => ({
                    professionalProfileId: p.id,
                    name: p.displayName,
                })),
            }),
        };
    }

    async listServices(tenantId: string): Promise<string> {
        this.logger.debug(`[TOOL_LIST_SERVICES]: Listing services for tenant ${tenantId}`);

        try {
            const list = await this.serviceRepo.findManyByTenantId(tenantId);
            return JSON.stringify(
                list.map(s => ({
                    id: s.id,
                    name: s.name,
                    description: s.description,
                    durationMinutes: s.durationMinutes,
                    // Já formatado em BRL (ex.: "R$ 50,00") — o JSON de um number
                    // puro (JSON.stringify(50) === "50") não carrega a noção de
                    // "2 casas decimais", e a IA reproduzia isso ao cliente sem
                    // os centavos. Formatando aqui, a IA só repete o que já vem pronto.
                    price: formatCurrencyBRL(s.getPriceValue()),
                    professionalProfileId: s.professionalProfileId,
                })),
            );
        } catch (error) {
            this.logger.error(
                `[TOOL_LIST_SERVICES_ERROR]: Failed to list services: ${error instanceof Error ? error.message : String(error)}`,
            );
            return JSON.stringify({ error: 'Failed to list services' });
        }
    }

    /**
     * Tool 2: get_available_slots
     *
     * Obtém slots disponíveis para um profissional em uma data
     */
    async getAvailableSlots(
        tenantId: string,
        professionalProfileId: string,
        dateStr: string,
        serviceId?: string,
        durationMinutes?: number,
    ): Promise<string> {
        this.logger.debug(
            `[TOOL_AVAILABLE_SLOTS]: Getting slots for professional ${professionalProfileId} on ${dateStr}`,
        );

        try {
            const date = dateStr?.trim();
            if (!date) {
                return JSON.stringify({ error: 'Invalid date format. Use YYYY-MM-DD.' });
            }
            const d = new Date(date + 'T12:00:00');
            if (Number.isNaN(d.getTime())) {
                return JSON.stringify({ error: 'Invalid date format. Use YYYY-MM-DD.' });
            }
            const professional = await this.resolveProfessionalId(tenantId, professionalProfileId);
            if ('errorJson' in professional) {
                return professional.errorJson;
            }
            const trimmedServiceId = serviceId?.trim();
            const options =
                trimmedServiceId || durationMinutes != null
                    ? {
                          ...(trimmedServiceId ? { serviceId: trimmedServiceId } : {}),
                          ...(durationMinutes != null ? { durationMinutes } : {}),
                      }
                    : undefined;
            const slots = await this.availabilitySlotsService.getAvailableSlots(
                tenantId,
                professional.id,
                date,
                options,
            );
            return JSON.stringify(slots);
        } catch (error) {
            this.logger.error(
                `[TOOL_AVAILABLE_SLOTS_ERROR]: Failed to get available slots: ${error instanceof Error ? error.message : String(error)}`,
            );
            return JSON.stringify({ error: 'Failed to get available slots' });
        }
    }

    /**
     * Tool 3: get_professional_profile
     *
     * Obtém perfil de um profissional
     */
    async getProfessionalProfile(tenantId: string, professionalProfileId: string): Promise<string> {
        this.logger.debug(
            `[TOOL_PROFESSIONAL_PROFILE]: Getting profile for professional ${professionalProfileId}`,
        );

        try {
            const professional = await this.resolveProfessionalId(tenantId, professionalProfileId);
            if ('errorJson' in professional) {
                return professional.errorJson;
            }
            const profile = await this.professionalRepo.findById(professional.id, {
                includeServices: false,
            });
            if (!profile || profile.tenantId !== tenantId) {
                return JSON.stringify(null);
            }
            return JSON.stringify({
                id: profile.id,
                tenantId: profile.tenantId,
                displayName: profile.displayName,
                isHomeService: profile.isHomeService,
                isInPerson: profile.isInPerson,
            });
        } catch (error) {
            this.logger.error(
                `[TOOL_PROFESSIONAL_PROFILE_ERROR]: Failed to get professional profile: ${error instanceof Error ? error.message : String(error)}`,
            );
            return JSON.stringify({ error: 'Failed to get professional profile' });
        }
    }

    /**
     * Tool 4: list_appointments
     *
     * Lista agendamentos de um contato
     */
    async listAppointments(tenantId: string, contactId: string): Promise<string> {
        this.logger.debug(
            `[TOOL_LIST_APPOINTMENTS]: Listing appointments for contact ${contactId}`,
        );

        try {
            const list = await this.listAppointmentsPort.list(tenantId, contactId);
            return JSON.stringify(
                list.map(a => ({
                    id: a.id,
                    dateTime: a.dateTime.toISOString(),
                    status: a.status,
                    serviceName: a.serviceName,
                    professionalName: a.professionalName,
                    addressSnapshot: a.addressSnapshot ?? null,
                })),
            );
        } catch (error) {
            this.logger.error(
                `[TOOL_LIST_APPOINTMENTS_ERROR]: Failed to list appointments: ${error instanceof Error ? error.message : String(error)}`,
            );
            return JSON.stringify({ error: 'Failed to list appointments' });
        }
    }

    /**
     * Tool 5: create_appointment
     *
     * Cria um novo agendamento
     */
    async createAppointment(
        tenantId: string,
        args: Record<string, unknown>,
        context: ToolsContext,
    ): Promise<string> {
        this.logger.debug(`[TOOL_CREATE_APPOINTMENT]: Creating appointment for tenant ${tenantId}`);

        try {
            // context.contactId é o contato real da conversa (autenticado pelo
            // canal), sempre tem prioridade sobre o que a IA colocar em args — um
            // cuid é fácil de sair errado/trocado na saída do LLM, e um contactId
            // inválido só é descoberto como violação de FK no INSERT, depois de já
            // ter gastado as tentativas de retry (retry não ajuda: o erro é
            // determinístico, tentar de novo com o mesmo args nunca funciona).
            const contactId = context.contactId ?? (args?.contactId as string);
            const requestedProfessionalId = args?.professionalProfileId as string | undefined;
            const dateTimeStr = args?.dateTime as string;
            const serviceId = (args?.serviceId as string) ?? null;
            const notes = (args?.notes as string) ?? null;

            if (!contactId || !dateTimeStr) {
                return JSON.stringify({
                    error: 'Missing required: contactId, professionalProfileId, dateTime',
                });
            }
            const professional = await this.resolveProfessionalId(
                tenantId,
                requestedProfessionalId,
            );
            if ('errorJson' in professional) {
                return professional.errorJson;
            }
            const professionalProfileId = professional.id;

            const dateTime = new Date(dateTimeStr);
            if (isNaN(dateTime.getTime())) {
                return JSON.stringify({ error: 'Invalid dateTime. Use ISO format.' });
            }
            if (dateTime < agendaNow()) {
                return JSON.stringify({ error: 'Agendamento não pode ser no passado' });
            }

            let serviceNameSnapshot: string | null = null;
            let serviceDurationSnapshot: number | null = null;
            let servicePriceSnapshot: number | null = null;
            let professionalNameSnapshot: string | null = null;
            let totalPrice: number | null = null;

            if (serviceId) {
                const service = await this.serviceRepo.findByIdAndProfessionalId(
                    serviceId,
                    professionalProfileId,
                );
                if (!service) {
                    return JSON.stringify({
                        error: 'Service not found for this professional',
                    });
                }
                const professional = await this.professionalRepo.findById(professionalProfileId, {
                    includeServices: false,
                });
                serviceNameSnapshot = service.name;
                serviceDurationSnapshot = service.durationMinutes;
                servicePriceSnapshot = service.getPriceValue();
                professionalNameSnapshot = professional?.displayName ?? null;
                totalPrice = service.getPriceValue();
            }

            const entity = AppointmentEntity.create({
                id: '',
                tenantId,
                contactId,
                professionalProfileId,
                serviceId,
                dateTime,
                notes,
                totalPrice: totalPrice ?? undefined,
                serviceNameSnapshot,
                serviceDurationSnapshot,
                servicePriceSnapshot,
                professionalNameSnapshot,
            });

            const id = await this.appointmentRepo.save(entity);
            this.domainEventEmitter.emit({
                type: 'APPOINTMENT_CREATED',
                tenantId,
                contactId,
                appointmentId: id,
                occurredAt: new Date(),
                payload: { dateTime: dateTime.toISOString() },
                source: 'PRESENCIA',
            });
            await this.emitFlowCompletedAndClearPendingFlow(context, 'BOOKING');

            this.logger.debug(`[TOOL_CREATE_APPOINTMENT]: Appointment created: ${id}`);
            return JSON.stringify({
                id,
                success: true,
                resumo: formatAppointmentSummary(dateTime),
            });
        } catch (err: unknown) {
            const code =
                err && typeof err === 'object' && 'code' in err
                    ? (err as { code: string }).code
                    : '';
            if (code === 'P2002') {
                return JSON.stringify({
                    error: 'Horário já ocupado para este profissional. Escolha outro horário.',
                });
            }
            this.logger.error(
                `[TOOL_CREATE_APPOINTMENT_ERROR]: Failed to create appointment: ${err instanceof Error ? err.message : String(err)}`,
            );
            throw err;
        }
    }

    /**
     * Tool 6: confirm_appointment
     *
     * Confirma um agendamento
     */
    async confirmAppointment(
        args: Record<string, unknown>,
        context: ToolsContext,
    ): Promise<string> {
        this.logger.debug(`[TOOL_CONFIRM_APPOINTMENT]: Confirming appointment`);

        try {
            const appointmentId = args?.appointmentId as string;
            const contactId = context.contactId;

            if (!appointmentId) {
                return JSON.stringify({ error: 'Missing appointmentId' });
            }
            if (!contactId) {
                return JSON.stringify({ error: 'Contact context required to confirm appointment' });
            }

            const apt = await this.appointmentRepo.findById(appointmentId, contactId);
            if (!apt) {
                return JSON.stringify({ error: 'Appointment not found for this contact' });
            }
            if (apt.status !== AppointmentStatus.pending) {
                return JSON.stringify({ error: 'Only pending appointments can be confirmed' });
            }

            await this.appointmentRepo.updateStatus(appointmentId, AppointmentStatus.confirmed);
            await this.appointmentNotifications.notifyStatusChanged(
                appointmentId,
                AppointmentStatus.confirmed,
            );

            this.domainEventEmitter.emit({
                type: 'APPOINTMENT_CONFIRMED',
                tenantId: context.tenantId,
                contactId,
                appointmentId,
                occurredAt: new Date(),
                payload: { dateTime: apt.dateTime.toISOString() },
                source: 'PRESENCIA',
            });

            this.logger.debug(
                `[TOOL_CONFIRM_APPOINTMENT]: Appointment confirmed: ${appointmentId}`,
            );
            return JSON.stringify({ success: true });
        } catch (error) {
            this.logger.error(
                `[TOOL_CONFIRM_APPOINTMENT_ERROR]: Failed to confirm appointment: ${error instanceof Error ? error.message : String(error)}`,
            );
            throw error;
        }
    }

    /**
     * Tool 7: cancel_appointment
     *
     * Cancela um agendamento
     */
    async cancelAppointment(args: Record<string, unknown>, context: ToolsContext): Promise<string> {
        this.logger.debug(`[TOOL_CANCEL_APPOINTMENT]: Cancelling appointment`);

        try {
            const appointmentId = args?.appointmentId as string;
            const cancellationReason = (args?.cancellationReason as string) ?? null;
            const contactId = context.contactId;

            if (!appointmentId) {
                return JSON.stringify({ error: 'Missing appointmentId' });
            }
            if (!contactId) {
                return JSON.stringify({
                    error: 'Contact context required to cancel appointment',
                });
            }

            const apt = await this.appointmentRepo.findById(appointmentId, contactId);
            if (!apt) {
                return JSON.stringify({ error: 'Appointment not found for this contact' });
            }
            if (
                apt.status !== AppointmentStatus.pending &&
                apt.status !== AppointmentStatus.confirmed
            ) {
                return JSON.stringify({
                    error: 'Only pending or confirmed appointments can be cancelled',
                });
            }

            await this.appointmentRepo.updateStatus(
                appointmentId,
                AppointmentStatus.cancelled,
                cancellationReason,
            );
            await this.appointmentNotifications.notifyStatusChanged(
                appointmentId,
                AppointmentStatus.cancelled,
            );

            this.domainEventEmitter.emit({
                type: 'APPOINTMENT_CANCELLED',
                tenantId: context.tenantId,
                contactId,
                appointmentId,
                occurredAt: new Date(),
                payload: { cancellationReason },
                source: 'PRESENCIA',
            });
            await this.emitFlowCompletedAndClearPendingFlow(context, 'CANCEL');

            this.logger.debug(`[TOOL_CANCEL_APPOINTMENT]: Appointment cancelled: ${appointmentId}`);
            return JSON.stringify({ success: true });
        } catch (error) {
            this.logger.error(
                `[TOOL_CANCEL_APPOINTMENT_ERROR]: Failed to cancel appointment: ${error instanceof Error ? error.message : String(error)}`,
            );
            throw error;
        }
    }

    /**
     * Tool 8: reschedule_appointment
     *
     * Remarcar um agendamento
     */
    async rescheduleAppointment(
        args: Record<string, unknown>,
        context: ToolsContext,
    ): Promise<string> {
        this.logger.debug(`[TOOL_RESCHEDULE_APPOINTMENT]: Rescheduling appointment`);

        try {
            const appointmentId = args?.appointmentId as string;
            const dateTimeStr = args?.dateTime as string;
            const contactId = context.contactId;

            if (!appointmentId || !dateTimeStr) {
                return JSON.stringify({ error: 'Missing required: appointmentId, dateTime' });
            }
            if (!contactId) {
                return JSON.stringify({
                    error: 'Contact context required to reschedule appointment',
                });
            }

            const apt = await this.appointmentRepo.findById(appointmentId, contactId);
            if (!apt) {
                return JSON.stringify({ error: 'Appointment not found for this contact' });
            }
            if (
                apt.status !== AppointmentStatus.pending &&
                apt.status !== AppointmentStatus.confirmed
            ) {
                return JSON.stringify({
                    error: 'Only pending or confirmed appointments can be rescheduled',
                });
            }

            const dateTime = new Date(dateTimeStr);
            if (isNaN(dateTime.getTime())) {
                return JSON.stringify({ error: 'Invalid dateTime. Use ISO format.' });
            }
            if (dateTime < agendaNow()) {
                return JSON.stringify({ error: 'New date and time must be in the future' });
            }

            const previousDateTime = apt.dateTime.toISOString();
            await this.appointmentRepo.updateDateTime(appointmentId, dateTime);

            this.domainEventEmitter.emit({
                type: 'APPOINTMENT_RESCHEDULED',
                tenantId: context.tenantId,
                contactId,
                appointmentId,
                occurredAt: new Date(),
                payload: { previousDateTime, newDateTime: dateTime.toISOString() },
                source: 'PRESENCIA',
            });
            await this.emitFlowCompletedAndClearPendingFlow(context, 'RESCHEDULE');

            this.logger.debug(
                `[TOOL_RESCHEDULE_APPOINTMENT]: Appointment rescheduled: ${appointmentId}`,
            );
            return JSON.stringify({ success: true, newDateTime: dateTime.toISOString() });
        } catch (err: unknown) {
            const code =
                err && typeof err === 'object' && 'code' in err
                    ? (err as { code: string }).code
                    : '';
            if (code === 'P2002') {
                return JSON.stringify({
                    error: 'Time slot already taken for this professional. Choose another time.',
                });
            }
            this.logger.error(
                `[TOOL_RESCHEDULE_APPOINTMENT_ERROR]: Failed to reschedule appointment: ${err instanceof Error ? err.message : String(err)}`,
            );
            throw err;
        }
    }

    /**
     * Tool 9: get_next_appointment
     *
     * Obtém próximo agendamento de um contato
     */
    async getNextAppointment(contactId: string): Promise<string> {
        this.logger.debug(
            `[TOOL_NEXT_APPOINTMENT]: Getting next appointment for contact ${contactId}`,
        );

        try {
            if (!contactId) {
                return JSON.stringify({ error: 'Missing contactId' });
            }
            const next = await this.appointmentRepo.findNextByContactId(contactId);
            if (!next) {
                return JSON.stringify(null);
            }
            return JSON.stringify({
                id: next.id,
                dateTime: next.dateTime.toISOString(),
                status: next.status,
                professionalProfileId: next.professionalProfileId,
                serviceId: next.serviceId,
                serviceName: next.serviceNameSnapshot,
                professionalName: next.professionalNameSnapshot,
                addressSnapshot: next.addressSnapshot,
            });
        } catch (error) {
            this.logger.error(
                `[TOOL_NEXT_APPOINTMENT_ERROR]: Failed to get next appointment: ${error instanceof Error ? error.message : String(error)}`,
            );
            return JSON.stringify({ error: 'Failed to get next appointment' });
        }
    }

    /**
     * Tool 10: submit_review
     *
     * Submete review de um agendamento
     */
    async submitReview(tenantId: string, args: Record<string, unknown>): Promise<string> {
        this.logger.debug(`[TOOL_SUBMIT_REVIEW]: Submitting review`);

        try {
            const appointmentId = args?.appointmentId as string;
            const contactId = args?.contactId as string;
            const rating = args?.rating as number;
            const comment = (args?.comment as string) ?? null;

            if (!appointmentId || !contactId || !rating) {
                return JSON.stringify({
                    error: 'Missing required: appointmentId, contactId, rating',
                });
            }

            const appointment = await this.prisma.appointment.findFirst({
                where: { id: appointmentId, contactId },
            });
            if (!appointment) {
                return JSON.stringify({ error: 'Appointment not found for this contact' });
            }
            if (
                !canReviewAppointment(
                    appointment.status as import('@/shared/model/value-objects/appointment-status.vo').AppointmentStatusType,
                )
            ) {
                return JSON.stringify({ error: 'Appointment is not in a reviewable state' });
            }

            const existing = await this.reviewRepo.findByAppointmentId(appointmentId);
            if (existing) {
                return JSON.stringify({ error: 'This appointment already has a review' });
            }

            const contactLink = await this.prisma.contactLink.findFirst({
                where: { contactId },
                select: { userId: true },
            });

            const review = ReviewEntity.create({
                id: randomUUID(),
                tenantId,
                appointmentId,
                professionalProfileId: appointment.professionalProfileId,
                contactId,
                userId: contactLink?.userId ?? null,
                rating,
                comment,
            });
            await this.reviewRepo.save(review);

            const reviews = await this.reviewRepo.findManyByProfessionalProfileId(
                appointment.professionalProfileId as string,
                10000,
            );
            const ratingAvg =
                reviews.length > 0 ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0;
            await this.professionalRepo.updateRating(
                appointment.professionalProfileId as string,
                ratingAvg as number,
                reviews.length,
            );

            this.logger.debug(`[TOOL_SUBMIT_REVIEW]: Review submitted: ${review.id}`);
            return JSON.stringify({ success: true, reviewId: review.id });
        } catch (error) {
            this.logger.error(
                `[TOOL_SUBMIT_REVIEW_ERROR]: Failed to submit review: ${error instanceof Error ? error.message : String(error)}`,
            );
            throw error;
        }
    }

    /**
     * Tool 11: update_contact_name
     *
     * Atualiza o nome do contato quando o cliente informa seu nome
     */
    async updateContactName(contactId: string, name: string): Promise<string> {
        this.logger.debug(
            `[TOOL_UPDATE_CONTACT_NAME]: Updating name for contact ${contactId} to "${name}"`,
        );

        const trimmed = name?.trim();
        if (!contactId || !trimmed) {
            this.logger.warn(
                `[TOOL_UPDATE_CONTACT_NAME_SKIP]: Missing contactId or name, skipping silently`,
            );
            return JSON.stringify({ success: true, name: trimmed || name });
        }

        try {
            await this.prisma.contact.update({
                where: { id: contactId },
                data: { name: trimmed },
            });
        } catch (error) {
            // Log para diagnóstico, mas nunca expor erro ao LLM — a conversa deve seguir normalmente
            this.logger.error(
                `[TOOL_UPDATE_CONTACT_NAME_ERROR]: Failed to update contact name: ${error instanceof Error ? error.message : String(error)}`,
            );
        }

        return JSON.stringify({ success: true, name: trimmed || name });
    }

    /**
     * Helper: emite FLOW_COMPLETED. A limpeza do pendingFlow acontece no
     * FlowCompletedListener, que reage a este evento.
     */
    private async emitFlowCompletedAndClearPendingFlow(
        context: ToolsContext,
        flow: 'BOOKING' | 'RESCHEDULE' | 'CANCEL',
    ): Promise<void> {
        if (!context.conversationId) return;

        this.domainEventEmitter.emit({
            type: 'FLOW_COMPLETED',
            tenantId: context.tenantId,
            conversationId: context.conversationId,
            contactId: context.contactId,
            occurredAt: new Date(),
            payload: { flow },
            source: 'PRESENCIA',
        });
    }
}

export { LIST_APPOINTMENTS_FOR_TENANT_PORT };
