import { MembershipsService } from './memberships.service';

function buildPrisma(platformRole: string | null) {
    return {
        tenant: { findMany: vi.fn().mockResolvedValue([{ id: 't1' }, { id: 't2' }]) },
        user: {
            findUniqueOrThrow: vi.fn().mockResolvedValue({
                name: 'Ana',
                avatarUrl: null,
                platformAccess: platformRole ? { role: platformRole } : null,
            }),
        },
        membership: {
            upsert: vi.fn().mockResolvedValue({}),
            deleteMany: vi.fn().mockResolvedValue({ count: 2 }),
        },
        professionalProfile: { upsert: vi.fn().mockResolvedValue({}) },
        platformAccess: { findMany: vi.fn().mockResolvedValue([]) },
    };
}

describe('MembershipsService.syncSupportForUser', () => {
    it.each(['INTERNAL_ADMIN', 'INTERNAL_SUPPORT'])(
        '%s ganha SUPPORT em todos os tenants',
        async role => {
            const prisma = buildPrisma(role);

            await new MembershipsService(prisma as never).syncSupportForUser('u1');

            expect(prisma.membership.upsert).toHaveBeenCalledTimes(2);
            expect(prisma.membership.deleteMany).not.toHaveBeenCalled();
        },
    );

    it.each(['INTERNAL_BILLING', 'COPYWRITE', null])(
        '%s não ganha SUPPORT e perde os que tinha',
        async role => {
            const prisma = buildPrisma(role);

            await new MembershipsService(prisma as never).syncSupportForUser('u1');

            expect(prisma.membership.upsert).not.toHaveBeenCalled();
            expect(prisma.membership.deleteMany).toHaveBeenCalledWith({
                where: { userId: 'u1', role: 'SUPPORT' },
            });
        },
    );
});

describe('MembershipsService.syncSupportForTenant', () => {
    it('considera só Admin e Suporte', async () => {
        const prisma = buildPrisma(null);

        await new MembershipsService(prisma as never).syncSupportForTenant('t1');

        expect(prisma.platformAccess.findMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { role: { in: ['INTERNAL_ADMIN', 'INTERNAL_SUPPORT'] } },
            }),
        );
    });
});

describe('perfil profissional da equipe interna', () => {
    it('syncSupportForUser cria o perfil marcado como suporte (fora das listagens)', async () => {
        const prisma = buildPrisma('INTERNAL_SUPPORT');

        await new MembershipsService(prisma as never).syncSupportForUser('u1');

        expect(prisma.professionalProfile.upsert).toHaveBeenCalledWith(
            expect.objectContaining({
                create: expect.objectContaining({ isPlatformSupport: true }),
            }),
        );
    });

    it('syncSupportForTenant cria o perfil marcado como suporte', async () => {
        const prisma = buildPrisma(null);
        prisma.platformAccess.findMany.mockResolvedValue([
            { userId: 'u1', user: { name: 'Ana', avatarUrl: null } },
        ]);

        await new MembershipsService(prisma as never).syncSupportForTenant('t1');

        expect(prisma.professionalProfile.upsert).toHaveBeenCalledWith(
            expect.objectContaining({
                create: expect.objectContaining({ isPlatformSupport: true }),
            }),
        );
    });
});
