import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { formatCurrencyBRL } from '@/shared/utils/currency.util';
import { agendaNow } from '@/shared/utils/agenda-clock';

/**
 * Advanced Tools Provider
 *
 * Implementa 5 ferramentas high-priority que desbloqueiam funcionalidades
 * inteligentes de fallback e reschedule/cancellation.
 *
 * Tools:
 * 6. get_appointment_details(appointmentId)
 * 7. get_contact_appointment_history(contactId)
 * 8. check_reschedule_allowed(appointmentId, newDate)
 * 9. check_cancellation_allowed(appointmentId)
 * 10. get_service_details(serviceId)
 */
@Injectable()
export class AdvancedToolsProvider {
    private readonly logger = new Logger(AdvancedToolsProvider.name);

    constructor(private readonly prisma: PrismaService) {}

    /**
     * Tool 6: get_appointment_details
     *
     * Obtém detalhes completos de um agendamento
     *
     * @param appointmentId - ID do agendamento
     * @returns Detalhes do agendamento
     */
    async getAppointmentDetails(appointmentId: string): Promise<any> {
        this.logger.debug(
            `[TOOL_APPOINTMENT_DETAILS]: Getting details for appointment ${appointmentId}`,
        );

        try {
            const appointment = await this.prisma.appointment.findUnique({
                where: { id: appointmentId },
                include: {
                    contact: {
                        select: { name: true },
                    },
                    service: {
                        select: { name: true, durationMinutes: true, price: true },
                    },
                    professionalProfile: {
                        select: { displayName: true },
                    },
                },
            });

            if (!appointment) {
                return {
                    success: false,
                    error: `Agendamento ${appointmentId} não encontrado`,
                };
            }

            return {
                success: true,
                data: {
                    id: appointment.id,
                    dateTime: appointment.dateTime.toISOString(),
                    status: appointment.status,
                    clientName: appointment.contact?.name || 'Cliente',
                    serviceName: appointment.service?.name || 'Serviço',
                    serviceDuration: appointment.service?.durationMinutes || 0,
                    servicePrice: appointment.service?.price
                        ? formatCurrencyBRL(appointment.service.price.toNumber())
                        : 'N/A',
                    professionalName:
                        appointment.professionalProfile?.displayName || 'Profissional',
                    notes: appointment.notes || '',
                },
            };
        } catch (error) {
            this.logger.error(
                `[TOOL_APPOINTMENT_DETAILS_ERROR]: Failed to get appointment details: ${error instanceof Error ? error.message : String(error)}`,
            );
            return {
                success: false,
                error: 'Erro ao buscar detalhes do agendamento',
            };
        }
    }

    /**
     * Tool 7: get_contact_appointment_history
     *
     * Obtém histórico de agendamentos de um contato
     *
     * @param contactId - ID do contato
     * @returns Histórico de agendamentos
     */
    async getContactAppointmentHistory(contactId: string): Promise<any> {
        this.logger.debug(
            `[TOOL_CONTACT_HISTORY]: Getting appointment history for contact ${contactId}`,
        );

        try {
            const appointments = await this.prisma.appointment.findMany({
                where: { contactId },
                include: {
                    service: {
                        select: { name: true },
                    },
                    professionalProfile: {
                        select: { displayName: true },
                    },
                },
                orderBy: { dateTime: 'desc' },
                take: 10,
            });

            if (appointments.length === 0) {
                return {
                    success: true,
                    data: [],
                    message: 'Nenhum agendamento encontrado',
                };
            }

            return {
                success: true,
                data: appointments.map(apt => ({
                    id: apt.id,
                    date: apt.dateTime.toISOString(),
                    serviceName: apt.service?.name || 'Serviço',
                    professionalName: apt.professionalProfile?.displayName || 'Profissional',
                    status: apt.status,
                    rating: null,
                })),
            };
        } catch (error) {
            this.logger.error(
                `[TOOL_CONTACT_HISTORY_ERROR]: Failed to get contact history: ${error instanceof Error ? error.message : String(error)}`,
            );
            return {
                success: false,
                error: 'Erro ao buscar histórico de agendamentos',
            };
        }
    }

    /**
     * Tool 8: check_reschedule_allowed
     *
     * Valida se é permitido remarcar um agendamento
     *
     * @param appointmentId - ID do agendamento
     * @param newDate - Nova data proposta
     * @param policy - Política operacional
     * @returns Resultado da validação
     */
    async checkRescheduleAllowed(
        appointmentId: string,
        newDate: string,
        policy: any,
    ): Promise<any> {
        this.logger.debug(
            `[TOOL_RESCHEDULE_CHECK]: Checking if reschedule allowed for appointment ${appointmentId}`,
        );

        try {
            const appointment = await this.prisma.appointment.findUnique({
                where: { id: appointmentId },
            });

            if (!appointment) {
                return {
                    success: false,
                    allowed: false,
                    reason: 'Agendamento não encontrado',
                };
            }

            // Verificar se passou o deadline
            const deadlineHours = policy.rescheduleDeadlineHours || 24;
            const hoursUntilAppointment = Math.floor(
                (appointment.dateTime.getTime() - agendaNow().getTime()) / (1000 * 60 * 60),
            );

            if (hoursUntilAppointment < deadlineHours) {
                return {
                    success: false,
                    allowed: false,
                    reason: `Prazo de remarcação expirou. Prazo: ${deadlineHours}h antes`,
                    deadline: new Date(
                        appointment.dateTime.getTime() - deadlineHours * 60 * 60 * 1000,
                    ).toISOString(),
                };
            }

            // Contar remarcações anteriores
            const previousReschedules = await this.prisma.appointment.count({
                where: {
                    contactId: appointment.contactId,
                    createdAt: {
                        gte: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000), // últimos 90 dias
                    },
                },
            });

            const maxReschedules = policy.maxReschedules || 3;
            if (previousReschedules >= maxReschedules) {
                return {
                    success: false,
                    allowed: false,
                    reason: `Limite de remarcações atingido (${maxReschedules} máximo)`,
                    currentCount: previousReschedules,
                };
            }

            return {
                success: true,
                allowed: true,
                message: 'Remarcação permitida',
                deadline: new Date(
                    appointment.dateTime.getTime() - deadlineHours * 60 * 60 * 1000,
                ).toISOString(),
            };
        } catch (error) {
            this.logger.error(
                `[TOOL_RESCHEDULE_CHECK_ERROR]: Failed to check reschedule: ${error instanceof Error ? error.message : String(error)}`,
            );
            return {
                success: false,
                allowed: false,
                reason: 'Erro ao verificar permissão de remarcação',
            };
        }
    }

    /**
     * Tool 9: check_cancellation_allowed
     *
     * Valida se é permitido cancelar um agendamento
     *
     * @param appointmentId - ID do agendamento
     * @param policy - Política operacional
     * @returns Resultado da validação
     */
    async checkCancellationAllowed(appointmentId: string, policy: any): Promise<any> {
        this.logger.debug(
            `[TOOL_CANCELLATION_CHECK]: Checking if cancellation allowed for appointment ${appointmentId}`,
        );

        try {
            if (!policy.allowCancellation) {
                return {
                    success: true,
                    allowed: false,
                    reason: 'Cancelamento não é permitido',
                };
            }

            const appointment = await this.prisma.appointment.findUnique({
                where: { id: appointmentId },
            });

            if (!appointment) {
                return {
                    success: false,
                    allowed: false,
                    reason: 'Agendamento não encontrado',
                };
            }

            // Verificar se passou o deadline
            const deadlineHours = policy.cancellationDeadlineHours || 24;
            const hoursUntilAppointment = Math.floor(
                (appointment.dateTime.getTime() - agendaNow().getTime()) / (1000 * 60 * 60),
            );

            if (hoursUntilAppointment < deadlineHours) {
                return {
                    success: true,
                    allowed: false,
                    reason: `Prazo de cancelamento expirou. Prazo: ${deadlineHours}h antes`,
                    deadline: new Date(
                        appointment.dateTime.getTime() - deadlineHours * 60 * 60 * 1000,
                    ).toISOString(),
                };
            }

            return {
                success: true,
                allowed: true,
                message: 'Cancelamento permitido',
                deadline: new Date(
                    appointment.dateTime.getTime() - deadlineHours * 60 * 60 * 1000,
                ).toISOString(),
            };
        } catch (error) {
            this.logger.error(
                `[TOOL_CANCELLATION_CHECK_ERROR]: Failed to check cancellation: ${error instanceof Error ? error.message : String(error)}`,
            );
            return {
                success: false,
                allowed: false,
                reason: 'Erro ao verificar permissão de cancelamento',
            };
        }
    }

    /**
     * Tool 10: get_service_details
     *
     * Obtém detalhes de um serviço
     *
     * @param serviceId - ID do serviço
     * @returns Detalhes do serviço
     */
    async getServiceDetails(serviceId: string): Promise<any> {
        this.logger.debug(`[TOOL_SERVICE_DETAILS]: Getting details for service ${serviceId}`);

        try {
            const service = await this.prisma.service.findUnique({
                where: { id: serviceId },
                include: {
                    professionalProfile: {
                        select: { displayName: true },
                    },
                },
            });

            if (!service) {
                return {
                    success: false,
                    error: `Serviço ${serviceId} não encontrado`,
                };
            }

            return {
                success: true,
                data: {
                    id: service.id,
                    name: service.name,
                    description: service.description || '',
                    durationMinutes: service.durationMinutes,
                    price: formatCurrencyBRL(service.price.toNumber()),
                    professionalName: service.professionalProfile?.displayName || 'Profissional',
                    isActive: service.isActive,
                },
            };
        } catch (error) {
            this.logger.error(
                `[TOOL_SERVICE_DETAILS_ERROR]: Failed to get service details: ${error instanceof Error ? error.message : String(error)}`,
            );
            return {
                success: false,
                error: 'Erro ao buscar detalhes do serviço',
            };
        }
    }
}
