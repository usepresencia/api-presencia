import { CodedHttpException } from '@/shared/domain/errors/error-codes';
import {
    discardCreatedAccount,
    ensureFirebaseAccount,
    markAccountActivated,
    sendActivationEmail,
} from './firebase-accounts';
import { PlatformMembersService } from './platform-members.service';

vi.mock('./firebase-accounts', () => ({
    ensureFirebaseAccount: vi.fn(),
    markAccountActivated: vi.fn(),
    discardCreatedAccount: vi.fn(),
    sendActivationEmail: vi.fn(),
}));

const joinedAt = new Date('2026-10-01T12:00:00.000Z');
const tenant = { id: 't1', name: 'Studio X', slug: 'studio-x', firestoreWorkspaceId: 'ws-1' };
const user = {
    id: 'u-1',
    firebaseUid: 'fb-1',
    name: 'Bia',
    email: 'bia@x.com',
    phone: null,
};
const row = (role: string, extra: Record<string, unknown> = {}) => ({
    tenantId: 't1',
    userId: 'u-1',
    role,
    isActive: true,
    joinedAt,
    user,
    tenant,
    ...extra,
});

function build(
    options: {
        existing?: unknown;
        adminCount?: number;
        accountCreated?: boolean;
        tenantRow?: unknown;
        kontalFails?: boolean;
    } = {},
) {
    vi.mocked(ensureFirebaseAccount).mockResolvedValue({
        uid: 'fb-1',
        created: options.accountCreated ?? true,
    });
    vi.mocked(markAccountActivated).mockResolvedValue(undefined);
    vi.mocked(discardCreatedAccount).mockResolvedValue(undefined);
    vi.mocked(sendActivationEmail).mockResolvedValue(true);

    const db = {
        tenant: { findUnique: vi.fn().mockResolvedValue(options.tenantRow ?? tenant) },
        user: { upsert: vi.fn().mockResolvedValue(user) },
        membership: {
            findUnique: vi.fn().mockResolvedValue(options.existing ?? null),
            findMany: vi.fn().mockResolvedValue([row('RECEPTION')]),
            count: vi.fn().mockResolvedValue(options.adminCount ?? 2),
            create: vi.fn().mockResolvedValue(row('RECEPTION')),
            update: vi
                .fn()
                .mockImplementation(({ data }: { data: { role?: string } }) =>
                    Promise.resolve(row(data.role ?? 'RECEPTION')),
                ),
        },
        professionalProfile: { upsert: vi.fn().mockResolvedValue({}) },
    };
    const prisma = {
        ...db,
        $transaction: vi
            .fn()
            .mockImplementation((arg: unknown) =>
                typeof arg === 'function'
                    ? (arg as (t: unknown) => unknown)(db)
                    : Promise.all(arg as unknown[]),
            ),
    };
    const firestore = {
        getFirestoreUser: vi.fn().mockResolvedValue(null),
        getWorkspaceById: vi.fn().mockResolvedValue(null),
        createUserDocIfMissing: vi.fn().mockResolvedValue(true),
        deleteUserDoc: vi.fn().mockResolvedValue(undefined),
    };
    const config = { get: vi.fn().mockReturnValue('web-key') };
    const kontal = { grantAccess: vi.fn().mockResolvedValue(undefined) };
    if (options.kontalFails) kontal.grantAccess.mockRejectedValue(new Error('Kontal fora do ar'));
    const service = new PlatformMembersService(
        prisma as never,
        firestore as never,
        config as never,
        kontal as never,
    );
    return { service, db, firestore, kontal };
}

beforeEach(() => vi.clearAllMocks());

describe('PlatformMembersService.list', () => {
    it('filtra papéis atribuíveis, cliente e busca, com paginação', async () => {
        const { service, db } = build();

        const result = await service.list({ tenantId: 't1', q: 'bia', page: 2, pageSize: 10 });

        const where = {
            isActive: true,
            role: { in: ['ADMIN', 'RECEPTION', 'PROFESSIONAL'] },
            tenantId: 't1',
            user: {
                OR: [
                    { name: { contains: 'bia', mode: 'insensitive' } },
                    { email: { contains: 'bia', mode: 'insensitive' } },
                ],
            },
        };
        expect(db.membership.findMany).toHaveBeenCalledWith({
            where,
            include: { user: true, tenant: true },
            orderBy: [
                { joinedAt: { sort: 'desc', nulls: 'last' } },
                { createdAt: 'desc' },
                { tenantId: 'asc' },
                { userId: 'asc' },
            ],
            skip: 10,
            take: 10,
        });
        expect(db.membership.count).toHaveBeenCalledWith({ where });
        expect(result.items[0]).toEqual({
            tenantId: 't1',
            tenantName: 'Studio X',
            tenantSlug: 'studio-x',
            userId: 'u-1',
            firebaseUid: 'fb-1',
            name: 'Bia',
            email: 'bia@x.com',
            phone: null,
            role: 'RECEPTION',
            joinedAt: '2026-10-01T12:00:00.000Z',
        });
        expect(result).toMatchObject({ total: 2, page: 2, pageSize: 10 });
    });

    it('sem joinedAt (dono que entrou pela compra), usa a data do vínculo', async () => {
        const { service, db } = build();
        db.membership.findMany.mockResolvedValue([
            row('ADMIN', { joinedAt: null, createdAt: new Date('2026-09-01T10:00:00.000Z') }),
        ]);

        const result = await service.list({});

        expect(result.items[0].joinedAt).toBe('2026-09-01T10:00:00.000Z');
    });

    it('limita pageSize a 100 e usa role exato quando filtrado', async () => {
        const { service, db } = build();

        const result = await service.list({ role: 'ADMIN', pageSize: 500 });

        expect(db.membership.findMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { isActive: true, role: 'ADMIN' },
                take: 100,
                skip: 0,
            }),
        );
        expect(result.pageSize).toBe(100);
    });
});

describe('PlatformMembersService.add', () => {
    it('cria conta, users/{uid}, vínculo e envia e-mail', async () => {
        const { service, db, firestore } = build();

        const result = await service.add('t1', {
            name: 'Bia',
            email: ' Bia@X.com ',
            role: 'RECEPTION',
        });

        expect(ensureFirebaseAccount).toHaveBeenCalledWith({ email: 'bia@x.com', name: 'Bia' });
        expect(firestore.createUserDocIfMissing).toHaveBeenCalledWith('fb-1', {
            workspaceId: 'ws-1',
        });
        expect(markAccountActivated).toHaveBeenCalledWith('fb-1');
        expect(db.user.upsert).toHaveBeenCalledWith({
            where: { firebaseUid: 'fb-1' },
            create: { firebaseUid: 'fb-1', email: 'bia@x.com', name: 'Bia', isFounder: false },
            update: {},
        });
        expect(db.membership.create).toHaveBeenCalledWith({
            data: expect.objectContaining({ tenantId: 't1', userId: 'u-1', role: 'RECEPTION' }),
            include: { user: true, tenant: true },
        });
        expect(db.professionalProfile.upsert).toHaveBeenCalled();
        expect(result).toMatchObject({ accountCreated: true, activationEmailSent: true });
    });

    it('conta existente: não ativa claim nem envia e-mail', async () => {
        const { service } = build({ accountCreated: false });

        const result = await service.add('t1', { name: 'Bia', email: 'bia@x.com', role: 'ADMIN' });

        expect(markAccountActivated).not.toHaveBeenCalled();
        expect(sendActivationEmail).not.toHaveBeenCalled();
        expect(result.activationEmailSent).toBe(false);
    });

    it('cliente inexistente: TENANT_NOT_FOUND', async () => {
        const { service, db } = build();
        db.tenant.findUnique.mockResolvedValue(null);

        const err = await service
            .add('tx', { name: 'Bia', email: 'bia@x.com', role: 'ADMIN' })
            .catch((e: unknown) => e);

        expect((err as CodedHttpException).code).toBe('TENANT_NOT_FOUND');
        expect(ensureFirebaseAccount).not.toHaveBeenCalled();
    });

    it('já é membro ativo: MEMBER_ALREADY_EXISTS e desfaz a conta nova', async () => {
        const { service, firestore } = build({ existing: row('RECEPTION') });

        const err = await service
            .add('t1', { name: 'Bia', email: 'bia@x.com', role: 'ADMIN' })
            .catch((e: unknown) => e);

        expect((err as CodedHttpException).code).toBe('MEMBER_ALREADY_EXISTS');
        expect((err as CodedHttpException).getStatus()).toBe(409);
        expect(firestore.deleteUserDoc).toHaveBeenCalledWith('fb-1');
        expect(discardCreatedAccount).toHaveBeenCalledWith({ uid: 'fb-1', created: true });
    });

    it('conta com compra aguardando o primeiro acesso: 409 PENDING_PURCHASE', async () => {
        const { service, db, firestore } = build({ accountCreated: false });
        firestore.getFirestoreUser.mockResolvedValue({ workspaceId: 'ws-buy' });
        firestore.getWorkspaceById.mockResolvedValue({ ownerId: 'fb-1', status: 'active' });
        db.tenant.findUnique.mockImplementation(({ where }: { where: { id?: string } }) =>
            Promise.resolve(where.id ? tenant : null),
        );

        const err = await service
            .add('t1', { name: 'Bia', email: 'bia@x.com', role: 'ADMIN' })
            .catch((e: unknown) => e);

        expect((err as CodedHttpException).code).toBe('PENDING_PURCHASE');
        expect(db.membership.create).not.toHaveBeenCalled();
    });

    it('vínculo inativo é reativado com o papel novo', async () => {
        const { service, db } = build({ existing: row('PROFESSIONAL', { isActive: false }) });

        await service.add('t1', { name: 'Bia', email: 'bia@x.com', role: 'ADMIN' });

        expect(db.membership.update).toHaveBeenCalledWith({
            where: { tenantId_userId: { tenantId: 't1', userId: 'u-1' } },
            data: { role: 'ADMIN', isActive: true, joinedAt: expect.any(Date) },
            include: { user: true, tenant: true },
        });
        expect(db.membership.create).not.toHaveBeenCalled();
    });

    it('equipe interna com vínculo SUPPORT vira membro de verdade', async () => {
        const { service, db } = build({ existing: row('SUPPORT'), accountCreated: false });

        await service.add('t1', { name: 'Bia', email: 'bia@x.com', role: 'RECEPTION' });

        expect(db.membership.update).toHaveBeenCalledWith(
            expect.objectContaining({ data: expect.objectContaining({ role: 'RECEPTION' }) }),
        );
    });

    it('equipe interna convertida passa a aparecer como profissional', async () => {
        const { service, db } = build({ existing: row('SUPPORT'), accountCreated: false });

        await service.add('t1', { name: 'Bia', email: 'bia@x.com', role: 'PROFESSIONAL' });

        expect(db.professionalProfile.upsert).toHaveBeenCalledWith(
            expect.objectContaining({ update: { isPlatformSupport: false } }),
        );
    });

    it('membro novo não mexe no perfil existente', async () => {
        const { service, db } = build();

        await service.add('t1', { name: 'Bia', email: 'bia@x.com', role: 'RECEPTION' });

        expect(db.professionalProfile.upsert).toHaveBeenCalledWith(
            expect.objectContaining({ update: {} }),
        );
    });
});

describe('PlatformMembersService.changeRole e remove', () => {
    it('troca o papel', async () => {
        const { service, db } = build({ existing: row('RECEPTION') });

        const member = await service.changeRole('t1', 'u-1', 'PROFESSIONAL');

        expect(db.membership.update).toHaveBeenCalledWith({
            where: { tenantId_userId: { tenantId: 't1', userId: 'u-1' } },
            data: { role: 'PROFESSIONAL' },
            include: { user: true, tenant: true },
        });
        expect(member.role).toBe('PROFESSIONAL');
    });

    it('não rebaixa o último administrador', async () => {
        const { service, db } = build({ existing: row('ADMIN'), adminCount: 1 });

        const err = await service.changeRole('t1', 'u-1', 'RECEPTION').catch((e: unknown) => e);

        expect((err as CodedHttpException).code).toBe('LAST_ADMIN');
        expect((err as CodedHttpException).getStatus()).toBe(422);
        expect(db.membership.count).toHaveBeenCalledWith({
            where: { tenantId: 't1', role: 'ADMIN', isActive: true },
        });
        expect(db.membership.update).not.toHaveBeenCalled();
    });

    it('rebaixa um administrador quando há outro', async () => {
        const { service, db } = build({ existing: row('ADMIN'), adminCount: 2 });

        await service.changeRole('t1', 'u-1', 'RECEPTION');

        expect(db.membership.update).toHaveBeenCalled();
    });

    it('remove com soft delete', async () => {
        const { service, db } = build({ existing: row('RECEPTION') });

        await service.remove('t1', 'u-1');

        expect(db.membership.update).toHaveBeenCalledWith({
            where: { tenantId_userId: { tenantId: 't1', userId: 'u-1' } },
            data: { isActive: false },
        });
    });

    it('não remove o último administrador', async () => {
        const { service } = build({ existing: row('ADMIN'), adminCount: 1 });

        const err = await service.remove('t1', 'u-1').catch((e: unknown) => e);

        expect((err as CodedHttpException).code).toBe('LAST_ADMIN');
    });

    it.each([
        ['inexistente', null],
        ['inativo', row('RECEPTION', { isActive: false })],
        ['SUPPORT', row('SUPPORT')],
    ])('vínculo %s: MEMBER_NOT_FOUND', async (_label, existing) => {
        const { service } = build({ existing });

        const err = await service.remove('t1', 'u-1').catch((e: unknown) => e);

        expect((err as CodedHttpException).code).toBe('MEMBER_NOT_FOUND');
    });
});

describe('PlatformMembersService com tenant do plano Kontal', () => {
    const kontalTenant = {
        ...tenant,
        entitlement: { plan: 'kontal' },
        kontalCompanyId: 'kc-1',
    };
    const input = { name: 'Bia', email: ' Bia@X.com ', role: 'OPERATIONAL' as const };

    it('dá o acesso no Kontal com o papel escolhido e cria o vínculo no Presencia', async () => {
        const { service, db, kontal } = build({ tenantRow: kontalTenant });

        await service.add('t1', input);

        expect(kontal.grantAccess).toHaveBeenCalledWith({
            eventId: 'member:t1:bia@x.com:OPERATIONAL',
            email: 'bia@x.com',
            name: 'Bia',
            companyId: 'kc-1',
            role: 'OPERATIONAL',
        });
        // O vínculo no Presencia só serve para o login levar ao Kontal: papel de menor privilégio.
        expect(db.membership.create).toHaveBeenCalledWith({
            data: expect.objectContaining({ tenantId: 't1', role: 'RECEPTION' }),
            include: expect.anything(),
        });
    });

    it('o dono do Kontal vira administrador do vínculo no Presencia', async () => {
        const { service, db } = build({ tenantRow: kontalTenant });

        await service.add('t1', { ...input, role: 'OWNER' });

        expect(db.membership.create).toHaveBeenCalledWith({
            data: expect.objectContaining({ role: 'ADMIN' }),
            include: expect.anything(),
        });
    });

    it('papel do Presencia num tenant Kontal é recusado, e o inverso também', async () => {
        const kontalTenantBuild = build({ tenantRow: kontalTenant });
        await expect(
            kontalTenantBuild.service.add('t1', { ...input, role: 'PROFESSIONAL' }),
        ).rejects.toMatchObject({ status: 400 });
        expect(kontalTenantBuild.kontal.grantAccess).not.toHaveBeenCalled();

        const plain = build({ tenantRow: { ...tenant, entitlement: { plan: 'pro' } } });
        await expect(plain.service.add('t1', { ...input, role: 'OWNER' })).rejects.toMatchObject({
            status: 400,
        });
        expect(plain.kontal.grantAccess).not.toHaveBeenCalled();
    });

    it('empresa do Kontal desconhecida é recusada sem criar conta', async () => {
        const { service, kontal } = build({
            tenantRow: { ...kontalTenant, kontalCompanyId: null },
        });

        await expect(service.add('t1', input)).rejects.toMatchObject({ status: 409 });
        expect(kontal.grantAccess).not.toHaveBeenCalled();
        expect(ensureFirebaseAccount).not.toHaveBeenCalled();
    });

    it('se o Kontal falha, desfaz a conta criada e não cria o vínculo', async () => {
        const { service, db } = build({ tenantRow: kontalTenant, kontalFails: true });

        await expect(service.add('t1', input)).rejects.toThrow();

        expect(db.membership.create).not.toHaveBeenCalled();
        expect(discardCreatedAccount).toHaveBeenCalled();
    });

    it('trocar o papel ou remover num tenant Kontal é feito no Kontal', async () => {
        const { service, db } = build({ tenantRow: kontalTenant });

        await expect(service.changeRole('t1', 'u-1', 'ADMIN')).rejects.toMatchObject({
            status: 400,
        });
        await expect(service.remove('t1', 'u-1')).rejects.toMatchObject({ status: 400 });
        expect(db.membership.update).not.toHaveBeenCalled();
    });
});
