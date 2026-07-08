import { Controller, Get, Put, Body, UseGuards, Logger } from '@nestjs/common';
import { TenantId } from '@/shared/infrastructure/auth/tenant-id.decorator';
import { FirebaseAuthGuard } from '@/shared/infrastructure/auth/firebase-auth.guard';
import { TenantIsolationGuard } from '@/shared/infrastructure/auth/tenant-isolation.guard';
import { TenantEntitlementGuard } from '@/shared/infrastructure/auth/tenant-entitlement.guard';
import { AdminRoleGuard } from '@/shared/infrastructure/auth/admin-role.guard';
import { CurrentUser } from '@/shared/infrastructure/auth/current-user.decorator';
import { PresenciaPoliciesService } from '../application/presencia-policies.service';
import {
    GetPoliciesResponseDto,
    UpdateBusinessContextDto,
    UpdateBookingPolicyDto,
    UpdateCancellationPolicyDto,
    UpdateEscalationPolicyDto,
    UpdateContentPolicyDto,
    UpdatePolicyResponseDto,
} from './dto/policy-admin.dto';

/**
 * PolicyAdminController
 *
 * Rotas administrativas para gerenciar políticas de Presencia.
 * Requer autenticação de tenant e acesso de admin/profissional.
 *
 * @example
 * ```bash
 * # Ver todas as policies
 * GET /admin/presencia/policies
 *
 * # Atualizar business context
 * PUT /admin/presencia/policies/business-context
 * { "context": "Clínica veterinária especializada..." }
 *
 * # Atualizar política de booking
 * PUT /admin/presencia/policies/operational/booking
 * { "maxAdvanceBookingDays": 60, "minAdvanceBookingDays": 2 }
 * ```
 */
@Controller('admin/presencia/policies')
@UseGuards(FirebaseAuthGuard, TenantIsolationGuard, TenantEntitlementGuard, AdminRoleGuard)
export class PolicyAdminController {
    private readonly logger = new Logger(PolicyAdminController.name);

    constructor(private readonly policiesService: PresenciaPoliciesService) {}

    /**
     * Obtém todas as policies do tenant
     *
     * Retorna:
     * - Business context
     * - Operational policies (booking, cancelamento, remarcação)
     * - Content policies (o que pode falar)
     * - Escalation policies (quando escalar)
     *
     * @param tenantId - ID do tenant (injetado)
     * @returns Todas as políticas do tenant
     *
     * @example
     * ```bash
     * GET /admin/presencia/policies
     * ```
     */
    @Get()
    async getPolicies(@TenantId() tenantId: string): Promise<GetPoliciesResponseDto> {
        this.logger.debug(`[POLICY_GET_ENDPOINT]: Getting policies for tenant ${tenantId}`);

        const policy = await this.policiesService.get(tenantId);

        return {
            id: policy.id,
            tenantId: policy.tenantId,
            businessContext: policy.businessContext,
            escalationAdminPhones: (policy as any).escalationAdminPhones ?? [],
            operational: policy.operational
                ? {
                      maxAdvanceBookingDays: policy.operational.maxAdvanceBookingDays,
                      minAdvanceBookingDays: policy.operational.minAdvanceBookingDays,
                      allowReschedule: policy.operational.allowReschedule,
                      maxReschedules: policy.operational.maxReschedules,
                      rescheduleDeadlineHours: policy.operational.rescheduleDeadlineHours,
                      allowCancellation: policy.operational.allowCancellation,
                      cancellationDeadlineHours: policy.operational.cancellationDeadlineHours,
                  }
                : (null as any),
            content: policy.content
                ? {
                      forbiddenTopics: policy.content.forbiddenTopics || [],
                  }
                : (null as any),
            escalation: policy.escalation
                ? {
                      escalateOnLegalThreat: policy.escalation.escalateOnLegalThreat,
                      abusiveLanguageThreshold: policy.escalation.abusiveLanguageThreshold,
                      offTopicThreshold: policy.escalation.offTopicThreshold,
                      toolErrorThreshold: policy.escalation.toolErrorThreshold,
                      frustratedHighThreshold: policy.escalation.frustratedHighThreshold,
                      dataNotFoundThreshold: policy.escalation.dataNotFoundThreshold,
                  }
                : (null as any),
            updatedAt: policy.updatedAt.toISOString(),
        };
    }

    /**
     * Atualiza o business context
     *
     * Define a descrição do que a empresa faz.
     * Exemplo: "Clínica veterinária especializada em pequenos animais"
     *
     * @param tenantId - ID do tenant
     * @param dto - Novo business context
     * @returns Confirmação da atualização
     */
    @Put('business-context')
    async updateBusinessContext(
        @TenantId() tenantId: string,
        @CurrentUser() user: { userId: string },
        @Body() dto: UpdateBusinessContextDto,
    ): Promise<UpdatePolicyResponseDto> {
        this.logger.debug(`[POLICY_UPDATE_BUSINESS_CONTEXT]: Updating for tenant ${tenantId}`);

        const policy = await this.policiesService.updateBusinessContext(
            tenantId,
            dto.context,
            user.userId,
        );

        return {
            id: policy.id,
            tenantId: policy.tenantId,
            updatedAt: policy.updatedAt.toISOString(),
            message: 'Business context atualizado com sucesso',
        };
    }

    /**
     * Atualiza a política de booking
     *
     * Define prazos e limites para agendamentos.
     *
     * @param tenantId - ID do tenant
     * @param dto - Novos valores de booking
     * @returns Confirmação da atualização
     */
    @Put('operational/booking')
    async updateBookingPolicy(
        @TenantId() tenantId: string,
        @CurrentUser() user: { userId: string },
        @Body() dto: UpdateBookingPolicyDto,
    ): Promise<UpdatePolicyResponseDto> {
        this.logger.debug(`[POLICY_UPDATE_BOOKING]: Updating for tenant ${tenantId}`);

        const policy = await this.policiesService.updateOperationalPolicy(
            tenantId,
            dto,
            user.userId,
        );

        return {
            id: policy.id,
            tenantId: policy.tenantId,
            updatedAt: policy.updatedAt.toISOString(),
            message: 'Política de booking atualizada com sucesso',
        };
    }

    /**
     * Atualiza a política de cancelamento
     *
     * Define se permite cancelamento e prazos.
     *
     * @param tenantId - ID do tenant
     * @param dto - Novos valores de cancelamento
     * @returns Confirmação da atualização
     */
    @Put('operational/cancellation')
    async updateCancellationPolicy(
        @TenantId() tenantId: string,
        @CurrentUser() user: { userId: string },
        @Body() dto: UpdateCancellationPolicyDto,
    ): Promise<UpdatePolicyResponseDto> {
        this.logger.debug(`[POLICY_UPDATE_CANCELLATION]: Updating for tenant ${tenantId}`);

        const policy = await this.policiesService.updateOperationalPolicy(
            tenantId,
            dto,
            user.userId,
        );

        return {
            id: policy.id,
            tenantId: policy.tenantId,
            updatedAt: policy.updatedAt.toISOString(),
            message: 'Política de cancelamento atualizada com sucesso',
        };
    }

    /**
     * Atualiza a política de escalação
     *
     * Define quando Presencia deve escalar para supervisor.
     *
     * @param tenantId - ID do tenant
     * @param dto - Novos valores de escalação
     * @returns Confirmação da atualização
     */
    @Put('escalation')
    async updateEscalationPolicy(
        @TenantId() tenantId: string,
        @CurrentUser() user: { userId: string },
        @Body() dto: UpdateEscalationPolicyDto,
    ): Promise<UpdatePolicyResponseDto> {
        this.logger.debug(`[POLICY_UPDATE_ESCALATION]: Updating for tenant ${tenantId}`);

        // escalationAdminPhones pertence a TenantPresenciaPolicy, não a TenantEscalationPolicy;
        // precisa ser removido antes de repassar o resto do dto para tenantEscalationPolicy.update().
        const { escalationAdminPhones, ...escalationDto } = dto;

        const policy = await this.policiesService.updateEscalationPolicy(
            tenantId,
            escalationDto,
            user.userId,
        );

        // Atualizar admin phones se fornecido
        if (escalationAdminPhones) {
            await this.policiesService.updateEscalationAdminPhones(
                tenantId,
                escalationAdminPhones,
                user.userId,
            );
        }

        return {
            id: policy.id,
            tenantId: policy.tenantId,
            updatedAt: policy.updatedAt.toISOString(),
            message: 'Política de escalação atualizada com sucesso',
        };
    }

    /**
     * Atualiza a política de conteúdo
     *
     * Define o que Presencia pode falar (preços, promoções, etc).
     *
     * @param tenantId - ID do tenant
     * @param dto - Novos valores de conteúdo
     * @returns Confirmação da atualização
     */
    @Put('content')
    async updateContentPolicy(
        @TenantId() tenantId: string,
        @CurrentUser() user: { userId: string },
        @Body() dto: UpdateContentPolicyDto,
    ): Promise<UpdatePolicyResponseDto> {
        this.logger.debug(`[POLICY_UPDATE_CONTENT]: Updating for tenant ${tenantId}`);

        const policy = await this.policiesService.updateContentPolicy(tenantId, dto, user.userId);

        return {
            id: policy.id,
            tenantId: policy.tenantId,
            updatedAt: policy.updatedAt.toISOString(),
            message: 'Política de conteúdo atualizada com sucesso',
        };
    }
}
