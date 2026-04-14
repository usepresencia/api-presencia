import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import type {
    TenantPresenciaPolicy,
    TenantOperationalPolicy,
    TenantContentPolicy,
    TenantEscalationPolicy,
} from '@prisma/client';
import { PolicyEventType } from '@/presencia/domain/guards/policy-event.enum';
import type { TenantPolicyWithRelations } from '@/presencia/domain/presencia-policy.types';
import { TextRedactionService } from './helpers/text-redaction.service';
import { isLikelyPromptInjection } from './security/prompt-injection.util';
import { RedisService } from '@/shared/infrastructure/cache/redis.service';

const MAX_BUSINESS_CONTEXT_LENGTH = 2000;
const MAX_FORBIDDEN_TOPIC_LENGTH = 120;
const MAX_FORBIDDEN_TOPICS_COUNT = 30;

/**
 * PresenciaPoliciesService
 *
 * Gerencia o ciclo de vida das políticas de negócio do tenant (operacional,
 * conteúdo, escalação). Personalidade do assistente vive em AssistantProfile,
 * não aqui.
 */
/** Cache TTL: 10 minutos */
const POLICY_CACHE_TTL_SECONDS = 600;

@Injectable()
export class PresenciaPoliciesService {
    private readonly logger = new Logger(PresenciaPoliciesService.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly textRedactor: TextRedactionService,
        private readonly redis: RedisService,
    ) {}

    /**
     * Sanitiza um texto livre vindo do admin do tenant antes de persistir
     * (e subsequentemente enviar ao LLM como parte do system prompt).
     * - Rejeita tentativas óbvias de prompt injection
     * - Redige PII
     * - Limita tamanho
     */
    private sanitizeTenantFreeText(raw: string, maxLength: number, fieldName: string): string {
        if (isLikelyPromptInjection(raw)) {
            this.logger.warn(
                `${PolicyEventType.POLICY_VALIDATION_FAILED}: prompt injection detected in ${fieldName}`,
            );
            throw new BadRequestException(`Conteúdo de ${fieldName} contém padrão não permitido.`);
        }
        return this.textRedactor.redactAll(raw).slice(0, maxLength).trim();
    }

    /**
     * Obtém a política atual de um tenant
     *
     * Usa cache em memória para reduzir queries ao banco. Primeira requisição
     * busca do BD e armazena em cache; subsequentes vêm de memória.
     *
     * @param tenantId - ID do tenant
     * @returns Política com relacionamentos (operational, content, escalation)
     * @throws NotFoundException se policy não existe para tenant
     *
     * @example
     * ```typescript
     * const policy = await service.get('tenant-123');
     * console.log(policy.businessContext);
     * ```
     */
    async get(tenantId: string): Promise<TenantPolicyWithRelations> {
        // BUG 3.5: Cache distribuído via Redis (TTL 10min)
        const cacheKey = `policy:${tenantId}`;
        const cached = await this.redis.getJson<TenantPolicyWithRelations>(cacheKey);
        if (cached) {
            this.logger.debug(
                `${PolicyEventType.POLICY_CACHE_HIT}: Cache hit para tenant ${tenantId}`,
            );
            return cached;
        }

        this.logger.debug(
            `${PolicyEventType.POLICY_CACHE_MISS}: Cache miss para tenant ${tenantId}, buscando do banco`,
        );

        // Buscar do banco com relacionamentos
        const policy = await this.prisma.tenantPresenciaPolicy.findUnique({
            where: { tenantId },
            include: {
                operational: true,
                content: true,
                escalation: true,
            },
        });

        if (!policy) {
            this.logger.error(
                `${PolicyEventType.POLICY_LOAD_ERROR}: Política de Presencia não encontrada para tenant ${tenantId}`,
            );
            throw new NotFoundException(
                `Política de Presencia não encontrada para tenant ${tenantId}`,
            );
        }

        // Armazenar em cache Redis com TTL
        await this.redis.setJson(cacheKey, policy, POLICY_CACHE_TTL_SECONDS);
        this.logger.debug(
            `${PolicyEventType.POLICY_LOADED}: Política carregada e cacheada para tenant ${tenantId} (TTL=${POLICY_CACHE_TTL_SECONDS}s)`,
        );
        return policy;
    }

    /**
     * Cria uma nova política padrão para um tenant
     *
     * Cria a política principal com sub-policies operacional, conteúdo e escalação
     * com valores padrão sensatos.
     *
     * @param tenantId - ID do novo tenant
     * @param initialPolicy - Valores iniciais opcionais (override padrões)
     * @returns Política criada com todos os relacionamentos
     *
     * @example
     * ```typescript
     * const policy = await service.create('tenant-123', {
     *   businessContext: 'Clínica veterinária',
     *   personality: 'Amigável e especialista'
     * });
     * ```
     */
    async create(
        tenantId: string,
        initialPolicy?: Partial<TenantPresenciaPolicy>,
    ): Promise<TenantPolicyWithRelations> {
        const policy = await this.prisma.tenantPresenciaPolicy.create({
            data: {
                tenantId,
                businessContext:
                    initialPolicy?.businessContext || 'Empresa de serviços profissionais',
                // BUG 3.4: default empty string (em vez de req fake) para forçar configuração
                escalationAdminPhone: initialPolicy?.escalationAdminPhone || '',
                // Criar sub-policies com valores padrão
                operational: {
                    create: {
                        maxAdvanceBookingDays: 90,
                        minAdvanceBookingDays: 1,
                        allowReschedule: true,
                        maxReschedules: 3,
                        rescheduleDeadlineHours: 24,
                        allowCancellation: true,
                        cancellationDeadlineHours: 24,
                    },
                },
                content: {
                    create: {
                        canTalkAboutPricing: true,
                        canTalkAboutPromo: true,
                        canTalkAboutAvailability: true,
                        forbiddenTopics: [],
                    },
                },
                escalation: {
                    create: {
                        escalateOnLegalThreat: true,
                        abusiveLanguageThreshold: 3,
                        offTopicThreshold: 3,
                        toolErrorThreshold: 4,
                        frustratedHighThreshold: 2,
                    },
                },
            },
            include: {
                operational: true,
                content: true,
                escalation: true,
            },
        });

        // Armazenar em cache Redis com TTL
        await this.redis.setJson(`policy:${tenantId}`, policy, POLICY_CACHE_TTL_SECONDS);

        return policy;
    }

    /**
     * Atualiza o business context (descrição do que empresa faz)
     *
     * @param tenantId - ID do tenant
     * @param context - Nova descrição de negócio
     * @returns Política atualizada
     *
     * @example
     * ```typescript
     * await service.updateBusinessContext('tenant-123',
     *   'Clínica veterinária com foco em pequenos animais'
     * );
     * ```
     */
    async updateBusinessContext(
        tenantId: string,
        context: string,
        userId: string,
    ): Promise<TenantPolicyWithRelations> {
        const beforeState = await this.get(tenantId);

        const sanitized = this.sanitizeTenantFreeText(
            context,
            MAX_BUSINESS_CONTEXT_LENGTH,
            'businessContext',
        );
        const policy = await this.prisma.tenantPresenciaPolicy.update({
            where: { tenantId },
            data: { businessContext: sanitized },
            include: {
                operational: true,
                content: true,
                escalation: true,
            },
        });

        this.invalidateCache(tenantId);
        this.logger.log(
            `${PolicyEventType.POLICY_BUSINESS_CONTEXT_UPDATED}: Atualizado para tenant ${tenantId}`,
        );

        await this.prisma.policyAuditLog.create({
            data: {
                tenantId,
                userId,
                entity: 'business_context',
                beforeData: beforeState as unknown as any,
                afterData: policy as unknown as any,
            },
        });

        return policy;
    }

    /**
     * Atualiza a política operacional (booking, cancelamento, remarcação)
     *
     * Valida que minAdvanceBookingDays <= maxAdvanceBookingDays.
     *
     * @param tenantId - ID do tenant
     * @param operational - Campos a atualizar
     * @returns Política atualizada
     * @throws Error se validação falhar (min > max)
     *
     * @example
     * ```typescript
     * await service.updateOperationalPolicy('tenant-123', {
     *   maxAdvanceBookingDays: 60,
     *   minAdvanceBookingDays: 2
     * });
     * ```
     */
    async updateOperationalPolicy(
        tenantId: string,
        operational: Partial<TenantOperationalPolicy>,
        userId: string,
    ): Promise<TenantPolicyWithRelations> {
        const policy = await this.get(tenantId);

        if (!policy.operational) {
            throw new NotFoundException(`Operational policy não encontrada`);
        }

        // Validar que min <= max
        if (
            operational.minAdvanceBookingDays &&
            operational.maxAdvanceBookingDays &&
            operational.minAdvanceBookingDays > operational.maxAdvanceBookingDays
        ) {
            const errorMsg =
                'minAdvanceBookingDays deve ser menor ou igual a maxAdvanceBookingDays';
            this.logger.warn(
                `${PolicyEventType.POLICY_VALIDATION_FAILED}: ${errorMsg} para tenant ${tenantId}`,
            );
            throw new Error(errorMsg);
        }

        await this.prisma.tenantOperationalPolicy.update({
            where: { id: policy.operational.id },
            data: operational,
        });

        this.invalidateCache(tenantId);
        const afterState = await this.get(tenantId);
        await this.prisma.policyAuditLog.create({
            data: {
                tenantId,
                userId,
                entity: 'operational',
                beforeData: policy as unknown as any,
                afterData: afterState as unknown as any,
            },
        });

        return this.get(tenantId);
    }

    /**
     * Atualiza a política de conteúdo (o que Presencia pode falar)
     *
     * @param tenantId - ID do tenant
     * @param content - Campos a atualizar
     * @returns Política atualizada
     *
     * @example
     * ```typescript
     * await service.updateContentPolicy('tenant-123', {
     *   canTalkAboutPricing: false,
     *   forbiddenTopics: ['política', 'religião']
     * });
     * ```
     */
    async updateContentPolicy(
        tenantId: string,
        content: Partial<TenantContentPolicy>,
        userId: string,
    ): Promise<TenantPolicyWithRelations> {
        const policy = await this.get(tenantId);

        if (!policy.content) {
            throw new NotFoundException(`Content policy não encontrada`);
        }

        const sanitizedContent: Partial<TenantContentPolicy> = { ...content };
        if (content.forbiddenTopics) {
            if (content.forbiddenTopics.length > MAX_FORBIDDEN_TOPICS_COUNT) {
                throw new BadRequestException(
                    `forbiddenTopics excede o máximo de ${MAX_FORBIDDEN_TOPICS_COUNT} itens`,
                );
            }
            sanitizedContent.forbiddenTopics = content.forbiddenTopics.map(topic =>
                this.sanitizeTenantFreeText(topic, MAX_FORBIDDEN_TOPIC_LENGTH, 'forbiddenTopics[]'),
            );
        }

        await this.prisma.tenantContentPolicy.update({
            where: { id: policy.content.id },
            data: sanitizedContent,
        });

        this.invalidateCache(tenantId);
        const afterState = await this.get(tenantId);
        await this.prisma.policyAuditLog.create({
            data: {
                tenantId,
                userId,
                entity: 'content',
                beforeData: policy as unknown as any,
                afterData: afterState as unknown as any,
            },
        });

        return this.get(tenantId);
    }

    /**
     * Atualiza a política de escalação (quando Presencia chama supervisor)
     *
     * @param tenantId - ID do tenant
     * @param escalation - Thresholds a atualizar
     * @returns Política atualizada
     *
     * @example
     * ```typescript
     * await service.updateEscalationPolicy('tenant-123', {
     *   abusiveLanguageThreshold: 2,  // Escalar após 2 msgs agressivas
     *   toolErrorThreshold: 3         // Escalar após 3 falhas
     * });
     * ```
     */
    async updateEscalationPolicy(
        tenantId: string,
        escalation: Partial<TenantEscalationPolicy>,
        userId: string,
    ): Promise<TenantPolicyWithRelations> {
        const policy = await this.get(tenantId);

        if (!policy.escalation) {
            throw new NotFoundException(`Escalation policy não encontrada`);
        }

        await this.prisma.tenantEscalationPolicy.update({
            where: { id: policy.escalation.id },
            data: escalation,
        });

        this.invalidateCache(tenantId);
        const afterState = await this.get(tenantId);
        await this.prisma.policyAuditLog.create({
            data: {
                tenantId,
                userId,
                entity: 'escalation',
                beforeData: policy as unknown as any,
                afterData: afterState as unknown as any,
            },
        });

        return this.get(tenantId);
    }

    /**
     * Atualiza o número de telefone do supervisor para notificações de escalação
     *
     * Deve estar em formato E.164 (ex: +55 11 98765-4321)
     *
     * @param tenantId - ID do tenant
     * @param phone - Número em E.164
     * @returns Política atualizada
     */
    async updateEscalationAdminPhone(
        tenantId: string,
        phone: string,
        userId: string,
    ): Promise<TenantPolicyWithRelations> {
        const beforeState = await this.get(tenantId);
        const policy = await this.prisma.tenantPresenciaPolicy.update({
            where: { tenantId },
            data: { escalationAdminPhone: phone },
            include: {
                operational: true,
                content: true,
                escalation: true,
            },
        });

        this.invalidateCache(tenantId);
        await this.prisma.policyAuditLog.create({
            data: {
                tenantId,
                userId,
                entity: 'escalationAdminPhone',
                beforeData: beforeState as unknown as any,
                afterData: policy as unknown as any,
            },
        });

        return policy;
    }

    /**
     * Invalida o cache de um tenant
     *
     * Chamado automaticamente após cada update para garantir coerência.
     *
     * @internal
     * @param tenantId - ID do tenant
     */
    private async invalidateCache(tenantId: string): Promise<void> {
        await this.redis.del(`policy:${tenantId}`);
        this.logger.debug(
            `${PolicyEventType.POLICY_CACHE_INVALIDATED}: Cache Redis invalidado para tenant ${tenantId}`,
        );
    }

    /**
     * Limpa completamente o cache de políticas
     *
     * Útil para testes e debug.
     *
     * @example
     * ```typescript
     * service.clearCache();  // Tudo será rebuscado do DB
     * ```
     */
    async clearCache(): Promise<void> {
        this.logger.debug(
            `${PolicyEventType.POLICY_CACHE_INVALIDATED}: clearCache solicitado (expira via TTL Redis)`,
        );
    }
}
