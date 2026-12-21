import { Logger } from '@nestjs/common';
import { CodedHttpException } from '@/shared/domain/errors/error-codes';
import { findFirebaseAccountByEmail, updateFirebaseAccount } from './firebase-accounts';
import { assertNoPendingPurchase } from './pending-purchase';
import { UpdateTenantService } from './update-tenant.service';

vi.mock('./firebase-accounts', () => ({
    updateFirebaseAccount: vi.fn(),
    findFirebaseAccountByEmail: vi.fn(),
}));
vi.mock('./pending-purchase', () => ({ assertNoPendingPurchase: vi.fn() }));

const owner = {
    id: 'u-1',
    firebaseUid: 'fb-1',
    name: 'Ana',
    email: 'ana@antigo.com',
    phone: null as string | null,
};
const tenant = (over: Record<string, unknown> = {}) => ({
    id: 't1',
    name: 'Presencia',
    slug: 'presencia',
    isSandbox: false,
    firestoreWorkspaceId: 'ws-1',
    owner,
    entitlement: { plan: 'pro' },
    ...over,
});

function build(options: { tenant?: unknown; txFails?: unknown } = {}) {
    const found = options.tenant === undefined ? tenant() : options.tenant;
    const tx = {
        tenant: { update: vi.fn().mockResolvedValue({}) },
        user: {
            update: vi
                .fn()
                .mockImplementation(({ data }: { data: object }) =>
                    Promise.resolve({ ...owner, ...data }),
                ),
        },
        entitlement: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
        membership: { upsert: vi.fn().mockResolvedValue({}) },
        professionalProfile: { upsert: vi.fn().mockResolvedValue({}) },
    };
    tx.user.upsert = vi.fn().mockResolvedValue({
        id: 'u-9',
        firebaseUid: 'fb-9',
        name: 'Cesar Pisa',
        email: 'pisa.cesar@presencia.com.br',
        phone: '+5511988887777',
    });
    if (options.txFails) tx.user.update.mockRejectedValue(options.txFails);
    const prisma = {
        tenant: { findUnique: vi.fn().mockResolvedValue(found) },
        $transaction: vi.fn().mockImplementation((cb: (t: unknown) => unknown) => cb(tx)),
    };
    const firestore = {
        getWorkspaceById: vi
            .fn()
            .mockResolvedValue({ planId: 'pro', onboarding: { businessName: 'Presencia' } }),
        updateWorkspaceFields: vi.fn().mockResolvedValue(undefined),
        updateUserPhone: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(updateFirebaseAccount).mockResolvedValue({});
    vi.mocked(findFirebaseAccountByEmail).mockResolvedValue(null);
    vi.mocked(assertNoPendingPurchase).mockResolvedValue(undefined);
    const service = new UpdateTenantService(prisma as never, firestore as never);
    return { service, prisma, tx, firestore };
}

describe('UpdateTenantService.update', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    });
    afterEach(() => vi.restoreAllMocks());

    it('cliente inexistente: TENANT_NOT_FOUND', async () => {
        const { service } = build({ tenant: null });

        const err = await service.update('x', { businessName: 'A' }).catch((e: unknown) => e);

        expect((err as CodedHttpException).code).toBe('TENANT_NOT_FOUND');
    });

    it('nada mudou: não escreve em lugar nenhum', async () => {
        const { service, prisma, firestore } = build();

        const result = await service.update('t1', {
            businessName: 'Presencia',
            plan: 'pro',
            owner: { name: 'Ana', email: 'ANA@antigo.com', phone: null },
        });

        expect(prisma.$transaction).not.toHaveBeenCalled();
        expect(updateFirebaseAccount).not.toHaveBeenCalled();
        expect(firestore.updateWorkspaceFields).not.toHaveBeenCalled();
        expect(result).toMatchObject({ tenantId: 't1', name: 'Presencia', plan: 'pro' });
    });

    it('edita nome do negócio e plano no Firestore (fonte do plano) e no Postgres', async () => {
        const { service, tx, firestore } = build();

        const result = await service.update('t1', {
            businessName: '  Presencia Ltda.  ',
            plan: 'studio',
        });

        expect(firestore.updateWorkspaceFields).toHaveBeenCalledWith('ws-1', {
            businessName: 'Presencia Ltda.',
            planId: 'studio',
        });
        expect(tx.tenant.update).toHaveBeenCalledWith({
            where: { id: 't1' },
            data: { name: 'Presencia Ltda.' },
        });
        expect(tx.entitlement.updateMany).toHaveBeenCalledWith({
            where: { tenantId: 't1' },
            data: { plan: 'studio' },
        });
        expect(result).toMatchObject({ name: 'Presencia Ltda.', plan: 'studio' });
        expect(updateFirebaseAccount).not.toHaveBeenCalled();
    });

    it('edita os dados do responsável na conta, no Postgres e no telefone do Firestore', async () => {
        const { service, tx, firestore } = build();

        const result = await service.update('t1', {
            owner: { name: 'Ana Souza', email: ' Ana@Novo.com ', phone: '+5511999999999' },
        });

        expect(updateFirebaseAccount).toHaveBeenCalledWith('fb-1', {
            name: 'Ana Souza',
            email: 'ana@novo.com',
            phone: '+5511999999999',
        });
        expect(tx.user.update).toHaveBeenCalledWith({
            where: { id: 'u-1' },
            data: { name: 'Ana Souza', email: 'ana@novo.com', phone: '+5511999999999' },
        });
        expect(firestore.updateUserPhone).toHaveBeenCalledWith('fb-1', '+5511999999999');
        expect(result.owner).toMatchObject({
            firebaseUid: 'fb-1',
            name: 'Ana Souza',
            email: 'ana@novo.com',
            phone: '+5511999999999',
        });
    });

    it('phone null remove o telefone', async () => {
        const { service, tx, firestore } = build({
            tenant: tenant({ owner: { ...owner, phone: '+5511900000000' } }),
        });

        await service.update('t1', { owner: { phone: null } });

        expect(tx.user.update).toHaveBeenCalledWith({
            where: { id: 'u-1' },
            data: { phone: null },
        });
        expect(firestore.updateUserPhone).toHaveBeenCalledWith('fb-1', null);
    });

    it.each([
        ['de Ouvidoria para outro', 'ouvidoria', 'pro'],
        ['para Ouvidoria', 'pro', 'ouvidoria'],
        ['de Kontal para outro', 'kontal', 'pro'],
        ['para Kontal', 'pro', 'kontal'],
        ['de Enterprise para outro', 'enterprise', 'pro'],
        ['para Enterprise', 'pro', 'enterprise'],
    ])('troca de plano %s é recusada (exige configuração própria)', async (_l, from, to) => {
        const { service, prisma } = build({ tenant: tenant({ entitlement: { plan: from } }) });

        const err = await service.update('t1', { plan: to as never }).catch((e: unknown) => e);

        expect((err as CodedHttpException).code).toBe('VALIDATION_ERROR');
        expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it.each([
        ['ouvidoria', 'Ouvidoria'],
        ['kontal', 'Kontal'],
        ['enterprise', 'Enterprise'],
    ])('a mensagem da recusa nomeia o plano %s', async (plan, label) => {
        const { service } = build({ tenant: tenant({ entitlement: { plan } }) });

        const err = await service.update('t1', { plan: 'pro' }).catch((e: unknown) => e);

        expect((err as CodedHttpException).message).toBe(
            `O plano ${label} não pode ser trocado por esta tela`,
        );
    });

    it('e-mail já usado em outro usuário do Postgres: 409 e desfaz a conta e o Firestore', async () => {
        const unique = Object.assign(new Error('unique'), { code: 'P2002' });
        const { service, firestore } = build({ txFails: unique });
        vi.mocked(updateFirebaseAccount).mockResolvedValueOnce({
            email: 'ana@antigo.com',
            phone: null,
        });

        const err = await service
            .update('t1', {
                businessName: 'Novo',
                owner: { email: 'outro@x.com', phone: '+5511999999999' },
            })
            .catch((e: unknown) => e);

        expect((err as CodedHttpException).getStatus()).toBe(409);
        expect((err as CodedHttpException).code).toBe('CONFLICT');
        expect(updateFirebaseAccount).toHaveBeenLastCalledWith('fb-1', {
            email: 'ana@antigo.com',
            phone: null,
        });
        expect(firestore.updateWorkspaceFields).toHaveBeenLastCalledWith('ws-1', {
            businessName: 'Presencia',
            planId: 'pro',
        });
        expect(firestore.updateUserPhone).toHaveBeenLastCalledWith('fb-1', null);
    });

    it('conta Firebase recusa o e-mail: nada é gravado depois', async () => {
        const { service, prisma, firestore } = build();
        vi.mocked(updateFirebaseAccount).mockRejectedValue(
            new CodedHttpException(409, 'CONFLICT', 'E-mail já usado por outra conta'),
        );

        await expect(
            service.update('t1', { businessName: 'Novo', owner: { email: 'x@x.com' } }),
        ).rejects.toThrow('E-mail já usado');

        expect(firestore.updateWorkspaceFields).not.toHaveBeenCalled();
        expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('cliente sem workspace no Firestore (sandbox): só o Postgres', async () => {
        const { service, tx, firestore } = build({
            tenant: tenant({ firestoreWorkspaceId: null }),
        });

        await service.update('t1', { businessName: 'Novo', plan: 'studio' });

        expect(firestore.updateWorkspaceFields).not.toHaveBeenCalled();
        expect(tx.tenant.update).toHaveBeenCalled();
    });
});

describe('UpdateTenantService: e-mail que já pertence a outra conta', () => {
    const existing = {
        uid: 'fb-9',
        name: 'Cesar Pisa',
        email: 'pisa.cesar@presencia.com.br',
    };

    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    });
    afterEach(() => vi.restoreAllMocks());

    it('sem confirmação: OWNER_EMAIL_IN_USE e nada é gravado', async () => {
        const { service, prisma, firestore } = build();
        vi.mocked(findFirebaseAccountByEmail).mockResolvedValue(existing);

        const err = await service
            .update('t1', { businessName: 'Novo', owner: { email: 'Pisa.Cesar@presencia.com.br' } })
            .catch((e: unknown) => e);

        expect((err as CodedHttpException).code).toBe('OWNER_EMAIL_IN_USE');
        expect((err as CodedHttpException).getStatus()).toBe(409);
        expect(prisma.$transaction).not.toHaveBeenCalled();
        expect(firestore.updateWorkspaceFields).not.toHaveBeenCalled();
        expect(updateFirebaseAccount).not.toHaveBeenCalled();
    });

    it('confirmada: a conta existente vira responsável e Administradora', async () => {
        const { service, tx } = build();
        vi.mocked(findFirebaseAccountByEmail).mockResolvedValue(existing);

        const result = await service.update('t1', {
            owner: { email: 'pisa.cesar@presencia.com.br', transfer: true },
        });

        expect(assertNoPendingPurchase).toHaveBeenCalledWith(
            expect.anything(),
            expect.anything(),
            'fb-9',
        );
        expect(tx.user.upsert).toHaveBeenCalledWith({
            where: { firebaseUid: 'fb-9' },
            create: {
                firebaseUid: 'fb-9',
                email: 'pisa.cesar@presencia.com.br',
                name: 'Cesar Pisa',
                isFounder: false,
            },
            update: {},
        });
        expect(tx.tenant.update).toHaveBeenCalledWith({
            where: { id: 't1' },
            data: { ownerUserId: 'u-9' },
        });
        expect(tx.membership.upsert).toHaveBeenCalledWith({
            where: { tenantId_userId: { tenantId: 't1', userId: 'u-9' } },
            create: expect.objectContaining({ role: 'ADMIN', isActive: true }),
            update: { role: 'ADMIN', isActive: true },
        });
        expect(tx.professionalProfile.upsert).toHaveBeenCalledWith(
            expect.objectContaining({ update: { isPlatformSupport: false } }),
        );
        expect(updateFirebaseAccount).not.toHaveBeenCalled();
        expect(tx.user.update).not.toHaveBeenCalled();
        expect(result.owner).toEqual({
            firebaseUid: 'fb-9',
            name: 'Cesar Pisa',
            email: 'pisa.cesar@presencia.com.br',
            phone: '+5511988887777',
        });
    });

    it('troca de responsável junto com nome do negócio e plano', async () => {
        const { service, tx, firestore } = build();
        vi.mocked(findFirebaseAccountByEmail).mockResolvedValue(existing);

        await service.update('t1', {
            businessName: 'Presencia Ltda.',
            owner: { email: 'pisa.cesar@presencia.com.br', transfer: true },
        });

        expect(firestore.updateWorkspaceFields).toHaveBeenCalledWith('ws-1', {
            businessName: 'Presencia Ltda.',
            planId: undefined,
        });
        expect(tx.tenant.update).toHaveBeenCalledWith({
            where: { id: 't1' },
            data: { name: 'Presencia Ltda.', ownerUserId: 'u-9' },
        });
    });

    it('troca com nome ou telefone do responsável é recusada (valem os da conta escolhida)', async () => {
        const { service, prisma } = build();
        vi.mocked(findFirebaseAccountByEmail).mockResolvedValue(existing);

        const err = await service
            .update('t1', {
                owner: {
                    email: 'pisa.cesar@presencia.com.br',
                    transfer: true,
                    phone: '+5511999999999',
                },
            })
            .catch((e: unknown) => e);

        expect((err as CodedHttpException).code).toBe('VALIDATION_ERROR');
        expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('conta com compra aguardando o primeiro acesso: a recusa do guard é propagada', async () => {
        const { service, prisma } = build();
        vi.mocked(findFirebaseAccountByEmail).mockResolvedValue(existing);
        vi.mocked(assertNoPendingPurchase).mockRejectedValue(
            new CodedHttpException(409, 'PENDING_PURCHASE', 'compra pendente'),
        );

        const err = await service
            .update('t1', { owner: { email: 'pisa.cesar@presencia.com.br', transfer: true } })
            .catch((e: unknown) => e);

        expect((err as CodedHttpException).code).toBe('PENDING_PURCHASE');
        expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('a própria conta do responsável já tem o e-mail (Postgres defasado): atualiza sem trocar', async () => {
        const { service, tx } = build();
        vi.mocked(findFirebaseAccountByEmail).mockResolvedValue({
            uid: 'fb-1',
            name: 'Ana',
            email: 'ana@novo.com',
        });

        await service.update('t1', { owner: { email: 'ana@novo.com' } });

        expect(tx.user.update).toHaveBeenCalledWith({
            where: { id: 'u-1' },
            data: { email: 'ana@novo.com' },
        });
        expect(tx.membership.upsert).not.toHaveBeenCalled();
    });

    it('flag de troca com e-mail livre não faz nada especial', async () => {
        const { service, tx } = build();

        await service.update('t1', { owner: { email: 'livre@x.com', transfer: true } });

        expect(updateFirebaseAccount).toHaveBeenCalledWith('fb-1', { email: 'livre@x.com' });
        expect(tx.membership.upsert).not.toHaveBeenCalled();
    });
});
