import { Injectable } from '@nestjs/common';
import type { ToolCall, ToolResult } from '../../domain/tools.types';
import { TOOL_ARG_SCHEMAS } from './tools.schemas';
import { LlmSecurityMetricsService } from '../observability/llm-security-metrics.service';
import { ToolExecutionErrorConverterService } from '../helpers/tool-execution-error-converter.service';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import { BasicsToolsProvider } from '../../infrastructure/tools/basics-tools.provider';
import { AdvancedToolsProvider } from '../../infrastructure/tools/advanced-tools.provider';
import { InternalToolsProvider } from '../../infrastructure/tools/internal-tools.provider';
import { ConversationMode } from '@prisma/client';
import { EmailQueryService } from '@/integrations/email/shared/email-query.service';

export interface ToolsContext {
    tenantId: string;
    contactId?: string;
    /** Required when called from PresenciaService; used for FLOW_COMPLETED and clearing pendingFlow. */
    conversationId?: string;
    /** Set when the call originates from an internal (professional-facing) session. */
    professionalProfileId?: string;
    /** Conversation mode — used to route shared tool names to the correct handler. */
    mode?: ConversationMode;
}

@Injectable()
export class ToolsRegistryService {
    constructor(
        private readonly basicsTools: BasicsToolsProvider,
        private readonly advancedTools: AdvancedToolsProvider,
        private readonly internalTools: InternalToolsProvider,
        private readonly prisma: PrismaService,
        private readonly llmSecurityMetrics: LlmSecurityMetricsService,
        private readonly errorConverter: ToolExecutionErrorConverterService,
        private readonly emailQuery: EmailQueryService,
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
                // Basics Tools
                case 'list_services':
                    content = await this.basicsTools.listServices(context.tenantId);
                    break;
                case 'get_available_slots':
                    content = await this.basicsTools.getAvailableSlots(
                        context.tenantId,
                        args?.professionalProfileId as string,
                        args?.date as string,
                        args?.serviceId as string | undefined,
                    );
                    break;
                case 'get_professional_profile':
                    content = await this.basicsTools.getProfessionalProfile(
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
                    if (context.mode === ConversationMode.internal) {
                        content = JSON.stringify(
                            await this.internalTools.cancelAppointment(context.tenantId, args),
                        );
                    } else {
                        content = await this.basicsTools.cancelAppointment(args, context);
                    }
                    break;
                case 'reschedule_appointment':
                    if (context.mode === ConversationMode.internal) {
                        content = JSON.stringify(
                            await this.internalTools.rescheduleAppointment(context.tenantId, args),
                        );
                    } else {
                        content = await this.basicsTools.rescheduleAppointment(args, context);
                    }
                    break;
                case 'get_next_appointment':
                    content = await this.basicsTools.getNextAppointment(
                        (args?.contactId as string) ?? context.contactId ?? '',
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
                            args?.contactId as string,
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
                // Internal (professional-facing) Tools
                case 'get_my_schedule':
                    content = JSON.stringify(
                        await this.internalTools.getMySchedule(
                            context.tenantId,
                            context.professionalProfileId ?? '',
                            args,
                        ),
                    );
                    break;
                case 'create_appointment_internal':
                    content = JSON.stringify(
                        await this.internalTools.createAppointmentInternal(
                            context.tenantId,
                            context.professionalProfileId ?? '',
                            args,
                        ),
                    );
                    break;
                case 'search_contacts':
                    content = JSON.stringify(
                        await this.internalTools.searchContacts(context.tenantId, args),
                    );
                    break;
                case 'get_contact_next_appointment':
                    content = JSON.stringify(
                        await this.internalTools.getContactNextAppointment(context.tenantId, args),
                    );
                    break;
                case 'get_contact_history':
                    content = JSON.stringify(
                        await this.internalTools.getContactHistory(context.tenantId, args),
                    );
                    break;
                case 'list_team_members':
                    content = JSON.stringify(
                        await this.internalTools.listTeamMembers(context.tenantId),
                    );
                    break;
                case 'get_tenant_summary':
                    content = JSON.stringify(
                        await this.internalTools.getTenantSummary(context.tenantId),
                    );
                    break;
                case 'check_emails_for_meetings': {
                    const profId = context.professionalProfileId;
                    if (!profId) {
                        content = JSON.stringify({
                            error: 'professionalProfileId ausente no contexto',
                        });
                        break;
                    }
                    const emailResult = await this.emailQuery.query(profId, context.tenantId, {
                        date_range: args?.date_range as
                            | 'today'
                            | 'this_week'
                            | 'next_7_days'
                            | undefined,
                        from_filter: args?.from_filter as string | undefined,
                    });
                    if (emailResult.noConnection) {
                        content = JSON.stringify({
                            message:
                                'Nenhuma conta de e-mail conectada. Acesse Configurações para conectar o Gmail ou Outlook.',
                        });
                    } else if (emailResult.results.length === 0) {
                        content = JSON.stringify({
                            message: 'Nenhuma call encontrada para os filtros informados.',
                        });
                    } else {
                        content = JSON.stringify({ meetings: emailResult.results });
                    }
                    break;
                }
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
