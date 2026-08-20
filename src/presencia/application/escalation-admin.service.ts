import { Injectable, Logger, NotFoundException, BadRequestException, Inject } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import type { IConversationStateRepository } from '../domain/conversation-state.types';
import { PresenciaWebSocketGateway } from '../presentation/websocket.gateway';
import {
    ListEscalationsQueryDto,
    EscalationListItemDto,
    EscalationListResponseDto,
    EscalationDetailDto,
    EscalationStatus,
    ResolveEscalationDto,
} from '../presentation/dto/escalation-admin.dto';

/**
 * EscalationAdminService
 *
 * Serviço para gerenciar escalações do lado administrativo.
 * Permite listar, visualizar detalhes e resolver escalações.
 *
 * @example
 * ```typescript
 * // Listar escalações
 * const result = await escalationAdminService.listEscalations('tenant-123', {
 *   status: 'pending',
 *   page: 1,
 *   limit: 20
 * });
 *
 * // Resolver escalação (sempre reativa a Presencia)
 * await escalationAdminService.resolveEscalation('tenant-123', 'escalation-id', {
 *   notes: 'Cliente satisfeito com a resolução',
 * });
 * ```
 */
@Injectable()
export class EscalationAdminService {
    private readonly logger = new Logger(EscalationAdminService.name);

    constructor(
        private readonly prisma: PrismaService,
        @Inject('IConversationStateRepository')
        private readonly conversationStateRepo: IConversationStateRepository,
        private readonly wsGateway: PresenciaWebSocketGateway,
    ) {}

    /**
     * Lista escalações com filtros e paginação
     *
     * @param tenantId - ID do tenant
     * @param query - Filtros e paginação
     * @returns Lista de escalações com total
     */
    async listEscalations(
        tenantId: string,
        query: ListEscalationsQueryDto,
    ): Promise<EscalationListResponseDto> {
        const page = query.page ?? 1;
        const limit = query.limit ?? 20;
        const skip = (page - 1) * limit;

        this.logger.debug(
            `[ESCALATION_LIST_REQUESTED]: Listing escalations for tenant ${tenantId} (page: ${page}, limit: ${limit})`,
        );

        // Construir filtros
        const where: any = { tenantId };

        if (query.dateFrom || query.dateTo) {
            where.createdAt = {};
            if (query.dateFrom) {
                where.createdAt.gte = new Date(query.dateFrom);
            }
            if (query.dateTo) {
                where.createdAt.lte = new Date(query.dateTo);
            }
        }

        if (query.status) {
            where.resolvedAt = query.status === EscalationStatus.RESOLVED ? { not: null } : null;
        }

        if (query.reason) {
            where.reason = query.reason;
        }

        if (query.contactPhone) {
            where.contactPhone = { contains: query.contactPhone };
        }

        // Buscar escalações
        const escalations = await this.prisma.escalationLog.findMany({
            where,
            skip,
            take: limit,
            orderBy: { createdAt: 'desc' },
        });

        // Contar total
        const total = await this.prisma.escalationLog.count({ where });

        // Buscar previews de conversa
        const escalationsWithPreview: EscalationListItemDto[] = await Promise.all(
            escalations.map(async esc => {
                const messages = await this.prisma.message.findMany({
                    where: { conversationId: esc.conversationId },
                    orderBy: { createdAt: 'desc' },
                    take: 3,
                    select: { contentText: true },
                });

                return {
                    id: esc.id,
                    tenantId: esc.tenantId,
                    contactName: esc.contactName,
                    contactPhone: esc.contactPhone,
                    reason: esc.reason,
                    priority: esc.priority,
                    createdAt: esc.createdAt.toISOString(),
                    notificationSentAt: esc.notificationSentAt?.toISOString(),
                    resolvedAt: esc.resolvedAt?.toISOString(),
                    resolutionNotes: esc.resolutionNotes ?? undefined,
                    conversationPreview: messages
                        .reverse()
                        .map(m => m.contentText)
                        .slice(0, 3),
                };
            }),
        );

        this.logger.debug(
            `[ESCALATION_LIST_RETRIEVED]: Found ${escalations.length} escalations for tenant ${tenantId}`,
        );

        return {
            escalations: escalationsWithPreview,
            pagination: {
                page,
                limit,
                total,
            },
        };
    }

    /**
     * Obtém detalhes de uma escalação específica
     *
     * @param tenantId - ID do tenant
     * @param escalationId - ID da escalação
     * @returns Detalhes da escalação com histórico de conversa
     * @throws NotFoundException se escalação não existe
     */
    async getEscalationDetail(
        tenantId: string,
        escalationId: string,
    ): Promise<EscalationDetailDto> {
        this.logger.debug(
            `[ESCALATION_DETAIL_REQUESTED]: Getting details for escalation ${escalationId} (tenant: ${tenantId})`,
        );

        const escalation = await this.prisma.escalationLog.findUnique({
            where: { id: escalationId },
        });

        if (!escalation || escalation.tenantId !== tenantId) {
            this.logger.warn(
                `[ESCALATION_NOT_FOUND]: Escalation ${escalationId} not found for tenant ${tenantId}`,
            );
            throw new NotFoundException(`Escalação ${escalationId} não encontrada`);
        }

        // Buscar histórico de mensagens da conversa
        const messages = await this.prisma.message.findMany({
            where: { conversationId: escalation.conversationId },
            orderBy: { createdAt: 'asc' },
            select: {
                sender: true,
                contentText: true,
                createdAt: true,
            },
        });

        const context = (escalation.context as Record<string, unknown> | null) ?? {};

        // escalationReplied vem do pendingData ATUAL da conversa, que reflete a escalação
        // em aberto no momento — para uma escalação já resolvida, esse estado já foi limpo
        // (ou, pior, pode já pertencer a uma escalação nova aberta depois na mesma
        // conversa). Só faz sentido consultar pendingData enquanto a escalação em questão
        // ainda está pendente; para uma já resolvida, o valor correto é sempre false.
        let escalationReplied = false;
        if (!escalation.resolvedAt) {
            const state = await this.conversationStateRepo.findByConversationId(
                escalation.conversationId,
            );
            const pendingData = (state?.pendingData as Record<string, unknown> | null) ?? {};
            escalationReplied = pendingData.escalationReplied === true;
        }

        return {
            id: escalation.id,
            tenantId: escalation.tenantId,
            conversationId: escalation.conversationId,
            contactName: escalation.contactName,
            contactPhone: escalation.contactPhone,
            reason: escalation.reason,
            priority: escalation.priority,
            context,
            createdAt: escalation.createdAt.toISOString(),
            notificationSentAt: escalation.notificationSentAt?.toISOString(),
            resolvedAt: escalation.resolvedAt?.toISOString(),
            resolutionNotes: escalation.resolutionNotes ?? undefined,
            escalationReplied,
            conversationHistory: messages.map(m => ({
                sender: m.sender,
                message: m.contentText,
                timestamp: m.createdAt.toISOString(),
            })),
        };
    }

    /**
     * Resolve uma escalação
     *
     * Marca escalação como resolvida e sempre reativa a Presencia.
     *
     * @param tenantId - ID do tenant
     * @param escalationId - ID da escalação
     * @param dto - Dados para resolver
     * @returns Escalação resolvida
     * @throws NotFoundException se escalação não existe
     * @throws BadRequestException se escalação já está resolvida
     */
    async resolveEscalation(
        tenantId: string,
        escalationId: string,
        dto: ResolveEscalationDto,
    ): Promise<EscalationDetailDto> {
        this.logger.debug(
            `[ESCALATION_RESOLVE_REQUESTED]: Resolving escalation ${escalationId} (tenant: ${tenantId})`,
        );

        // Buscar escalação
        const escalation = await this.prisma.escalationLog.findUnique({
            where: { id: escalationId },
        });

        if (!escalation || escalation.tenantId !== tenantId) {
            throw new NotFoundException(`Escalação ${escalationId} não encontrada`);
        }

        if (escalation.resolvedAt) {
            throw new BadRequestException('Esta escalação já foi resolvida');
        }

        // Marcar como resolvida e reativar a Presencia (não existe mais opção
        // separada) precisam ser atômicos: sem transação, uma falha entre as
        // duas escritas deixava a EscalationLog "resolvida" no log mas a
        // Conversation travada com presenciaEnabled=false para sempre — a UI
        // então caía no fallback de "dado inconsistente" (sem EscalationLog
        // ativa, mas ainda travada), sem nenhuma forma de destravar de novo.
        const reactivated = await this.prisma.$transaction(async tx => {
            await tx.escalationLog.update({
                where: { id: escalationId },
                data: {
                    resolvedAt: new Date(),
                    resolutionNotes: dto.notes ?? null,
                },
            });

            const conversation = await tx.conversation.findUnique({
                where: { id: escalation.conversationId },
            });
            if (!conversation) return false;

            await tx.conversation.update({
                where: { id: escalation.conversationId },
                data: { presenciaEnabled: true },
            });

            // Limpa o estado de escalação em pendingData — sem isso, o
            // fallback interno de processMessage (que checa
            // pendingData.escalated) re-desabilita presenciaEnabled
            // sozinho na próxima mensagem do cliente, reabrindo a
            // escalação já resolvida e recriando o loop de lembretes.
            const state = await tx.conversationState.findUnique({
                where: { conversationId: escalation.conversationId },
            });
            const pendingData = (state?.pendingData as Record<string, unknown> | null) ?? {};
            const escalationKeys = [
                'escalated',
                'escalationReason',
                'escalatedAt',
                'lastEscalationReminderAt',
                'escalationReplied',
            ];
            const clearedPendingData = Object.fromEntries(
                Object.entries(pendingData).filter(([key]) => !escalationKeys.includes(key)),
            );
            await tx.conversationState.upsert({
                where: { conversationId: escalation.conversationId },
                create: {
                    conversationId: escalation.conversationId,
                    tenantId,
                    pendingData: clearedPendingData as object,
                },
                update: { pendingData: clearedPendingData as object },
            });

            return true;
        });

        this.logger.warn(
            `[ESCALATION_RESOLVED]: Escalation ${escalationId} marked as resolved for tenant ${tenantId}`,
        );

        if (reactivated) {
            this.logger.debug(
                `[PRESENCIA_REACTIVATED]: Presencia reactivated for conversation ${escalation.conversationId}`,
            );

            this.wsGateway.emitPresenciaStatusChange(tenantId, escalation.conversationId, true);
        }

        // Retornar detalhes da escalação resolvida
        return this.getEscalationDetail(tenantId, escalationId);
    }
}
