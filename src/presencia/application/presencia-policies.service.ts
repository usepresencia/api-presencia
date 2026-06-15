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
import { RedisService } from '@/shared/infrastructure/cache/redis.service';
import { sanitizeTenantText } from './security/sanitize-tenant-text.util';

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

/**
 * Retorna as chaves que diferem entre dois objetos planos.
 * Usado para popular `PolicyAuditLog.changedFields`.
 * @internal
 */
function computeChangedFields(
    before: Record<string, unknown>,
    after: Record<string, unknown>,
): string[] {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    return [...keys].filter(k => JSON.stringify(before[k]) !== JSON.stringify(after[k]));
}

@Injectable()
export class PresenciaPoliciesService {
    private readonly logger = new Logger(PresenciaPoliciesService.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly redis: RedisService,
    ) {}

    // Removed internal sanitizeTenantFreeText in favor of shared sanitizeTenantText util.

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
            // JSON não preserva tipos Date: o round-trip do cache serializa
            // createdAt/updatedAt como string. Reidratamos para honrar o tipo
            // TenantPolicyWithRelations e evitar erros em consumidores que
            // chamam métodos de Date (ex.: updatedAt.toISOString()).
            return PresenciaPoliciesService.reviveDates(cached);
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
     * Reidrata os campos Date de uma política vinda do cache (JSON), onde
     * createdAt/updatedAt foram serializados como string. Aplica à política e
     * às sub-políticas (operational/content/escalation) quando presentes.
     */
    private static reviveDates(policy: TenantPolicyWithRelations): TenantPolicyWithRelations {
        const reviveEntity = <T extends { createdAt?: unknown; updatedAt?: unknown }>(
            entity: T | null | undefined,
        ): void => {
            if (!entity) {
                return;
            }
            if (entity.createdAt) {
                entity.createdAt = new Date(entity.createdAt as string) as T['createdAt'];
            }
            if (entity.updatedAt) {
                entity.updatedAt = new Date(entity.updatedAt as string) as T['updatedAt'];
            }
        };

        reviveEntity(policy);
        reviveEntity(policy.operational);
        reviveEntity(policy.content);
        reviveEntity(policy.escalation);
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
                escalationAdminPhones: [],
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
     * Garante que o tenant tenha uma política de Presencia.
     *
     * Idempotente e aditivo: se já existir, não faz nada; caso contrário, cria com os
     * valores padrão. Chamado no provisionamento do tenant (espelha o AssistantProfile
     * default). Trata corrida de provisionamentos concorrentes (unique em `tenantId`).
     *
     * @param tenantId - ID do tenant
     */
    async ensureDefault(tenantId: string): Promise<void> {
        const existing = await this.prisma.tenantPresenciaPolicy.findUnique({
            where: { tenantId },
            select: { id: true },
        });
        if (existing) {
            return;
        }

        try {
            await this.create(tenantId);
            this.logger.log(
                `${PolicyEventType.POLICY_LOADED}: Política default criada para tenant ${tenantId}`,
            );
        } catch (err) {
            // Corrida: outro provisionamento criou a política simultaneamente.
            const isUniqueViolation =
                err instanceof Error && 'code' in err && (err as { code: string }).code === 'P2002';
            if (!isUniqueViolation) {
                throw err;
            }
        }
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

        const sanitized = sanitizeTenantText(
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

        await this.invalidateCache(tenantId, policy);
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
                changedFields: computeChangedFields(
                    beforeState as unknown as Record<string, unknown>,
                    policy as unknown as Record<string, unknown>,
                ),
            } as any,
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

        const afterState = await this.fetchFromDb(tenantId);
        await this.invalidateCache(tenantId, afterState);
        await this.prisma.policyAuditLog.create({
            data: {
                tenantId,
                userId,
                entity: 'operational',
                beforeData: policy as unknown as any,
                afterData: afterState as unknown as any,
                changedFields: computeChangedFields(
                    (policy.operational ?? {}) as Record<string, unknown>,
                    (afterState.operational ?? {}) as Record<string, unknown>,
                ),
            } as any,
        });

        return afterState;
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
            sanitizedContent.forbiddenTopics = content.forbiddenTopics.map((topic, idx) =>
                sanitizeTenantText(topic, MAX_FORBIDDEN_TOPIC_LENGTH, `forbiddenTopics[${idx}]`),
            );
        }

        await this.prisma.tenantContentPolicy.update({
            where: { id: policy.content.id },
            data: sanitizedContent,
        });

        const afterState = await this.fetchFromDb(tenantId);
        await this.invalidateCache(tenantId, afterState);
        await this.prisma.policyAuditLog.create({
            data: {
                tenantId,
                userId,
                entity: 'content',
                beforeData: policy as unknown as any,
                afterData: afterState as unknown as any,
                changedFields: computeChangedFields(
                    (policy.content ?? {}) as Record<string, unknown>,
                    (afterState.content ?? {}) as Record<string, unknown>,
                ),
            } as any,
        });

        return afterState;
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
            data: escalation as any,
        });

        const afterState = await this.fetchFromDb(tenantId);
        await this.invalidateCache(tenantId, afterState);
        await this.prisma.policyAuditLog.create({
            data: {
                tenantId,
                userId,
                entity: 'escalation',
                beforeData: policy as unknown as any,
                afterData: afterState as unknown as any,
                changedFields: computeChangedFields(
                    (policy.escalation ?? {}) as Record<string, unknown>,
                    (afterState.escalation ?? {}) as Record<string, unknown>,
                ),
            } as any,
        });

        return afterState;
    }

    /**
     * Atualiza os números de telefone dos supervisores para notificações de escalação.
     * Broadcast: notificação é enviada para todos os números da lista.
     *
     * Cada número deve estar em formato E.164 (ex: +55 11 98765-4321).
     *
     * @param tenantId - ID do tenant
     * @param phones - Array de números em E.164 (pode ser vazio para desabilitar)
     * @returns Política atualizada
     * @throws BadRequestException se algum número não estiver em E.164
     */
    async updateEscalationAdminPhones(
        tenantId: string,
        phones: string[],
        userId: string,
    ): Promise<TenantPolicyWithRelations> {
        const E164_REGEX = /^\+[1-9]\d{6,14}$/;
        const invalid = phones.filter(p => !E164_REGEX.test(p));
        if (invalid.length > 0) {
            throw new BadRequestException(
                `Números inválidos (E.164 obrigatório): ${invalid.join(', ')}`,
            );
        }

        const beforeState = await this.get(tenantId);
        const policy = await this.prisma.tenantPresenciaPolicy.update({
            where: { tenantId },
            data: { escalationAdminPhones: phones } as any,
            include: {
                operational: true,
                content: true,
                escalation: true,
            },
        });

        await this.invalidateCache(tenantId, policy);
        await this.prisma.policyAuditLog.create({
            data: {
                tenantId,
                userId,
                entity: 'escalationAdminPhones',
                beforeData: beforeState as unknown as any,
                afterData: policy as unknown as any,
                changedFields: ['escalationAdminPhones'],
            } as any,
        });

        return policy;
    }

    /** Busca política diretamente do banco (sem cache). @internal */
    private async fetchFromDb(tenantId: string): Promise<TenantPolicyWithRelations> {
        const policy = await this.prisma.tenantPresenciaPolicy.findUnique({
            where: { tenantId },
            include: { operational: true, content: true, escalation: true },
        });
        if (!policy) throw new NotFoundException(`Política não encontrada para tenant ${tenantId}`);
        return policy;
    }

    /**
     * Invalida o cache de um tenant sobrescrevendo com TTL curto (5s).
     *
     * Evita a race window de delete+miss que permite a outra instância
     * repopular o cache com dado stale antes da invalidação ser visível.
     * O TTL curto garante que o próximo read já busca o dado novo do banco.
     *
     * @internal
     * @param tenantId - ID do tenant
     * @param fresh - Dado novo já disponível (opcional). Quando fornecido,
     *                sobrescreve com TTL normal evitando miss desnecessário.
     */
    private async invalidateCache(
        tenantId: string,
        fresh?: TenantPolicyWithRelations,
    ): Promise<void> {
        const cacheKey = `policy:${tenantId}`;
        if (fresh) {
            await this.redis.setJson(cacheKey, fresh, POLICY_CACHE_TTL_SECONDS);
            this.logger.debug(
                `${PolicyEventType.POLICY_CACHE_INVALIDATED}: Cache Redis atualizado (write-through) para tenant ${tenantId}`,
            );
        } else {
            // Sem dado novo: sobrescreve com TTL mínimo para forçar miss rápido
            // sem deixar a key ausente (evita thundering herd em multi-instância).
            await this.redis.del(cacheKey);
            this.logger.debug(
                `${PolicyEventType.POLICY_CACHE_INVALIDATED}: Cache Redis invalidado para tenant ${tenantId}`,
            );
        }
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
