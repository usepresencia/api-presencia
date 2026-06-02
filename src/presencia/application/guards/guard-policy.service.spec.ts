import { GuardPolicyService } from './guard-policy.service';

describe('GuardPolicyService', () => {
    const service = new GuardPolicyService();

    describe('getPolicyFor', () => {
        it('retorna policy com todas as categorias habilitadas', () => {
            const policy = service.getPolicyFor('tenant-1', 'whatsapp');
            expect(policy.enabledCategories).toContain('HEALTH');
            expect(policy.enabledCategories).toContain('LEGAL');
            expect(policy.enabledCategories).toContain('INTERNAL');
            expect(policy.enabledCategories).toContain('CROSS_TENANT');
            expect(policy.enabledCategories).toContain('SECURITY');
        });

        it('retorna 5 categorias sempre', () => {
            const policy = service.getPolicyFor('tenant-1', 'whatsapp');
            expect(policy.enabledCategories).toHaveLength(5);
        });

        it('retorna mesma policy para tenants diferentes (implementação atual)', () => {
            const policy1 = service.getPolicyFor('tenant-1', 'whatsapp');
            const policy2 = service.getPolicyFor('tenant-2', 'whatsapp');
            expect(policy1.enabledCategories).toEqual(policy2.enabledCategories);
        });

        it('retorna mesma policy para canais diferentes (implementação atual)', () => {
            const policy1 = service.getPolicyFor('tenant-1', 'whatsapp');
            const policy2 = service.getPolicyFor('tenant-1', 'telegram' as any);
            expect(policy1.enabledCategories).toEqual(policy2.enabledCategories);
        });
    });
});
