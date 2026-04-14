import { Injectable, Logger } from '@nestjs/common';
import type { ToolCall } from '../domain/tools.types';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { AvailabilitySlotsService } from '@/shared/application/availability/availability-slots.service';

/**
 * FallbackStrategiesService
 *
 * Aplica estratégias de fallback inteligentes quando ferramentas falham.
 * Em vez de escalar imediatamente, oferece alternativas ao cliente.
 *
 * Estratégias implementadas:
 * 1. Time slot conflict → buscar alternativas + oferecer
 * 2. Service unavailable for prof → listar outros profissionais
 * 3. Date too far future → oferecer max allowed date
 * 4. Date too close → oferecer datas disponíveis
 * 5. Reschedule deadline passed → oferecer cancel + novo agendamento
 * 6. Max reschedules reached → pedir confirmação ou cancelamento
 * 7. Pricing question (policy=false) → oferecer estimativa contextual
 * 8. Data not found → mensagem honesta + alternativa
 *
 * @example
 * ```typescript
 * const fallback = await fallbackService.applyFallback(
 *   toolCall,
 *   { code: 'TIME_SLOT_CONFLICT', message: 'Slot is booked' },
 *   context
 * );
 * ```
 */
@Injectable()
export class FallbackStrategiesService {
    private readonly logger = new Logger(FallbackStrategiesService.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly availabilitySlotsService: AvailabilitySlotsService,
    ) {}

    /**
     * Aplica estratégia de fallback baseada no erro da ferramenta
     *
     * @param toolCall - Tool call que falhou
     * @param error - Erro retornado pela ferramenta
     * @param context - Contexto da execução
     * @returns Resultado de fallback ou null se não há estratégia aplicável
     */
    async applyFallback(
        toolCall: ToolCall,
        error: any,
        context: {
            tenantId: string;
            contactId?: string;
            conversationId?: string;
            policy?: any;
        },
    ): Promise<any> {
        const errorCode = error?.code || error?.error?.code || 'UNKNOWN';
        const toolName = toolCall.name;
        const args = toolCall.arguments || {};

        this.logger.debug(
            `[FALLBACK_STRATEGY]: Applying fallback for tool ${toolName}, error: ${errorCode}`,
        );

        try {
            // Strategy 1: Time slot conflict
            if (errorCode === 'TIME_SLOT_CONFLICT' && toolName === 'create_appointment') {
                return await this.fallbackTimeSlotConflict(args, context);
            }

            // Strategy 2: Service unavailable for professional
            if (
                errorCode === 'SERVICE_NOT_AVAILABLE_FOR_PROFESSIONAL' &&
                toolName === 'create_appointment'
            ) {
                return await this.fallbackServiceUnavailable(args, context);
            }

            // Strategy 3: Date too far in future
            if (errorCode === 'DATE_TOO_FAR_FUTURE' && toolName === 'create_appointment') {
                return await this.fallbackDateTooFar(args, context);
            }

            // Strategy 4: Date too close
            if (errorCode === 'DATE_TOO_CLOSE' && toolName === 'create_appointment') {
                return await this.fallbackDateTooClose(args, context);
            }

            // Strategy 5: Reschedule deadline passed
            if (
                errorCode === 'RESCHEDULE_DEADLINE_PASSED' &&
                toolName === 'reschedule_appointment'
            ) {
                return await this.fallbackRescheduleDeadlinePassed(args, context);
            }

            // Strategy 6: Max reschedules reached
            if (errorCode === 'MAX_RESCHEDULES_REACHED' && toolName === 'reschedule_appointment') {
                return await this.fallbackMaxReschedulesReached(args, context);
            }

            // Strategy 7: Pricing question (policy doesn't allow)
            if (
                (toolName === 'get_service_details' || toolName === 'list_services') &&
                context.policy?.content?.canTalkAboutPricing === false
            ) {
                return this.fallbackPricingQuestion(args, context);
            }

            // Strategy 8: Data not found
            if (
                errorCode === 'NOT_FOUND' ||
                errorCode === 'DATA_NOT_FOUND' ||
                error?.message?.includes('não encontrado') ||
                error?.message?.includes('not found')
            ) {
                return this.fallbackDataNotFound(toolName, args, context);
            }

            // Nenhuma estratégia aplicável
            return null;
        } catch (strategyError) {
            this.logger.warn(
                `[FALLBACK_STRATEGY_ERROR]: Error applying fallback for ${toolName}: ${strategyError instanceof Error ? strategyError.message : String(strategyError)}`,
            );
            return null;
        }
    }

    /**
     * Fallback 1: Time slot conflict
     * Busca alternativas e oferece ao cliente
     */
    private async fallbackTimeSlotConflict(
        args: Record<string, unknown>,
        context: { tenantId: string },
    ): Promise<any> {
        this.logger.debug(`[FALLBACK_TIME_SLOT_CONFLICT]: Searching for alternatives`);

        let alternatives: Array<{ dateTime: string; label: string }> = [];
        try {
            if (args.professionalProfileId && args.dateTime) {
                const dateObj = new Date(args.dateTime as string);
                const dateStr = dateObj.toISOString().split('T')[0];
                const slots = await this.availabilitySlotsService.getAvailableSlots(
                    context.tenantId,
                    args.professionalProfileId as string,
                    dateStr,
                    args.serviceId ? { serviceId: args.serviceId as string } : undefined,
                );

                // If the day is fully booked, check the next day
                if (slots.standardStarts.length === 0) {
                    const nextDay = new Date(dateObj.getTime() + 24 * 60 * 60 * 1000);
                    const nextDateStr = nextDay.toISOString().split('T')[0];
                    const nextDaySlots = await this.availabilitySlotsService.getAvailableSlots(
                        context.tenantId,
                        args.professionalProfileId as string,
                        nextDateStr,
                        args.serviceId ? { serviceId: args.serviceId as string } : undefined,
                    );
                    alternatives = nextDaySlots.standardStarts.slice(0, 3).map((slot: string) => ({
                        dateTime: slot,
                        label: new Date(slot).toLocaleTimeString('pt-BR', {
                            hour: '2-digit',
                            minute: '2-digit',
                        }),
                    }));
                } else {
                    alternatives = slots.standardStarts.slice(0, 3).map((slot: string) => ({
                        dateTime: slot,
                        label: new Date(slot).toLocaleTimeString('pt-BR', {
                            hour: '2-digit',
                            minute: '2-digit',
                        }),
                    }));
                }
            }
        } catch (e) {
            this.logger.warn(`Failed to fetch alternative slots in fallback: ${String(e)}`);
        }

        const altsText = alternatives.length
            ? ' Mas encontrei estas alternativas para você:'
            : ' E infelizmente não há outros horários disponíveis nesses dias.';

        return {
            status: 'fallback_offered_alternatives',
            message: `Aquele horário infelizmente já foi ocupado por outro cliente! 😅${altsText}`,
            alternatives: alternatives.length ? alternatives : undefined,
            actionRequired: true,
        };
    }

    /**
     * Fallback 2: Service unavailable for professional
     * Lista outros profissionais disponíveis
     */
    private async fallbackServiceUnavailable(
        args: Record<string, any>,
        context: { tenantId: string },
    ): Promise<any> {
        this.logger.debug(`[FALLBACK_SERVICE_UNAVAILABLE]: Listing alternative professionals`);

        let alternatives: Array<{ professionalName: string; availability: string }> = [];
        try {
            const profs = await this.prisma.professionalProfile.findMany({
                where: { tenantId: context.tenantId },
                take: 3,
            });
            alternatives = profs.map(p => ({
                professionalName: p.displayName,
                availability: 'Consulte a agenda desse profissional',
            }));
        } catch {
            this.logger.warn(`Failed to fetch alternative profs in fallback`);
        }

        const altsText = alternatives.length
            ? ' Mas temos estes colegas:'
            : ' E infelizmente não temos outros profissionais cadastrados.';

        return {
            status: 'fallback_suggested_professionals',
            message: `Esse profissional não faz esse serviço no momento.${altsText}`,
            alternatives: alternatives.length ? alternatives : undefined,
            actionRequired: true,
        };
    }

    /**
     * Fallback 3: Date too far in future
     * Oferece data máxima permitida (baseada na policy)
     */
    private async fallbackDateTooFar(args: any, context: any): Promise<any> {
        this.logger.debug(`[FALLBACK_DATE_TOO_FAR]: Offering maximum allowed date`);

        const maxAdvanceDays = context.policy?.operational?.maxAdvanceBookingDays || 90;
        const maxDate = new Date(Date.now() + maxAdvanceDays * 24 * 60 * 60 * 1000);

        return {
            status: 'fallback_date_limit_exceeded',
            message:
                `Infelizmente só posso agendar até ${maxAdvanceDays} dias de antecedência (até ${maxDate.toLocaleDateString('pt-BR')}). ` +
                'Você gostaria de escolher uma data até esse período?',
            maxDate: maxDate.toISOString(),
            actionRequired: true,
        };
    }

    /**
     * Fallback 4: Date too close
     * Oferece datas com a antecedência mínima da policy
     */
    private async fallbackDateTooClose(args: any, context: any): Promise<any> {
        this.logger.debug(`[FALLBACK_DATE_TOO_CLOSE]: Suggesting nearby dates`);

        const minAdvanceHours = context.policy?.operational?.minAdvanceBookingHours || 24;

        return {
            status: 'fallback_date_too_close',
            message:
                `Precisamos de pelo menos ${minAdvanceHours} horas de antecedência. ` +
                'Gostaria de agendar para depois desse horário?',
            alternatives: [
                {
                    dateTime: new Date(Date.now() + minAdvanceHours * 60 * 60 * 1000).toISOString(),
                    label: `Em ${minAdvanceHours} horas`,
                },
                {
                    dateTime: new Date(
                        Date.now() + (minAdvanceHours + 24) * 60 * 60 * 1000,
                    ).toISOString(),
                    label: 'No dia seguinte',
                },
            ],
            actionRequired: true,
        };
    }

    /**
     * Fallback 5: Reschedule deadline passed
     * Oferece cancelamento + novo agendamento
     */
    private async fallbackRescheduleDeadlinePassed(_args: any, _context: any): Promise<any> {
        this.logger.debug(`[FALLBACK_RESCHEDULE_DEADLINE_PASSED]: Offering cancel + new booking`);

        return {
            status: 'fallback_reschedule_deadline_passed',
            message:
                'O prazo para remarcar esse agendamento expirou. ' +
                'Mas posso cancelar esse e criar um novo se você quiser!',
            options: [
                {
                    action: 'cancel_and_rebook',
                    label: 'Cancelar e fazer novo agendamento',
                },
                {
                    action: 'keep_appointment',
                    label: 'Manter o agendamento atual',
                },
            ],
            actionRequired: true,
        };
    }

    /**
     * Fallback 6: Max reschedules reached
     * Pede confirmação ou cancelamento
     */
    private async fallbackMaxReschedulesReached(_args: any, _context: any): Promise<any> {
        this.logger.debug(`[FALLBACK_MAX_RESCHEDULES_REACHED]: Asking for confirmation`);

        return {
            status: 'fallback_max_reschedules_reached',
            message:
                'Você já remarcou esse agendamento 3 vezes. Não posso remarcar mais. ' +
                'Você quer cancelar e criar um novo agendamento, ou confirmar esse?',
            options: [
                {
                    action: 'cancel_and_create_new',
                    label: 'Cancelar e criar novo',
                },
                {
                    action: 'confirm_current',
                    label: 'Manter este agendamento',
                },
            ],
            actionRequired: true,
        };
    }

    /**
     * Fallback 7: Pricing question when not allowed
     * Oferece estimativa genérica
     */
    private fallbackPricingQuestion(_args: any, _context: any): any {
        this.logger.debug(`[FALLBACK_PRICING_QUESTION]: Offering generic estimate`);

        return {
            status: 'fallback_pricing_question',
            message:
                'Os preços podem variar conforme o serviço e profissional. ' +
                'Recomendo que você confira diretamente com a recepção, ' +
                'ou escolha um profissional e serviço para agendar!',
            actionRequired: false,
        };
    }

    /**
     * Fallback 8: Data not found
     * Mensagem honesta + alternativa
     */
    private fallbackDataNotFound(toolName: string, _args: any, _context: any): any {
        this.logger.debug(`[FALLBACK_DATA_NOT_FOUND]: Tool ${toolName} returned no data`);

        const messages: Record<string, string> = {
            get_appointment_details: 'Não consigo encontrar os detalhes desse agendamento.',
            get_contact_appointment_history: 'Você ainda não tem agendamentos com a gente.',
            get_service_details: 'Não encontrei informações sobre esse serviço.',
        };

        return {
            status: 'fallback_data_not_found',
            message: messages[toolName] || 'Desculpe, não consegui encontrar essas informações.',
            suggestAction: 'Posso ajudar você a agendar um novo serviço ou fazer outra coisa?',
            actionRequired: false,
        };
    }
}
