import { Logger } from '@nestjs/common';
import type { CodedHttpException } from '@/shared/domain/errors/error-codes';
import {
    discardCreatedAccount,
    ensureFirebaseAccount,
    markAccountActivated,
    sendActivationEmail,
} from './firebase-accounts';
import { ProvisionTenantService, type ProvisionTenantInput } from './provision-tenant.service';

vi.mock('./firebase-accounts', () => ({
    ensureFirebaseAccount: vi.fn(),
    markAccountActivated: vi.fn(),
    discardCreatedAccount: vi.fn(),
    sendActivationEmail: vi.fn(),
}));

const input: ProvisionTenantInput = {
    businessName: 'Studio X',
    ownerName: 'Ana Souza',
    email: ' Ana@Studio.com ',
    phone: '+5511999999999',
    plan: 'pro',
};

function build(
    options: { accountCreated?: boolean; txFails?: boolean; kontalFails?: boolean } = {},
) {
    vi.mocked(ensureFirebaseAccount).mockResolvedValue({
        uid: 'fb-1',
        created: options.accountCreated ?? true,
    });
    vi.mocked(markAccountActivated).mockResolvedValue(undefined);
    vi.mocked(discardCreatedAccount).mockResolvedValue(undefined);
    vi.mocked(sendActivationEmail).mockResolvedValue(true);

    const tx = {
        user: { upsert: vi.fn().mockResolvedValue({ id: 'u-1' }) },
        tenant: {
            findMany: vi.fn().mockResolvedValue([]),
            create: vi.fn().mockResolvedValue({ id: 'ws-1' }),
        },
        membership: { create: vi.fn().mockResolvedValue({}) },
        entitlement: { create: vi.fn().mockResolvedValue({}) },
        professionalProfile: { create: vi.fn().mockResolvedValue({}) },
    };
    if (options.txFails) tx.membership.create.mockRejectedValue(new Error('db down'));
    const prisma = {
        tenant: { findUnique: vi.fn().mockResolvedValue(null) },
        $transaction: vi.fn().mockImplementation((cb: (t: unknown) => unknown) => cb(tx)),
    };
    const firestore = {
        getFirestoreUser: vi.fn().mockResolvedValue(null),
        getWorkspaceById: vi.fn().mockResolvedValue(null),
        createWorkspace: vi.fn().mockResolvedValue('ws-1'),
        createUserDocIfMissing: vi.fn().mockResolvedValue(true),
        deleteWorkspace: vi.fn().mockResolvedValue(undefined),
        deleteUserDoc: vi.fn().mockResolvedValue(undefined),
    };
    const memberships = { syncSupportForTenant: vi.fn().mockResolvedValue(undefined) };
    const events = { emit: vi.fn() };
    const config = { get: vi.fn().mockReturnValue('web-key') };
    const kontal = { provisionCompany: vi.fn().mockResolvedValue({ companyId: 'kc-1' }) };
    if (options.kontalFails)
        kontal.provisionCompany.mockRejectedValue(new Error('Kontal fora do ar'));
    const service = new ProvisionTenantService(
        prisma as never,
        firestore as never,
        memberships as never,
        events as never,
        config as never,
        kontal as never,
    );
    return { service, tx, firestore, memberships, events, prisma, kontal };
}

describe('ProvisionTenantService.provision', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    });
    afterEach(() => vi.restoreAllMocks());

    it('cria workspace com id próprio, users/{uid} e a conta ativada', async () => {
        const { service, firestore } = build();

        await service.provision(input);

        expect(ensureFirebaseAccount).toHaveBeenCalledWith({
            email: 'ana@studio.com',
            name: 'Ana Souza',
            phone: '+5511999999999',
        });
        expect(firestore.createWorkspace).toHaveBeenCalledWith({
            ownerId: 'fb-1',
            status: 'trial',
            planId: 'pro',
            createdAt: expect.any(String),
            onboarding: { businessName: 'Studio X' },
        });
        expect(firestore.createUserDocIfMissing).toHaveBeenCalledWith('fb-1', {
            workspaceId: 'ws-1',
            phone: '+5511999999999',
        });
        expect(markAccountActivated).toHaveBeenCalledWith('fb-1');
    });

    it('cria tenant (id = workspace), vínculo ADMIN, entitlement e perfil', async () => {
        const { service, tx } = build();

        const result = await service.provision(input);

        expect(tx.user.upsert).toHaveBeenCalledWith({
            where: { firebaseUid: 'fb-1' },
            create: {
                firebaseUid: 'fb-1',
                email: 'ana@studio.com',
                name: 'Ana Souza',
                phone: '+5511999999999',
            },
            update: {},
        });
        expect(tx.tenant.create).toHaveBeenCalledWith({
            data: {
                id: 'ws-1',
                name: 'Studio X',
                slug: 'studio-x',
                firestoreWorkspaceId: 'ws-1',
                ownerUserId: 'u-1',
            },
        });
        expect(tx.membership.create).toHaveBeenCalledWith({
            data: expect.objectContaining({ tenantId: 'ws-1', userId: 'u-1', role: 'ADMIN' }),
        });
        expect(tx.entitlement.create).toHaveBeenCalledWith({
            data: { tenantId: 'ws-1', isActive: true, plan: 'pro', features: '{}' },
        });
        expect(tx.professionalProfile.create).toHaveBeenCalledWith({
            data: { tenantId: 'ws-1', userId: 'u-1', displayName: 'Ana Souza' },
        });
        expect(result).toEqual({
            tenantId: 'ws-1',
            slug: 'studio-x',
            ownerFirebaseUid: 'fb-1',
            accountCreated: true,
            activationEmailSent: true,
        });
    });

    it('depois de criar: suporte da equipe, evento e e-mail de senha', async () => {
        const { service, memberships, events } = build();

        await service.provision(input);

        expect(memberships.syncSupportForTenant).toHaveBeenCalledWith('ws-1');
        expect(events.emit).toHaveBeenCalledWith(
            'tenant.provisioned',
            expect.objectContaining({ tenantId: 'ws-1' }),
        );
        expect(sendActivationEmail).toHaveBeenCalledWith('web-key', 'ana@studio.com');
    });

    it('conta existente: não ativa a claim nem envia e-mail', async () => {
        const { service } = build({ accountCreated: false });

        const result = await service.provision(input);

        expect(markAccountActivated).not.toHaveBeenCalled();
        expect(sendActivationEmail).not.toHaveBeenCalled();
        expect(result.accountCreated).toBe(false);
        expect(result.activationEmailSent).toBe(false);
    });

    it('falha no Postgres desfaz workspace, users/{uid} e a conta nova', async () => {
        const { service, firestore } = build({ txFails: true });

        await expect(service.provision(input)).rejects.toThrow('db down');

        expect(firestore.deleteUserDoc).toHaveBeenCalledWith('fb-1');
        expect(firestore.deleteWorkspace).toHaveBeenCalledWith('ws-1');
        expect(discardCreatedAccount).toHaveBeenCalledWith({ uid: 'fb-1', created: true });
    });

    it('falha no Postgres não apaga users/{uid} que já existia', async () => {
        const { service, firestore } = build({ txFails: true, accountCreated: false });
        firestore.createUserDocIfMissing.mockResolvedValue(false);

        await expect(service.provision(input)).rejects.toThrow('db down');

        expect(firestore.deleteUserDoc).not.toHaveBeenCalled();
        expect(discardCreatedAccount).toHaveBeenCalledWith({ uid: 'fb-1', created: false });
    });

    it('falha no suporte da equipe não desfaz o cliente', async () => {
        const { service, memberships, firestore } = build();
        memberships.syncSupportForTenant.mockRejectedValue(new Error('x'));

        await expect(service.provision(input)).resolves.toMatchObject({ tenantId: 'ws-1' });
        expect(firestore.deleteWorkspace).not.toHaveBeenCalled();
    });

    it('conta com compra aguardando o primeiro acesso: 409 PENDING_PURCHASE sem criar nada', async () => {
        const { service, firestore } = build({ accountCreated: false });
        firestore.getFirestoreUser.mockResolvedValue({ workspaceId: 'ws-buy' });
        firestore.getWorkspaceById.mockResolvedValue({ ownerId: 'fb-1', status: 'active' });

        const err = await service.provision(input).catch((e: unknown) => e);

        expect((err as CodedHttpException).code).toBe('PENDING_PURCHASE');
        expect((err as CodedHttpException).getStatus()).toBe(409);
        expect(firestore.createWorkspace).not.toHaveBeenCalled();
    });
});

describe('ProvisionTenantService.provision com o plano Kontal', () => {
    const kontalInput: ProvisionTenantInput = {
        ...input,
        businessName: 'Kontal Empresa',
        plan: 'kontal',
        cnpj: '58.605.846/0001-35',
    };

    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    });
    afterEach(() => vi.restoreAllMocks());

    it('cria a empresa no Kontal com o dono e depois o tenant com o plano kontal', async () => {
        const { service, kontal, tx } = build();

        await service.provision(kontalInput);

        expect(kontal.provisionCompany).toHaveBeenCalledWith({
            eventId: 'tenant:ws-1',
            name: 'Kontal Empresa',
            cnpj: '58.605.846/0001-35',
            ownerEmail: 'ana@studio.com',
            ownerName: 'Ana Souza',
            phone: '+5511999999999',
        });
        expect(tx.entitlement.create).toHaveBeenCalledWith({
            data: { tenantId: 'ws-1', isActive: true, plan: 'kontal', features: '{}' },
        });
        // O id da empresa no Kontal fica no tenant, para dar acesso a novos usuários depois.
        expect(tx.tenant.create).toHaveBeenCalledWith({
            data: expect.objectContaining({ id: 'ws-1', kontalCompanyId: 'kc-1' }),
        });
    });

    it('sem CNPJ recusa o cadastro sem criar conta, workspace nem empresa', async () => {
        const { service, kontal, firestore } = build();

        await expect(service.provision({ ...kontalInput, cnpj: undefined })).rejects.toMatchObject({
            status: 400,
        });
        expect(kontal.provisionCompany).not.toHaveBeenCalled();
        expect(firestore.createWorkspace).not.toHaveBeenCalled();
        expect(ensureFirebaseAccount).not.toHaveBeenCalled();
    });

    it('se o Kontal falha, desfaz o workspace e a conta e não cria o tenant', async () => {
        const { service, tx, firestore } = build({ kontalFails: true });

        await expect(service.provision(kontalInput)).rejects.toThrow();

        expect(tx.tenant.create).not.toHaveBeenCalled();
        expect(firestore.deleteWorkspace).toHaveBeenCalledWith('ws-1');
        expect(discardCreatedAccount).toHaveBeenCalled();
    });

    it('outros planos nunca chamam o Kontal', async () => {
        const { service, kontal } = build();

        await service.provision({ ...input, cnpj: '58.605.846/0001-35' });

        expect(kontal.provisionCompany).not.toHaveBeenCalled();
    });
});
