import { PolicyAdminController } from './policy-admin.controller';
import type { UpdateEscalationPolicyDto } from './dto/policy-admin.dto';

describe('PolicyAdminController.updateEscalationPolicy', () => {
    const tenantId = 't1';
    const user = { userId: 'u1' };

    function buildController(updateEscalationPolicy: ReturnType<typeof vi.fn>) {
        const policiesService = {
            updateEscalationPolicy,
            updateEscalationAdminPhones: vi.fn().mockResolvedValue(undefined),
        };
        return {
            controller: new PolicyAdminController(policiesService as any),
            policiesService,
        };
    }

    it('não repassa escalationAdminPhones para updateEscalationPolicy (pertence a TenantPresenciaPolicy)', async () => {
        const updateEscalationPolicy = vi.fn().mockResolvedValue({
            id: 'policy1',
            tenantId,
            updatedAt: new Date('2026-01-01T00:00:00Z'),
        });
        const { controller, policiesService } = buildController(updateEscalationPolicy);

        const dto: UpdateEscalationPolicyDto = {
            abusiveLanguageThreshold: 2,
            escalationAdminPhones: ['+5545998025110'],
        } as UpdateEscalationPolicyDto;

        await controller.updateEscalationPolicy(tenantId, user, dto);

        expect(updateEscalationPolicy).toHaveBeenCalledWith(
            tenantId,
            { abusiveLanguageThreshold: 2 },
            user.userId,
        );
        expect(policiesService.updateEscalationAdminPhones).toHaveBeenCalledWith(
            tenantId,
            ['+5545998025110'],
            user.userId,
        );
    });

    it('não chama updateEscalationAdminPhones quando escalationAdminPhones não é enviado', async () => {
        const updateEscalationPolicy = vi.fn().mockResolvedValue({
            id: 'policy1',
            tenantId,
            updatedAt: new Date('2026-01-01T00:00:00Z'),
        });
        const { controller, policiesService } = buildController(updateEscalationPolicy);

        const dto: UpdateEscalationPolicyDto = {
            abusiveLanguageThreshold: 2,
        } as UpdateEscalationPolicyDto;

        await controller.updateEscalationPolicy(tenantId, user, dto);

        expect(policiesService.updateEscalationAdminPhones).not.toHaveBeenCalled();
    });
});
