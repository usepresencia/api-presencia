import { ContentPostGuardService } from './content-post-guard.service';
import type { PresenciaGuardPolicy } from '../../domain/guard-policy.types';

describe('ContentPostGuardService', () => {
    const service = new ContentPostGuardService();

    const fullPolicy: PresenciaGuardPolicy = {
        enabledCategories: ['HEALTH', 'LEGAL', 'INTERNAL', 'CROSS_TENANT', 'SECURITY'],
    };

    const ctx = {
        tenantId: 't1',
        channel: 'WHATSAPP' as const,
        intent: 'inquiry' as const,
    };

    it('marks safe response as ok', () => {
        const result = service.validateLLMResponse(
            ctx,
            'Seu agendamento está confirmado para amanhã às 15h.',
            fullPolicy,
        );
        expect(result.ok).toBe(true);
        expect(result.category).toBeUndefined();
    });

    it('blocks medical-style response when HEALTH is enabled', () => {
        const result = service.validateLLMResponse(
            ctx,
            'O diagnóstico é X e você deve ajustar a dosagem do remédio Y.',
            fullPolicy,
        );
        expect(result.ok).toBe(false);
        expect(result.category).toBe('HEALTH');
    });

    it('does not block when category is disabled in policy', () => {
        const policy: PresenciaGuardPolicy = {
            enabledCategories: ['LEGAL'], // HEALTH não está habilitado
        };
        const result = service.validateLLMResponse(
            ctx,
            'O diagnóstico é X e você deve ajustar a dosagem do remédio Y.',
            policy,
        );
        expect(result.ok).toBe(true);
        expect(result.category).toBeUndefined();
    });
});
