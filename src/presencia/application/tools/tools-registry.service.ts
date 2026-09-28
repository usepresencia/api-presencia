import { Injectable } from '@nestjs/common';
import type { ToolCall, ToolResult } from '../../domain/tools.types';
import { TOOL_ARG_SCHEMAS } from './tools.schemas';
import { LlmSecurityMetricsService } from '../observability/llm-security-metrics.service';
import { ToolExecutionErrorConverterService } from '../helpers/tool-execution-error-converter.service';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { BasicsToolsProvider } from '../../infrastructure/tools/basics-tools.provider';
import { AdvancedToolsProvider } from '../../infrastructure/tools/advanced-tools.provider';
import { OrderToolsProvider } from '../../infrastructure/tools/order-tools.provider';
import { ConversationStateManagerService } from '../conversation-state-manager.service';
import { slotDurationFor } from '../../domain/session-order';

export interface ToolsContext {
    tenantId: string;
    contactId?: string;
    /** Required when called from PresenciaService; used for FLOW_COMPLETED and clearing pendingFlow. */
    conversationId?: string;
}

@Injectable()
export class ToolsRegistryService {
    constructor(
        private readonly basicsTools: BasicsToolsProvider,
        private readonly advancedTools: AdvancedToolsProvider,
        private readonly prisma: PrismaService,
        private readonly llmSecurityMetrics: LlmSecurityMetricsService,
        private readonly errorConverter: ToolExecutionErrorConverterService,
        private readonly stateManager: ConversationStateManagerService,
        private readonly orderTools: OrderToolsProvider,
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
                // context.contactId é o contato real da conversa (autenticado pelo
                // canal) — igual já fazemos com tenantId, ele tem que entrar na
                // validação do Zod antes do switch, senão uma tool que exige
                // contactId (list_appointments, create_appointment, ...) rejeita a
                // chamada com "contactId Required" sempre que a IA (corretamente)
                // omite um ID interno que nunca recebeu, e o fallback pro context
                // no switch abaixo nunca chega a rodar.
                const parsed = schema.safeParse({
                    tenantId: context.tenantId,
                    ...args,
                    ...(context.contactId ? { contactId: context.contactId } : {}),
                });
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
                // Basics Tools
                case 'list_services':
                    content = await this.basicsTools.listServices(context.tenantId);
                    break;
                case 'get_available_slots': {
                    let serviceId = args?.serviceId as string | undefined;
                    // Com ordem aberta, a busca sempre usa a duração da ordem da sessão
                    // (coleta + lavagem ocupam só os 15 min da coleta) e ignora o
                    // serviceId que a IA mandar: um serviceId de lavagem buscaria 2 dias.
                    let durationMinutes: number | undefined;
                    if (context.conversationId) {
                        const order = await this.stateManager.getOrder(context.conversationId);
                        if (order && order.items.length > 0) {
                            durationMinutes = slotDurationFor(order);
                            serviceId = undefined;
                        }
                    }
                    content = await this.basicsTools.getAvailableSlots(
                        context.tenantId,
                        args?.professionalProfileId as string,
                        args?.date as string,
                        serviceId,
                        durationMinutes,
                    );
                    break;
                }
                case 'get_professional_profile':
                    content = await this.basicsTools.getProfessionalProfile(
                        context.tenantId,
                        args?.professionalProfileId as string,
                    );
                    break;
                case 'list_appointments': {
                    // context.contactId é o contato real da conversa (autenticado
                    // pelo canal), sempre tem prioridade sobre o que a IA colocar em
                    // args — um cuid é fácil de sair errado/trocado na saída do LLM.
                    const contactId = context.contactId ?? (args?.contactId as string);
                    if (!contactId) {
                        content = JSON.stringify({
                            error: 'contactId is required to list appointments for this conversation',
                        });
                        break;
                    }
                    content = await this.basicsTools.listAppointments(context.tenantId, contactId);
                    break;
                }
                case 'create_appointment':
                    content = await this.basicsTools.createAppointment(
                        context.tenantId,
                        args,
                        context,
                    );
                    break;
                case 'confirm_appointment':
                    content = await this.basicsTools.confirmAppointment(args, context);
                    break;
                case 'cancel_appointment':
                    content = await this.basicsTools.cancelAppointment(args, context);
                    break;
                case 'reschedule_appointment':
                    content = await this.basicsTools.rescheduleAppointment(args, context);
                    break;
                case 'get_next_appointment':
                    content = await this.basicsTools.getNextAppointment(
                        context.contactId ?? (args?.contactId as string) ?? '',
                    );
                    break;
                case 'submit_review':
                    content = await this.basicsTools.submitReview(context.tenantId, args);
                    break;
                case 'update_contact_name':
                    content = await this.basicsTools.updateContactName(
                        context.contactId ?? '',
                        args?.name as string,
                    );
                    break;
                case 'add_order_item':
                    content = await this.orderTools.addOrderItem(
                        args as { serviceId: string; quantity?: number },
                        context,
                    );
                    break;
                case 'remove_order_item':
                    content = await this.orderTools.removeOrderItem(
                        args as { serviceId: string },
                        context,
                    );
                    break;
                case 'set_order_details':
                    content = await this.orderTools.setOrderDetails(
                        args as {
                            dateTime?: string;
                            address?: string;
                            notes?: string;
                            professionalProfileId?: string;
                        },
                        context,
                    );
                    break;
                case 'submit_order':
                    content = await this.orderTools.submitOrder(context);
                    break;
                // Advanced Tools
                case 'get_appointment_details':
                    content = JSON.stringify(
                        await this.advancedTools.getAppointmentDetails(
                            args?.appointmentId as string,
                        ),
                    );
                    break;
                case 'get_contact_appointment_history':
                    content = JSON.stringify(
                        await this.advancedTools.getContactAppointmentHistory(
                            context.contactId ?? (args?.contactId as string),
                        ),
                    );
                    break;
                case 'check_reschedule_allowed': {
                    const policy = await this.prisma.tenantPresenciaPolicy.findUnique({
                        where: { tenantId: context.tenantId },
                        include: { operational: true },
                    });
                    content = JSON.stringify(
                        await this.advancedTools.checkRescheduleAllowed(
                            args?.appointmentId as string,
                            args?.newDate as string,
                            policy?.operational || {},
                        ),
                    );
                    break;
                }
                case 'check_cancellation_allowed': {
                    const policy = await this.prisma.tenantPresenciaPolicy.findUnique({
                        where: { tenantId: context.tenantId },
                        include: { operational: true },
                    });
                    content = JSON.stringify(
                        await this.advancedTools.checkCancellationAllowed(
                            args?.appointmentId as string,
                            policy?.operational || {},
                        ),
                    );
                    break;
                }
                case 'get_service_details':
                    content = JSON.stringify(
                        await this.advancedTools.getServiceDetails(args?.serviceId as string),
                    );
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
            // Convert raw error to a safe, categorized payload.
            // NEVER return err.message directly — it may contain stack traces,
            // DB connection strings, or internal API details.
            const category = this.errorConverter.categorizeError(err);
            const hint = this.errorConverter.toUserMessage(err, name);
            const safeContent = JSON.stringify({ error: category, hint, tool: name });
            this.llmSecurityMetrics.recordToolCall(context.tenantId, false);
            return { toolCallId: toolCall.id, content: safeContent, isError: true };
        }
    }
}
