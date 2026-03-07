import { Inject, Injectable } from '@nestjs/common';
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
import { DomainEventEmitterService } from '../events/domain-event-emitter.service';
import type { IListAppointmentsForTenantPort } from '../../domain/list-appointments.port';
import type { IConversationStateRepository } from '../../domain/conversation-state.types';
import type { ToolCall, ToolResult } from '../../domain/tools.types';
import { TOOL_ARG_SCHEMAS } from './tools.schemas';
import { LlmSecurityMetricsService } from '../observability/llm-security-metrics.service';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';

export interface ToolsContext {
    tenantId: string;
    contactId?: string;
    /** Required when called from PresenciaService; used for FLOW_COMPLETED and clearing pendingFlow. */
    conversationId?: string;
}

const LIST_APPOINTMENTS_FOR_TENANT_PORT = Symbol('IListAppointmentsForTenantPort');

@Injectable()
export class ToolsRegistryService {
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
        @Inject('IConversationStateRepository')
        private readonly conversationStateRepo: IConversationStateRepository,
        private readonly llmSecurityMetrics: LlmSecurityMetricsService,
    ) {}

    /**
     * Executes a single tool call and returns the result content (or error).
     * @param toolCall - Tool name and arguments
     * @param context - tenantId and optional clientUserId
     * @returns ToolResult with toolCallId and content (or isError)
     */
    async execute(toolCall: ToolCall, context: ToolsContext): Promise<ToolResult> {
        const { name, arguments: rawArgs } = toolCall;
        try {
            const schema = TOOL_ARG_SCHEMAS[name];
            let args = (rawArgs ?? {}) as Record<string, unknown>;
            if (schema) {
                const parsed = schema.safeParse({ tenantId: context.tenantId, ...args });
                if (!parsed.success) {
                    return {
                        toolCallId: toolCall.id,
                        content: JSON.stringify({
                            error: 'Invalid tool arguments',
                            issues: parsed.error.issues.map(issue => ({
                                path: issue.path.join('.'),
                                message: issue.message,
                            })),
                        }),
                        isError: true,
                    };
                }
                args = parsed.data as Record<string, unknown>;
            }
            let content: string;
            switch (name) {
                case 'list_services':
                    content = await this.listServices(context.tenantId);
                    break;
                case 'get_available_slots':
                    content = await this.getAvailableSlotsResult(
                        context.tenantId,
                        args?.professionalProfileId as string,
                        args?.date as string,
                        args?.serviceId as string | undefined,
                    );
                    break;
                case 'get_professional_profile':
                    content = await this.getProfessionalProfile(
                        context.tenantId,
                        args?.professionalProfileId as string,
                    );
                    break;
                case 'list_appointments': {
                    const contactId = (args?.contactId as string) ?? context.contactId;
                    if (!contactId) {
                        content = JSON.stringify({
                            error: 'contactId is required to list appointments for this conversation',
                        });
                        break;
                    }
                    content = await this.listAppointments(context.tenantId, contactId);
                    break;
                }
                case 'create_appointment':
                    content = await this.createAppointment(context.tenantId, args, context);
                    break;
                case 'confirm_appointment':
                    content = await this.confirmAppointment(args, context);
                    break;
                case 'cancel_appointment':
                    content = await this.cancelAppointment(args, context);
                    break;
                case 'reschedule_appointment':
                    content = await this.rescheduleAppointment(args, context);
                    break;
                case 'get_next_appointment':
                    content = await this.getNextAppointment(
                        (args?.contactId as string) ?? context.contactId ?? '',
                    );
                    break;
                case 'submit_review':
                    content = await this.submitReview(context.tenantId, args);
                    break;
                default:
                    content = JSON.stringify({ error: `Unknown tool: ${name}` });
            }
            this.llmSecurityMetrics.recordToolCall(
                context.tenantId,
                !content.startsWith('{"error"'),
            );
            return { toolCallId: toolCall.id, content };
        } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            this.llmSecurityMetrics.recordToolCall(context.tenantId, false);
            return { toolCallId: toolCall.id, content: message, isError: true };
        }
    }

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
        await this.conversationStateRepo.upsert(context.conversationId, context.tenantId, {
            pendingFlow: null,
        });
    }

    private async listServices(tenantId: string): Promise<string> {
        const list = await this.serviceRepo.findManyByTenantId(tenantId);
        return JSON.stringify(
            list.map(s => ({
                id: s.id,
                name: s.name,
                description: s.description,
                durationMinutes: s.durationMinutes,
                price: s.getPriceValue(),
            })),
        );
    }

    private async getAvailableSlotsResult(
        tenantId: string,
        professionalProfileId: string,
        dateStr: string,
        serviceId?: string,
    ): Promise<string> {
        const date = dateStr?.trim();
        if (!date) {
            return JSON.stringify({ error: 'Invalid date format. Use YYYY-MM-DD.' });
        }
        const d = new Date(date + 'T12:00:00');
        if (Number.isNaN(d.getTime())) {
            return JSON.stringify({ error: 'Invalid date format. Use YYYY-MM-DD.' });
        }
        const slots = await this.availabilitySlotsService.getAvailableSlots(
            tenantId,
            professionalProfileId,
            date,
            serviceId?.trim() ? { serviceId: serviceId.trim() } : undefined,
        );
        return JSON.stringify(slots);
    }

    private async listAppointments(tenantId: string, contactId: string): Promise<string> {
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
    }

    private async getProfessionalProfile(
        tenantId: string,
        professionalProfileId: string,
    ): Promise<string> {
        if (!professionalProfileId) {
            return JSON.stringify({ error: 'Missing professionalProfileId' });
        }
        const profile = await this.professionalRepo.findById(professionalProfileId, {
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
    }

    private async createAppointment(
        tenantId: string,
        args: Record<string, unknown>,
        context: ToolsContext,
    ): Promise<string> {
        const contactId = args?.contactId as string;
        const professionalProfileId = args?.professionalProfileId as string;
        const dateTimeStr = args?.dateTime as string;
        const serviceId = (args?.serviceId as string) ?? null;
        const notes = (args?.notes as string) ?? null;
        if (!contactId || !professionalProfileId || !dateTimeStr) {
            return JSON.stringify({
                error: 'Missing required: contactId, professionalProfileId, dateTime',
            });
        }
        const dateTime = new Date(dateTimeStr);
        if (isNaN(dateTime.getTime())) {
            return JSON.stringify({ error: 'Invalid dateTime. Use ISO format.' });
        }
        if (dateTime < new Date()) {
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
        try {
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
            return JSON.stringify({ id, success: true });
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
            throw err;
        }
    }

    private async confirmAppointment(
        args: Record<string, unknown>,
        context: ToolsContext,
    ): Promise<string> {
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
        return JSON.stringify({ success: true });
    }

    private async cancelAppointment(
        args: Record<string, unknown>,
        context: ToolsContext,
    ): Promise<string> {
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
        return JSON.stringify({ success: true });
    }

    private async rescheduleAppointment(
        args: Record<string, unknown>,
        context: ToolsContext,
    ): Promise<string> {
        const appointmentId = args?.appointmentId as string;
        const dateTimeStr = args?.dateTime as string;
        const contactId = context.contactId;
        if (!appointmentId || !dateTimeStr) {
            return JSON.stringify({ error: 'Missing required: appointmentId, dateTime' });
        }
        if (!contactId) {
            return JSON.stringify({ error: 'Contact context required to reschedule appointment' });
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
        if (dateTime < new Date()) {
            return JSON.stringify({ error: 'New date and time must be in the future' });
        }
        const previousDateTime = apt.dateTime.toISOString();
        try {
            await this.appointmentRepo.updateDateTime(appointmentId, dateTime);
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
            throw err;
        }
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
        return JSON.stringify({ success: true, newDateTime: dateTime.toISOString() });
    }

    private async getNextAppointment(contactId: string): Promise<string> {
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
    }

    private async submitReview(tenantId: string, args: Record<string, unknown>): Promise<string> {
        const appointmentId = args?.appointmentId as string;
        const contactId = args?.contactId as string;
        const rating = args?.rating as number;
        const comment = (args?.comment as string) ?? null;

        if (!appointmentId || !contactId || !rating) {
            return JSON.stringify({ error: 'Missing required: appointmentId, contactId, rating' });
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

        return JSON.stringify({ success: true, reviewId: review.id });
    }
}

export { LIST_APPOINTMENTS_FOR_TENANT_PORT };
