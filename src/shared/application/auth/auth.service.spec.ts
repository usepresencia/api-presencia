import { describe, it, expect, vi } from 'vitest';
import { BadRequestException, ForbiddenException, Logger } from '@nestjs/common';
import { AuthService } from './auth.service';
import { firebaseAuth } from '@/shared/infrastructure/auth/firebase.config';

vi.mock('@/shared/infrastructure/auth/firebase.config', () => ({
    firebaseAuth: vi.fn(),
}));

describe('AuthService.setupPassword', () => {
    it('atualiza a senha via Admin SDK e retorna a sessão bootstrap', async () => {
        const updateUser = vi.fn().mockResolvedValue(undefined);
        vi.mocked(firebaseAuth).mockReturnValue({ updateUser } as never);

        const service = new AuthService(
            {} as never, // PrismaService
            {} as never, // ContactLinkerService
            {} as never, // FirestoreService
            {} as never, // ConfigService
            {} as never, // EventEmitter2
        );

        const sessionResult = { user: { id: 'u1' }, tenants: [], isFirstLogin: false };
        const createSessionSpy = vi
            .spyOn(service, 'createSession')
            .mockResolvedValue(sessionResult as never);

        const user = { userId: 'u1', firebaseUid: 'fb-1' } as never;
        const result = await service.setupPassword(user, 'senha-nova-123');

        expect(updateUser).toHaveBeenCalledWith('fb-1', { password: 'senha-nova-123' });
        expect(createSessionSpy).toHaveBeenCalledWith(user);
        expect(result).toBe(sessionResult);
    });

    it('lança BadRequestException quando Firebase rejeita com auth/invalid-password', async () => {
        const firebaseError = Object.assign(new Error('weak'), { code: 'auth/invalid-password' });
        const updateUser = vi.fn().mockRejectedValue(firebaseError);
        vi.mocked(firebaseAuth).mockReturnValue({ updateUser } as never);

        const service = new AuthService(
            {} as never,
            {} as never,
            {} as never,
            {} as never,
            {} as never,
        );

        const createSessionSpy = vi.spyOn(service, 'createSession').mockResolvedValue({} as never);

        const user = { userId: 'u1', firebaseUid: 'fb-1' } as never;
        await expect(service.setupPassword(user, 'fraca')).rejects.toThrow(BadRequestException);
        expect(createSessionSpy).not.toHaveBeenCalled();
    });

    it('lança ForbiddenException quando Firebase rejeita com auth/user-disabled', async () => {
        const firebaseError = Object.assign(new Error('disabled'), { code: 'auth/user-disabled' });
        const updateUser = vi.fn().mockRejectedValue(firebaseError);
        vi.mocked(firebaseAuth).mockReturnValue({ updateUser } as never);

        const service = new AuthService(
            {} as never,
            {} as never,
            {} as never,
            {} as never,
            {} as never,
        );

        const createSessionSpy = vi.spyOn(service, 'createSession').mockResolvedValue({} as never);

        const user = { userId: 'u1', firebaseUid: 'fb-1' } as never;
        await expect(service.setupPassword(user, 'qualquer')).rejects.toThrow(ForbiddenException);
        expect(createSessionSpy).not.toHaveBeenCalled();
    });

    it('propaga o erro original para erros sem código Firebase reconhecido', async () => {
        const originalError = new Error('boom');
        const updateUser = vi.fn().mockRejectedValue(originalError);
        vi.mocked(firebaseAuth).mockReturnValue({ updateUser } as never);

        const service = new AuthService(
            {} as never,
            {} as never,
            {} as never,
            {} as never,
            {} as never,
        );

        const createSessionSpy = vi.spyOn(service, 'createSession').mockResolvedValue({} as never);

        const user = { userId: 'u1', firebaseUid: 'fb-1' } as never;
        await expect(service.setupPassword(user, 'qualquer')).rejects.toBe(originalError);
        expect(createSessionSpy).not.toHaveBeenCalled();
    });
});

/**
 * Monta os mocks usados por setupFirstLogin: firestore + transação Prisma.
 * tx.user.findUnique diferencia a busca do owner real (by firebaseUid) da
 * busca do nome para o ProfessionalProfile (by id).
 */
function buildSetupFirstLoginMocks(overrides: {
    workspaceOwnerId: string;
    membershipRole?: string;
    ownerUserRow?: { id: string; name: string } | null;
    workspaceStatus?: string;
    takenSlugs?: string[];
}) {
    const tx = {
        tenant: {
            upsert: vi.fn().mockResolvedValue({ id: 'workspace-1' }),
            findMany: vi
                .fn()
                .mockResolvedValue((overrides.takenSlugs ?? []).map(slug => ({ slug }))),
        },
        membership: {
            upsert: vi.fn().mockResolvedValue({}),
        },
        entitlement: {
            upsert: vi.fn().mockResolvedValue({}),
        },
        user: {
            findUnique: vi
                .fn()
                .mockImplementation((args: { where: { firebaseUid?: string; id?: string } }) => {
                    if (args.where.firebaseUid) {
                        return overrides.ownerUserRow ?? null;
                    }
                    if (args.where.id) {
                        return { name: 'Usuário Logado' };
                    }
                    return null;
                }),
        },
        professionalProfile: {
            upsert: vi.fn().mockResolvedValue({ id: 'profile-1' }),
        },
        address: {
            findFirst: vi.fn().mockResolvedValue(null),
        },
    };

    const prisma = {
        $transaction: vi.fn().mockImplementation((cb: (tx: unknown) => unknown) => cb(tx)),
    };

    const firestore = {
        getWorkspaceById: vi.fn().mockResolvedValue({
            ownerId: overrides.workspaceOwnerId,
            status: overrides.workspaceStatus ?? 'active',
            planId: 'essential',
            onboarding: { businessName: 'Negócio Teste' },
        }),
    };

    const eventEmitter = { emit: vi.fn() };

    const service = new AuthService(
        prisma as never,
        {} as never, // ContactLinkerService
        firestore as never,
        {} as never, // ConfigService
        eventEmitter as never,
    );

    const fsUser = {
        workspaceId: 'workspace-1',
        activationStatus: 'completed',
        membershipRole: overrides.membershipRole,
    };

    return { service, tx, prisma, firestore, eventEmitter, fsUser };
}

/** setupFirstLogin é privado; acessado via cast para pinar seu comportamento interno. */
function callSetupFirstLogin(service: AuthService, fsUser: unknown, userId: string): Promise<void> {
    return (
        service as unknown as { setupFirstLogin: (u: unknown, id: string) => Promise<void> }
    ).setupFirstLogin(fsUser, userId);
}

describe('AuthService.setupFirstLogin', () => {
    it('gera o slug do tenant a partir do nome do negócio', async () => {
        const { service, tx, fsUser } = buildSetupFirstLoginMocks({
            workspaceOwnerId: 'owner-fb-uid',
            takenSlugs: ['negocio-teste'],
        });

        await callSetupFirstLogin(service, fsUser, 'user-1');

        expect(tx.tenant.upsert).toHaveBeenCalledWith(
            expect.objectContaining({
                create: expect.objectContaining({ slug: 'negocio-teste-2' }),
                update: {},
            }),
        );
    });

    it('usa role ADMIN quando fsUser.membershipRole não está definido', async () => {
        const { service, tx, fsUser } = buildSetupFirstLoginMocks({
            workspaceOwnerId: 'owner-fb-uid',
        });

        await callSetupFirstLogin(service, fsUser, 'user-1');

        expect(tx.membership.upsert).toHaveBeenCalledWith(
            expect.objectContaining({
                create: expect.objectContaining({ role: 'ADMIN' }),
            }),
        );
    });

    it('usa role RECEPTION quando fsUser.membershipRole é RECEPTION', async () => {
        const { service, tx, fsUser } = buildSetupFirstLoginMocks({
            workspaceOwnerId: 'owner-fb-uid',
            membershipRole: 'RECEPTION',
        });

        await callSetupFirstLogin(service, fsUser, 'funcionario-user-id');

        expect(tx.membership.upsert).toHaveBeenCalledWith(
            expect.objectContaining({
                create: expect.objectContaining({ role: 'RECEPTION' }),
            }),
        );
    });

    it('faz fallback para RECEPTION e registra warning quando fsUser.membershipRole é um valor não reconhecido', async () => {
        const warnSpy = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
        const { service, tx, fsUser } = buildSetupFirstLoginMocks({
            workspaceOwnerId: 'owner-fb-uid',
            membershipRole: 'OWNER',
        });

        await callSetupFirstLogin(service, fsUser, 'user-1');

        expect(tx.membership.upsert).toHaveBeenCalledWith(
            expect.objectContaining({
                create: expect.objectContaining({ role: 'RECEPTION' }),
            }),
        );
        expect(warnSpy).toHaveBeenCalledOnce();
        expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('OWNER'));
    });

    it('ownerUserId do tenant criado vem do owner real do workspace, não de quem está logando', async () => {
        const { service, tx, fsUser } = buildSetupFirstLoginMocks({
            workspaceOwnerId: 'owner-fb-uid',
            membershipRole: 'RECEPTION',
            ownerUserRow: { id: 'owner-user-id', name: 'Gestor Real' },
        });

        // Funcionario RECEPTION é o primeiro a logar; tenant ainda não existe.
        await callSetupFirstLogin(service, fsUser, 'funcionario-user-id');

        expect(tx.tenant.upsert).toHaveBeenCalledWith(
            expect.objectContaining({
                create: expect.objectContaining({ ownerUserId: 'owner-user-id' }),
            }),
        );
        const call = tx.tenant.upsert.mock.calls[0][0];
        expect(call.create.ownerUserId).not.toBe('funcionario-user-id');
    });

    it('faz fallback para o userId logando quando o owner real ainda não tem User no Postgres', async () => {
        const { service, tx, fsUser } = buildSetupFirstLoginMocks({
            workspaceOwnerId: 'owner-fb-uid',
            membershipRole: 'RECEPTION',
            ownerUserRow: null,
        });

        await callSetupFirstLogin(service, fsUser, 'funcionario-user-id');

        expect(tx.tenant.upsert).toHaveBeenCalledWith(
            expect.objectContaining({
                create: expect.objectContaining({ ownerUserId: 'funcionario-user-id' }),
            }),
        );
    });

    it('cria o Entitlement como ativo quando o workspace está em trial', async () => {
        const { service, tx, fsUser } = buildSetupFirstLoginMocks({
            workspaceOwnerId: 'owner-fb-uid',
            workspaceStatus: 'trial',
        });

        await callSetupFirstLogin(service, fsUser, 'user-1');

        expect(tx.entitlement.upsert).toHaveBeenCalledWith(
            expect.objectContaining({
                create: expect.objectContaining({ isActive: true }),
                update: expect.objectContaining({ isActive: true }),
            }),
        );
    });

    it('cria o Entitlement como inativo para status de workspace desconhecidos', async () => {
        const { service, tx, fsUser } = buildSetupFirstLoginMocks({
            workspaceOwnerId: 'owner-fb-uid',
            workspaceStatus: 'canceled',
        });

        await callSetupFirstLogin(service, fsUser, 'user-1');

        expect(tx.entitlement.upsert).toHaveBeenCalledWith(
            expect.objectContaining({
                create: expect.objectContaining({ isActive: false }),
                update: expect.objectContaining({ isActive: false }),
            }),
        );
    });
});

describe('AuthService.createSession (usuário regular)', () => {
    it('surfaces entitlement.plan por tenant, com null quando não há entitlement', async () => {
        const memberships = [
            {
                tenantId: 'tenant-1',
                role: 'ADMIN',
                isActive: true,
                joinedAt: new Date('2026-01-01T00:00:00.000Z'),
                tenant: {
                    id: 'tenant-1',
                    name: 'Tenant Com Plano',
                    slug: 'tenant-1',
                    isSandbox: false,
                    entitlement: { plan: 'pro' },
                },
            },
            {
                tenantId: 'tenant-2',
                role: 'RECEPTION',
                isActive: true,
                joinedAt: new Date('2026-01-02T00:00:00.000Z'),
                tenant: {
                    id: 'tenant-2',
                    name: 'Tenant Sem Plano',
                    slug: 'tenant-2',
                    isSandbox: false,
                    entitlement: null,
                },
            },
        ];

        const prisma = {
            membership: { findMany: vi.fn().mockResolvedValue(memberships) },
            tenant: { findUnique: vi.fn().mockResolvedValue(null) },
        };
        const firestore = {
            getFirestoreUser: vi.fn().mockResolvedValue({ activationStatus: 'completed' }),
        };
        const contactLinker = { linkByUserIdentity: vi.fn().mockResolvedValue(undefined) };

        const service = new AuthService(
            prisma as never,
            contactLinker as never,
            firestore as never,
            {} as never, // ConfigService
            { emit: vi.fn() } as never, // EventEmitter2
        );

        const user = {
            isPlatformUser: false as const,
            userId: 'user-1',
            firebaseUid: 'fb-1',
            email: 'user@example.com',
            name: 'Usuário',
            avatarUrl: null,
            phone: null,
            isFounder: false,
            activationCompleted: true,
            memberships: [],
        };

        const result = await service.createSession(user as never);

        expect(result.tenants).toEqual([
            expect.objectContaining({ tenantId: 'tenant-1', plan: 'pro' }),
            expect.objectContaining({ tenantId: 'tenant-2', plan: null }),
        ]);
    });

    it('a sessão diz se o usuário tem acesso ao Kontal', async () => {
        const service = new AuthService(
            {
                membership: { findMany: vi.fn().mockResolvedValue([]) },
                tenant: { findUnique: vi.fn().mockResolvedValue(null) },
            } as never,
            { linkByUserIdentity: vi.fn().mockResolvedValue(undefined) } as never,
            {
                getFirestoreUser: vi.fn().mockResolvedValue({ activationStatus: 'completed' }),
            } as never,
            {} as never,
            { emit: vi.fn() } as never,
        );
        const result = await service.createSession({
            isPlatformUser: false,
            userId: 'user-1',
            firebaseUid: 'fb-1',
            email: 'convidado@example.com',
            name: 'Convidado',
            avatarUrl: null,
            phone: null,
            isFounder: false,
            activationCompleted: true,
            hasKontalAccess: true,
            memberships: [],
        } as never);
        expect(result.user).toMatchObject({ hasKontalAccess: true });
    });

    it('convidado só do Kontal, sem ativação do Presencia, recebe a sessão sem empresas', async () => {
        const getUserMemberships = vi.fn().mockResolvedValue([]);
        const service = new AuthService(
            {
                membership: { findMany: vi.fn().mockResolvedValue([]) },
                tenant: { findUnique: vi.fn().mockResolvedValue(null) },
            } as never,
            { linkByUserIdentity: vi.fn().mockResolvedValue(undefined) } as never,
            { getFirestoreUser: vi.fn().mockResolvedValue(null) } as never,
            {} as never,
            { emit: vi.fn() } as never,
        );
        const setupFirstLogin = vi.spyOn(service as never, 'setupFirstLogin' as never);
        vi.spyOn(service, 'getUserMemberships').mockImplementation(getUserMemberships);
        const result = await service.createSession({
            isPlatformUser: false,
            userId: 'user-2',
            firebaseUid: 'fb-2',
            email: 'convidado@example.com',
            name: 'Convidado',
            avatarUrl: null,
            phone: null,
            isFounder: false,
            activationCompleted: false,
            hasKontalAccess: true,
            memberships: [],
        } as never);
        expect(result).toMatchObject({
            user: { hasKontalAccess: true },
            tenants: [],
            isFirstLogin: false,
        });
        expect(setupFirstLogin).not.toHaveBeenCalled();
    });

    it('o auto-heal da ativação mantém as outras claims da conta', async () => {
        const getUser = vi.fn().mockResolvedValue({
            customClaims: { kontalMemberships: [{ companyId: 'c1', role: 'OWNER' }] },
        });
        const setCustomUserClaims = vi.fn().mockResolvedValue(undefined);
        vi.mocked(firebaseAuth).mockReturnValue({ getUser, setCustomUserClaims } as never);
        const service = new AuthService(
            {
                membership: { findMany: vi.fn().mockResolvedValue([]) },
                tenant: { findUnique: vi.fn().mockResolvedValue(null) },
            } as never,
            { linkByUserIdentity: vi.fn().mockResolvedValue(undefined) } as never,
            {
                getFirestoreUser: vi.fn().mockResolvedValue({ activationStatus: 'completed' }),
            } as never,
            {} as never,
            { emit: vi.fn() } as never,
        );
        vi.spyOn(service, 'getUserMemberships').mockResolvedValue([{ tenantId: 't1' }] as never);
        vi.spyOn(service as never, 'syncEntitlement' as never).mockResolvedValue(
            undefined as never,
        );
        await service
            .createSession({
                isPlatformUser: false,
                userId: 'user-3',
                firebaseUid: 'fb-3',
                email: 'dono@example.com',
                name: 'Dono',
                avatarUrl: null,
                phone: null,
                isFounder: false,
                activationCompleted: false,
                memberships: [],
            } as never)
            .catch(() => undefined);
        expect(setCustomUserClaims).toHaveBeenCalledWith('fb-3', {
            kontalMemberships: [{ companyId: 'c1', role: 'OWNER' }],
            activationCompleted: true,
        });
    });

    it('quem comprou o Presencia e também foi convidado no Kontal ainda ganha o tenant no primeiro login', async () => {
        const service = new AuthService(
            {
                membership: { findMany: vi.fn().mockResolvedValue([]) },
                tenant: { findUnique: vi.fn().mockResolvedValue(null) },
            } as never,
            { linkByUserIdentity: vi.fn().mockResolvedValue(undefined) } as never,
            {
                getFirestoreUser: vi.fn().mockResolvedValue({ activationStatus: 'completed' }),
            } as never,
            {} as never,
            { emit: vi.fn() } as never,
        );
        vi.spyOn(service, 'getUserMemberships').mockResolvedValue([]);
        const setupFirstLogin = vi
            .spyOn(service as never, 'setupFirstLogin' as never)
            .mockResolvedValue(undefined as never);
        await service
            .createSession({
                isPlatformUser: false,
                userId: 'user-4',
                firebaseUid: 'fb-4',
                email: 'comprador@example.com',
                name: 'Comprador',
                avatarUrl: null,
                phone: null,
                isFounder: false,
                activationCompleted: true,
                hasKontalAccess: true,
                memberships: [],
            } as never)
            .catch(() => undefined);
        expect(setupFirstLogin).toHaveBeenCalled();
    });
});
