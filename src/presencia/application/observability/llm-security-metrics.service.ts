import { Injectable, Logger } from '@nestjs/common';
import type { GuardCategory } from '../../domain/guard-policy.types';

/** Tipos de alucinação detectáveis pelo pipeline pós-LLM. */
export type HallucinationType = 'ai_reveal' | 'factual_grounding' | 'forbidden_topic';

export type GroundingRetryOutcome = 'recovered' | 'failed' | 'skipped';

export interface GuardBlockBreakdown {
    total: number;
    byCategory: Partial<Record<GuardCategory, number>>;
}

export interface LlmCounters {
    toolCalls: number;
    toolCallErrors: number;
    suspectedInjections: number;
    guardBlockedRequests: GuardBlockBreakdown;
    guardBlockedResponses: GuardBlockBreakdown;
}

@Injectable()
export class LlmSecurityMetricsService {
    private readonly logger = new Logger(LlmSecurityMetricsService.name);
    private readonly byTenant = new Map<string, LlmCounters>();

    private getOrCreate(tenantId: string): LlmCounters {
        let current = this.byTenant.get(tenantId);
        if (!current) {
            current = {
                toolCalls: 0,
                toolCallErrors: 0,
                suspectedInjections: 0,
                guardBlockedRequests: { total: 0, byCategory: {} },
                guardBlockedResponses: { total: 0, byCategory: {} },
            };
            this.byTenant.set(tenantId, current);
        }
        return current;
    }

    recordToolCall(tenantId: string, ok: boolean): void {
        const c = this.getOrCreate(tenantId);
        c.toolCalls += 1;
        if (!ok) {
            c.toolCallErrors += 1;
        }
    }

    recordSuspectedInjection(tenantId: string): void {
        const c = this.getOrCreate(tenantId);
        c.suspectedInjections += 1;
    }

    recordGuardBlockedRequest(tenantId: string, category: GuardCategory): void {
        const c = this.getOrCreate(tenantId);
        c.guardBlockedRequests.total += 1;
        c.guardBlockedRequests.byCategory[category] =
            (c.guardBlockedRequests.byCategory[category] ?? 0) + 1;
    }

    recordGuardBlockedResponse(tenantId: string, category: GuardCategory): void {
        const c = this.getOrCreate(tenantId);
        c.guardBlockedResponses.total += 1;
        c.guardBlockedResponses.byCategory[category] =
            (c.guardBlockedResponses.byCategory[category] ?? 0) + 1;
    }

    snapshot(tenantId: string): LlmCounters {
        const c = this.byTenant.get(tenantId);
        return (
            c ?? {
                toolCalls: 0,
                toolCallErrors: 0,
                suspectedInjections: 0,
                guardBlockedRequests: { total: 0, byCategory: {} },
                guardBlockedResponses: { total: 0, byCategory: {} },
            }
        );
    }

    /**
     * Registra um evento de alucinação bloqueado pelo pipeline pós-LLM.
     *
     * Tipos:
     * - `ai_reveal`: LLM revelou ser IA (PostLLMGuard detectou)
     * - `factual_grounding`: LLM afirmou fatos sem respaldo de tool results
     * - `forbidden_topic`: LLM mencionou tópico proibido (ContentPolicy)
     *
     * @param tenantId - Tenant onde ocorreu o evento
     * @param type - Categoria da alucinação
     */
    recordHallucinationBlocked(tenantId: string, type: HallucinationType): void {
        this.recordCustomCounter(`hallucination_${type}`, 1);
        this.logger.warn(`[HALLUCINATION_BLOCKED]: type=${type}, tenant=${tenantId}`);
    }

    /** Nova tentativa do turno após grounding reprovado (ver PresenciaService). */
    recordGroundingRetry(tenantId: string, outcome: GroundingRetryOutcome): void {
        this.recordCustomCounter(`grounding_retry_${outcome}`, 1);
        this.logger.warn(`[GROUNDING_RETRY_METRIC]: outcome=${outcome}, tenant=${tenantId}`);
    }

    /**
     * Registra um contador genérico de operações (ex: state.cleanup.deleted_count).
     * Útil para métricas operacionais que não se encaixam nos contadores LLM-específicos.
     */
    recordCustomCounter(metricName: string, value: number): void {
        const current = this.customCounters.get(metricName) ?? 0;
        this.customCounters.set(metricName, current + value);
    }

    snapshotCustomCounters(): Record<string, number> {
        return Object.fromEntries(this.customCounters.entries());
    }

    private readonly customCounters = new Map<string, number>();
}
