import { PresenciaPoliciesService } from './presencia-policies.service';
import type { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import type { RedisService } from '@/shared/infrastructure/cache/redis.service';

function makeService(opts: {
    existing?: { id: string } | null;
    createImpl?: () => Promise<unknown>;
}) {
    const create = vi.fn(
        opts.createImpl ?? (() => Promise.resolve({ id: 'pol-1', tenantId: 't1' })),
    );
    const findUnique = vi.fn().mockResolvedValue(opts.existing ?? null);
    const prisma = {
        tenantPresenciaPolicy: { findUnique, create },
    } as unknown as PrismaService;
    const redis = { setJson: vi.fn().mockResolvedValue(undefined) } as unknown as RedisService;
    return { service: new PresenciaPoliciesService(prisma, redis), findUnique, create };
}

describe('PresenciaPoliciesService.ensureDefault', () => {
    it('não cria quando a política já existe (idempotente)', async () => {
        const { service, create } = makeService({ existing: { id: 'pol-1' } });
        await service.ensureDefault('t1');
        expect(create).not.toHaveBeenCalled();
    });

    it('cria a política default quando não existe', async () => {
        const { service, create } = makeService({ existing: null });
        await service.ensureDefault('t1');
        expect(create).toHaveBeenCalledTimes(1);
        expect(create).toHaveBeenCalledWith(
            expect.objectContaining({ data: expect.objectContaining({ tenantId: 't1' }) }),
        );
    });

    it('ignora corrida de provisionamento (P2002) sem lançar', async () => {
        const p2002 = Object.assign(new Error('unique constraint'), { code: 'P2002' });
        const { service } = makeService({
            existing: null,
            createImpl: () => Promise.reject(p2002),
        });
        await expect(service.ensureDefault('t1')).resolves.toBeUndefined();
    });

    it('propaga erros que não sejam violação de unicidade', async () => {
        const { service } = makeService({
            existing: null,
            createImpl: () => Promise.reject(new Error('db indisponível')),
        });
        await expect(service.ensureDefault('t1')).rejects.toThrow('db indisponível');
    });
});
