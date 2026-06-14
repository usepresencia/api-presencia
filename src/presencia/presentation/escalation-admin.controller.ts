import { Controller, Get, Post, Query, Param, Body, UseGuards, Logger } from '@nestjs/common';
import { TenantId } from '@/shared/infrastructure/auth/tenant-id.decorator';
import { FirebaseAuthGuard } from '@/shared/infrastructure/auth/firebase-auth.guard';
import { TenantIsolationGuard } from '@/shared/infrastructure/auth/tenant-isolation.guard';
import { TenantEntitlementGuard } from '@/shared/infrastructure/auth/tenant-entitlement.guard';
import { ReceptionRoleGuard } from '@/shared/infrastructure/auth/reception-role.guard';
import { EscalationAdminService } from '../application/escalation-admin.service';
import {
    ListEscalationsQueryDto,
    EscalationListResponseDto,
    EscalationDetailDto,
    ResolveEscalationDto,
} from './dto/escalation-admin.dto';

/**
 * EscalationAdminController
 *
 * Rotas administrativas para gerenciar escalações de Presencia.
 * Requer autenticação de tenant e acesso de admin/profissional.
 *
 * @example
 * ```bash
 * # Listar escalações pendentes
 * GET /admin/presencia/escalations?status=pending&page=1&limit=20
 *
 * # Ver detalhes de uma escalação
 * GET /admin/presencia/escalations/escalation-123
 *
 * # Resolver escalação
 * POST /admin/presencia/escalations/escalation-123/resolve
 * {
 *   "notes": "Cliente satisfeito",
 *   "reactivatePresencia": true
 * }
 * ```
 */
@Controller('admin/presencia/escalations')
@UseGuards(FirebaseAuthGuard, TenantIsolationGuard, TenantEntitlementGuard, ReceptionRoleGuard)
export class EscalationAdminController {
    private readonly logger = new Logger(EscalationAdminController.name);

    constructor(private readonly escalationAdminService: EscalationAdminService) {}

    /**
     * Lista escalações com filtros e paginação
     *
     * Permite filtrar por:
     * - Data (dateFrom, dateTo)
     * - Status (pending, resolved)
     * - Razão de escalação
     * - Telefone do cliente
     *
     * @param tenantId - ID do tenant (injetado pelo guard)
     * @param query - Filtros e paginação
     * @returns Lista de escalações paginada
     *
     * @example
     * ```bash
     * GET /admin/presencia/escalations?status=pending&page=1&limit=20
     * GET /admin/presencia/escalations?reason=abusive_language&dateFrom=2024-01-01
     * ```
     */
    @Get()
    async list(
        @TenantId() tenantId: string,
        @Query() query: ListEscalationsQueryDto,
    ): Promise<EscalationListResponseDto> {
        this.logger.debug(
            `[ESCALATION_LIST_ENDPOINT]: List request from tenant ${tenantId} with filters`,
        );

        return this.escalationAdminService.listEscalations(tenantId, query);
    }

    /**
     * Obtém detalhes de uma escalação específica
     *
     * Retorna:
     * - Informações da escalação
     * - Contexto completo
     * - Histórico de conversa relacionada
     *
     * @param tenantId - ID do tenant
     * @param id - ID da escalação
     * @returns Detalhes da escalação com histórico
     *
     * @example
     * ```bash
     * GET /admin/presencia/escalations/escalation-123
     * ```
     */
    @Get(':id')
    async detail(
        @TenantId() tenantId: string,
        @Param('id') id: string,
    ): Promise<EscalationDetailDto> {
        this.logger.debug(`[ESCALATION_DETAIL_ENDPOINT]: Getting details for escalation ${id}`);

        return this.escalationAdminService.getEscalationDetail(tenantId, id);
    }

    /**
     * Resolve uma escalação
     *
     * Marca escalação como resolvida. Opcionalmente reativa Presencia
     * para continuar respondendo automaticamente na conversa.
     *
     * @param tenantId - ID do tenant
     * @param id - ID da escalação
     * @param dto - Dados para resolução (notes, reactivatePresencia)
     * @returns Escalação resolvida
     *
     * @example
     * ```bash
     * POST /admin/presencia/escalations/escalation-123/resolve
     * {
     *   "notes": "Cliente satisfeito com a resolução",
     *   "reactivatePresencia": true
     * }
     * ```
     */
    @Post(':id/resolve')
    async resolve(
        @TenantId() tenantId: string,
        @Param('id') id: string,
        @Body() dto: ResolveEscalationDto,
    ): Promise<EscalationDetailDto> {
        this.logger.debug(`[ESCALATION_RESOLVE_ENDPOINT]: Resolving escalation ${id}`);

        return this.escalationAdminService.resolveEscalation(tenantId, id, dto);
    }
}
