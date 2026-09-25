import { TenantContextService } from './tenant-context.service';

describe('TenantContextService', () => {
    function makeService() {
        const prisma = {
            tenant: {
                findUnique: vi
                    .fn()
                    .mockResolvedValue({ name: 'Lavanderia Sol', owner: { name: 'Ana' } }),
            },
            service: {
                findMany: vi.fn().mockResolvedValue([
                    {
                        id: 'svc_cobertor',
                        name: 'Lavagem cobertor casal',
                        durationMinutes: 60,
                        price: { toNumber: () => 50 },
                        professionalProfileId: 'prof_1',
                        professionalProfile: { displayName: 'Coleta e Entrega' },
                        occupiesSchedule: true,
                    },
                ]),
            },
        };
        return { service: new TenantContextService(prisma as never), prisma };
    }

    it('carrega o catálogo de serviços ativos com o profissional e o preço em BRL', async () => {
        const { service, prisma } = makeService();
        const ctx = await service.getTenantContext('tenant_1');
        expect(ctx.catalog).toEqual([
            {
                serviceId: 'svc_cobertor',
                name: 'Lavagem cobertor casal',
                durationMinutes: 60,
                price: 'R$ 50,00',
                professionalProfileId: 'prof_1',
                professionalName: 'Coleta e Entrega',
                occupiesSchedule: true,
            },
        ]);
        expect(prisma.service.findMany).toHaveBeenCalledWith(
            expect.objectContaining({ where: { tenantId: 'tenant_1', isActive: true } }),
        );
    });

    it('usa o cache na segunda chamada', async () => {
        const { service, prisma } = makeService();
        await service.getTenantContext('tenant_1');
        await service.getTenantContext('tenant_1');
        expect(prisma.service.findMany).toHaveBeenCalledTimes(1);
    });
});
