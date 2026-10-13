import { Logger, NotFoundException } from '@nestjs/common';
import { firebaseAuth } from '@/shared/infrastructure/auth/firebase.config';
import { findFirebaseAccountByEmail } from './application/firebase-accounts';
import { PlatformController } from './platform.controller';
import { PLATFORM_ROLES_KEY } from '@/shared/infrastructure/auth/platform-staff.guard';

vi.mock('@/shared/infrastructure/auth/firebase.config', () => ({
    firebaseAuth: vi.fn(),
}));
vi.mock('./application/firebase-accounts', () => ({
    findFirebaseAccountByEmail: vi.fn(),
}));

describe('PlatformController.getUserTenants', () => {
    it('retorna memberships ativas no formato ClientTenant', async () => {
        const joinedAt = new Date('2026-01-15T10:00:00Z');
        const prisma = {
            user: { findUnique: vi.fn().mockResolvedValue({ id: 'u1' }) },
            membership: {
                findMany: vi.fn().mockResolvedValue([
                    {
                        tenantId: 't1',
                        role: 'ADMIN',
                        isActive: true,
                        joinedAt,
                        tenant: { id: 't1', name: 'Studio X', slug: 'studio-x', isSandbox: false },
                    },
                ]),
            },
        };
        const controller = new PlatformController(prisma as never, {} as never, {} as never);

        const result = await controller.getUserTenants('fb-1');

        expect(prisma.user.findUnique).toHaveBeenCalledWith({
            where: { firebaseUid: 'fb-1' },
        });
        expect(prisma.membership.findMany).toHaveBeenCalledWith({
            where: { userId: 'u1', isActive: true },
            include: { tenant: true },
        });
        expect(result).toEqual([
            {
                tenantId: 't1',
                tenantName: 'Studio X',
                tenantSlug: 'studio-x',
                role: 'ADMIN',
                isActive: true,
                isSandbox: false,
                joinedAt,
            },
        ]);
    });

    it('usa fallbacks de nome/slug para tenants sandbox sem nome', async () => {
        const prisma = {
            user: { findUnique: vi.fn().mockResolvedValue({ id: 'u1' }) },
            membership: {
                findMany: vi.fn().mockResolvedValue([
                    {
                        tenantId: 'sandbox-tenant',
                        role: 'SUPPORT',
                        isActive: true,
                        joinedAt: null,
                        tenant: { id: 'sandbox-tenant', name: '', slug: null, isSandbox: true },
                    },
                ]),
            },
        };
        const controller = new PlatformController(prisma as never, {} as never, {} as never);

        const result = await controller.getUserTenants('fb-1');

        expect(result[0].tenantName).toBe('Sandbox');
        expect(result[0].tenantSlug).toBe('sandbox');
    });

    it('lança NotFoundException quando o usuário não existe', async () => {
        const prisma = {
            user: { findUnique: vi.fn().mockResolvedValue(null) },
        };
        const controller = new PlatformController(prisma as never, {} as never, {} as never);

        await expect(controller.getUserTenants('desconhecido')).rejects.toThrow(NotFoundException);
    });
});

describe('PlatformController.setTenantEntitlement', () => {
    it('ativa um tenant existente', async () => {
        const prisma = {
            entitlement: {
                findUnique: vi
                    .fn()
                    .mockResolvedValue({ tenantId: 't1', isActive: false, plan: 'essential' }),
                update: vi
                    .fn()
                    .mockResolvedValue({ tenantId: 't1', isActive: true, plan: 'essential' }),
            },
        };
        const controller = new PlatformController(prisma as never, {} as never, {} as never);

        const result = await controller.setTenantEntitlement('t1', { isActive: true });

        expect(prisma.entitlement.update).toHaveBeenCalledWith({
            where: { tenantId: 't1' },
            data: { isActive: true },
        });
        expect(result).toEqual({ id: 't1', isActive: true });
    });

    it('lança NotFoundException se o tenant não tem entitlement', async () => {
        const prisma = {
            entitlement: { findUnique: vi.fn().mockResolvedValue(null) },
        };
        const controller = new PlatformController(prisma as never, {} as never, {} as never);

        await expect(
            controller.setTenantEntitlement('inexistente', { isActive: true }),
        ).rejects.toThrow(NotFoundException);
    });
});

describe('PlatformController.getTenantMembers', () => {
    it('retorna membros ativos, excluindo SUPPORT', async () => {
        const joinedAt = new Date('2026-02-01T10:00:00Z');
        const prisma = {
            tenant: { findUnique: vi.fn().mockResolvedValue({ id: 't1' }) },
            membership: {
                findMany: vi.fn().mockResolvedValue([
                    {
                        role: 'ADMIN',
                        joinedAt,
                        user: {
                            id: 'u1',
                            name: 'Ana',
                            email: 'ana@ex.com',
                            phone: '+5511999999999',
                        },
                    },
                ]),
            },
        };
        const controller = new PlatformController(prisma as never, {} as never, {} as never);

        const result = await controller.getTenantMembers('t1');

        expect(prisma.membership.findMany).toHaveBeenCalledWith({
            where: { tenantId: 't1', isActive: true, role: { not: 'SUPPORT' } },
            include: { user: true },
        });
        expect(result).toEqual([
            {
                userId: 'u1',
                name: 'Ana',
                email: 'ana@ex.com',
                phone: '+5511999999999',
                role: 'ADMIN',
                joinedAt: joinedAt.toISOString(),
            },
        ]);
    });

    it('lança NotFoundException se o tenant não existe', async () => {
        const prisma = {
            tenant: { findUnique: vi.fn().mockResolvedValue(null) },
        };
        const controller = new PlatformController(prisma as never, {} as never, {} as never);

        await expect(controller.getTenantMembers('inexistente')).rejects.toThrow(NotFoundException);
    });
});

describe('PlatformController.listTenants', () => {
    afterEach(() => vi.restoreAllMocks());

    function buildController(overrides: {
        tenants?: unknown[];
        workspaces?: unknown[];
        firestoreThrows?: boolean;
    }) {
        const prisma = {
            tenant: {
                findMany: vi.fn().mockResolvedValue(overrides.tenants ?? []),
            },
        };
        const firestore = {
            listWorkspaces: overrides.firestoreThrows
                ? vi.fn().mockRejectedValue(new Error('firestore down'))
                : vi.fn().mockResolvedValue(overrides.workspaces ?? []),
        };
        const controller = new PlatformController(prisma as never, {} as never, firestore as never);
        // Silence expected error logs during the "Firestore indisponível" test.
        vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
        return { controller, prisma, firestore };
    }

    it('mapeia tenant ativo (entitlement.isActive true)', async () => {
        const { controller } = buildController({
            tenants: [
                {
                    id: 't1',
                    name: 'Comercio Teste',
                    slug: null,
                    isSandbox: false,
                    createdAt: new Date('2026-04-01T18:09:52.490Z'),
                    firestoreWorkspaceId: 'ws1',
                    owner: {
                        firebaseUid: 'uid1',
                        name: 'Fulano',
                        email: 'fulano@ex.com',
                        phone: '+5511999999999',
                    },
                    entitlement: { isActive: true, plan: 'essential' },
                },
            ],
        });

        const result = await controller.listTenants();

        expect(result).toEqual([
            {
                id: 't1',
                name: 'Comercio Teste',
                slug: null,
                isSandbox: false,
                status: 'active',
                owner: {
                    firebaseUid: 'uid1',
                    name: 'Fulano',
                    email: 'fulano@ex.com',
                    phone: '+5511999999999',
                },
                plan: 'essential',
                createdAt: '2026-04-01T18:09:52.490Z',
                firestoreWorkspaceId: 'ws1',
                memberCount: 0,
            },
        ]);
    });

    it('mapeia tenant inativo (entitlement.isActive false)', async () => {
        const { controller } = buildController({
            tenants: [
                {
                    id: 't2',
                    name: 'Sandbox',
                    slug: 'sandbox',
                    isSandbox: true,
                    createdAt: new Date('2026-06-16T03:42:39.901Z'),
                    firestoreWorkspaceId: null,
                    owner: {
                        firebaseUid: 'uid2',
                        name: 'Interno',
                        email: 'interno@presencia.com.br',
                        phone: null,
                    },
                    entitlement: { isActive: false, plan: 'pro' },
                },
            ],
        });

        const result = await controller.listTenants();

        expect(result[0].status).toBe('inactive');
    });

    it('tenant sem entitlement vira inactive com plan null', async () => {
        const { controller } = buildController({
            tenants: [
                {
                    id: 't3',
                    name: 'Sem Entitlement',
                    slug: null,
                    isSandbox: false,
                    createdAt: new Date('2026-01-01T00:00:00.000Z'),
                    firestoreWorkspaceId: null,
                    owner: { firebaseUid: 'uid3', name: 'X', email: 'x@ex.com', phone: null },
                    entitlement: null,
                },
            ],
        });

        const result = await controller.listTenants();

        expect(result[0].status).toBe('inactive');
        expect(result[0].plan).toBeNull();
    });

    it('inclui workspace pendente (sem Tenant.firestoreWorkspaceId correspondente)', async () => {
        vi.mocked(firebaseAuth).mockReturnValue({
            getUser: vi.fn().mockResolvedValue({
                uid: 'uid-pending',
                displayName: 'Cliente Pendente',
                email: 'pendente@ex.com',
                phoneNumber: '+5511988887777',
            }),
        } as never);

        const { controller } = buildController({
            tenants: [
                {
                    id: 't1',
                    name: 'Ativo',
                    slug: null,
                    isSandbox: false,
                    createdAt: new Date('2026-04-01T18:09:52.490Z'),
                    firestoreWorkspaceId: 'ws-active',
                    owner: { firebaseUid: 'uid1', name: 'A', email: 'a@ex.com', phone: null },
                    entitlement: { isActive: true, plan: 'essential' },
                },
            ],
            workspaces: [
                {
                    id: 'ws-active',
                    ownerId: 'uid1',
                    planId: 'essential',
                    createdAt: '2026-04-01T18:09:52.490Z',
                },
                {
                    id: 'ws-pending',
                    ownerId: 'uid-pending',
                    planId: 'essential',
                    createdAt: '2026-03-31T21:47:55.847Z',
                    onboarding: { businessName: 'Melhor Programador BR' },
                },
            ],
        });

        const result = await controller.listTenants();

        expect(result).toHaveLength(2);
        const pending = result.find(r => r.id === 'ws-pending');
        expect(pending).toEqual({
            id: 'ws-pending',
            name: 'Melhor Programador BR',
            slug: null,
            isSandbox: false,
            status: 'pending_activation',
            owner: {
                firebaseUid: 'uid-pending',
                name: 'Cliente Pendente',
                email: 'pendente@ex.com',
                phone: '+5511988887777',
            },
            plan: 'essential',
            createdAt: '2026-03-31T21:47:55.847Z',
            firestoreWorkspaceId: 'ws-pending',
            memberCount: 0,
        });
    });

    it('owner ausente no Firebase Auth: workspace pendente vem com owner null', async () => {
        vi.mocked(firebaseAuth).mockReturnValue({
            getUser: vi.fn().mockRejectedValue(new Error('user-not-found')),
        } as never);

        const { controller } = buildController({
            tenants: [],
            workspaces: [
                {
                    id: 'ws-orfao',
                    ownerId: 'uid-removido',
                    planId: 'essential',
                    createdAt: '2026-01-01T00:00:00.000Z',
                },
            ],
        });

        const result = await controller.listTenants();

        expect(result[0].owner).toBeNull();
    });

    it('workspace pendente sem createdAt (doc legado do ProvisionClientUseCase) não derruba a listagem', async () => {
        vi.mocked(firebaseAuth).mockReturnValue({
            getUser: vi.fn().mockRejectedValue(new Error('user-not-found')),
        } as never);

        const { controller } = buildController({
            tenants: [
                {
                    id: 't1',
                    name: 'Ativo',
                    slug: null,
                    isSandbox: false,
                    createdAt: new Date('2026-04-01T18:09:52.490Z'),
                    firestoreWorkspaceId: 'ws1',
                    owner: { firebaseUid: 'uid1', name: 'A', email: 'a@ex.com', phone: null },
                    entitlement: { isActive: true, plan: 'essential' },
                },
            ],
            workspaces: [
                {
                    id: 'ws-sem-createdAt',
                    ownerId: 'uid-sem-createdAt',
                    status: 'pending',
                    planId: 'essential',
                    onboarding: { businessName: 'Cliente Sem Data' },
                    // createdAt ausente de propósito: simula doc gravado pelo
                    // ProvisionClientUseCase (ui-admin), que não escreve createdAt.
                },
            ],
        });

        const result = await controller.listTenants();

        expect(result).toHaveLength(2);
        const pending = result.find(r => r.id === 'ws-sem-createdAt');
        expect(pending?.createdAt).toBe(new Date(0).toISOString());
    });

    it('Firestore indisponível: degrada para só os tenants do Postgres', async () => {
        const { controller } = buildController({
            tenants: [
                {
                    id: 't1',
                    name: 'Ativo',
                    slug: null,
                    isSandbox: false,
                    createdAt: new Date('2026-04-01T18:09:52.490Z'),
                    firestoreWorkspaceId: 'ws1',
                    owner: { firebaseUid: 'uid1', name: 'A', email: 'a@ex.com', phone: null },
                    entitlement: { isActive: true, plan: 'essential' },
                },
            ],
            firestoreThrows: true,
        });

        const result = await controller.listTenants();

        expect(result).toHaveLength(1);
        expect(result[0].id).toBe('t1');
    });

    it('traz a contagem de usuários do cliente (sem SUPPORT)', async () => {
        const { controller, prisma } = buildController({
            tenants: [
                {
                    id: 't1',
                    name: 'Studio X',
                    slug: 'studio-x',
                    isSandbox: false,
                    createdAt: new Date('2026-04-01T18:09:52.490Z'),
                    firestoreWorkspaceId: 'ws1',
                    owner: { firebaseUid: 'uid1', name: 'Ana', email: 'a@x.com', phone: null },
                    entitlement: { isActive: true, plan: 'pro' },
                    _count: { memberships: 3 },
                },
            ],
        });

        const result = await controller.listTenants();

        expect(prisma.tenant.findMany).toHaveBeenCalledWith({
            orderBy: { createdAt: 'desc' },
            include: {
                owner: true,
                entitlement: true,
                _count: {
                    select: {
                        memberships: {
                            where: {
                                isActive: true,
                                role: { in: ['ADMIN', 'RECEPTION', 'PROFESSIONAL'] },
                            },
                        },
                    },
                },
            },
        });
        expect(result[0].memberCount).toBe(3);
    });
});

describe('PlatformController: acesso por papel', () => {
    it('lista de clientes aceita também o Billing (Dashboard)', () => {
        expect(
            Reflect.getMetadata(PLATFORM_ROLES_KEY, PlatformController.prototype.listTenants),
        ).toEqual(['INTERNAL_ADMIN', 'INTERNAL_SUPPORT', 'INTERNAL_BILLING']);
    });

    it('demais rotas usam o padrão do PlatformStaffGuard (sem metadado)', () => {
        expect(
            Reflect.getMetadata(PLATFORM_ROLES_KEY, PlatformController.prototype.getTenantMembers),
        ).toBeUndefined();
    });
});

describe('PlatformController.grantRole', () => {
    function setup(dbUser: unknown) {
        const setCustomUserClaims = vi.fn().mockResolvedValue(undefined);
        vi.mocked(firebaseAuth).mockReturnValue({
            getUser: vi.fn().mockResolvedValue({
                uid: 'fb-1',
                email: 'ana@presencia.com.br',
                displayName: 'Ana',
                phoneNumber: undefined,
                customClaims: {},
            }),
            setCustomUserClaims,
        } as never);
        const prisma = {
            user: {
                findUnique: vi.fn().mockResolvedValue(dbUser),
                create: vi.fn().mockResolvedValue({ id: 'u-new' }),
            },
            platformAccess: { upsert: vi.fn().mockResolvedValue({}) },
        };
        const memberships = { syncSupportForUser: vi.fn().mockResolvedValue(undefined) };
        const controller = new PlatformController(
            prisma as never,
            memberships as never,
            {} as never,
        );
        return { controller, prisma, memberships };
    }

    it('cria o usuário no Postgres quando ainda não existe', async () => {
        const { controller, prisma, memberships } = setup(null);

        await controller.grantRole('fb-1', { role: 'INTERNAL_SUPPORT' }, { userId: 'admin-1' });

        expect(prisma.user.create).toHaveBeenCalledWith({
            data: {
                firebaseUid: 'fb-1',
                email: 'ana@presencia.com.br',
                name: 'Ana',
                phone: null,
                isFounder: false,
            },
        });
        expect(prisma.platformAccess.upsert).toHaveBeenCalledWith(
            expect.objectContaining({ where: { userId: 'u-new' } }),
        );
        expect(memberships.syncSupportForUser).toHaveBeenCalledWith('u-new');
    });

    it('reaproveita o usuário existente', async () => {
        const { controller, prisma, memberships } = setup({ id: 'u-1' });

        await controller.grantRole('fb-1', { role: 'INTERNAL_BILLING' }, { userId: 'admin-1' });

        expect(prisma.user.create).not.toHaveBeenCalled();
        expect(memberships.syncSupportForUser).toHaveBeenCalledWith('u-1');
    });
});

describe('PlatformController.updateTenant', () => {
    it('delega ao serviço de edição e devolve o resultado', async () => {
        const result = { tenantId: 't1', name: 'Novo', plan: 'pro', owner: {} };
        const updater = { update: vi.fn().mockResolvedValue(result) };
        const controller = new PlatformController(
            {} as never,
            {} as never,
            {} as never,
            {} as never,
            {} as never,
            updater as never,
        );

        const body = { businessName: 'Novo', owner: { phone: null } };
        await expect(controller.updateTenant('t1', body as never)).resolves.toBe(result);
        expect(updater.update).toHaveBeenCalledWith('t1', body);
    });

    it('usa o acesso padrão da equipe (Admin e Suporte), sem @PlatformRoles', () => {
        expect(
            Reflect.getMetadata(PLATFORM_ROLES_KEY, PlatformController.prototype.updateTenant),
        ).toBeUndefined();
    });
});

describe('PlatformController.lookupAccount', () => {
    const controller = () => new PlatformController({} as never, {} as never, {} as never);

    it('e-mail com conta: devolve de quem é (sem expor o uid)', async () => {
        vi.mocked(findFirebaseAccountByEmail).mockResolvedValue({
            uid: 'fb-9',
            name: 'Cesar Pisa',
            email: 'pisa.cesar@presencia.com.br',
        });

        await expect(
            controller().lookupAccount({ email: 'Pisa.Cesar@presencia.com.br' }),
        ).resolves.toEqual({
            exists: true,
            name: 'Cesar Pisa',
            email: 'pisa.cesar@presencia.com.br',
        });
        expect(findFirebaseAccountByEmail).toHaveBeenCalledWith('Pisa.Cesar@presencia.com.br');
    });

    it('e-mail sem conta', async () => {
        vi.mocked(findFirebaseAccountByEmail).mockResolvedValue(null);

        await expect(controller().lookupAccount({ email: 'livre@x.com' })).resolves.toEqual({
            exists: false,
        });
    });

    it('usa o acesso padrão da equipe (Admin e Suporte)', () => {
        expect(
            Reflect.getMetadata(PLATFORM_ROLES_KEY, PlatformController.prototype.lookupAccount),
        ).toBeUndefined();
    });
});
