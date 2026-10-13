import {
    isStaffRole,
    planAdminPendingWorkspaces,
    planSlugBackfill,
    planWorkspaceRemoval,
} from './clientes-usuarios-migration.plan';

describe('planSlugBackfill', () => {
    it('gera slug só para tenants reais sem slug, sem repetir', () => {
        const plan = planSlugBackfill([
            { id: 't1', name: 'Studio X', slug: null, isSandbox: false },
            { id: 't2', name: 'Studio X', slug: null, isSandbox: false },
            { id: 't3', name: 'Já Tem', slug: 'ja-tem', isSandbox: false },
            { id: 't4', name: '', slug: null, isSandbox: true },
            { id: 't5', name: 'Já Tem', slug: null, isSandbox: false },
        ]);

        expect(plan).toEqual([
            { id: 't1', name: 'Studio X', slug: 'studio-x' },
            { id: 't2', name: 'Studio X', slug: 'studio-x-2' },
            { id: 't5', name: 'Já Tem', slug: 'ja-tem-2' },
        ]);
    });
});

describe('planAdminPendingWorkspaces', () => {
    it('lista só workspaces do admin (id = dono) que nunca viraram tenant', () => {
        const plan = planAdminPendingWorkspaces(
            [
                { id: 'fb-1', ownerId: 'fb-1', onboarding: { businessName: 'Pendente' } },
                { id: 'fb-2', ownerId: 'fb-2', createdAt: '2026-09-01T00:00:00.000Z' },
                { id: 'auto-1', ownerId: 'fb-3' },
            ],
            new Set(['fb-2']),
        );

        expect(plan).toEqual([{ id: 'fb-1', businessName: 'Pendente', createdAt: null }]);
    });
});

describe('isStaffRole', () => {
    it.each([
        ['INTERNAL_ADMIN', true],
        ['INTERNAL_SUPPORT', true],
        ['INTERNAL_BILLING', false],
        ['COPYWRITE', false],
        [undefined, false],
    ])('%s -> %s', (role, expected) => {
        expect(isStaffRole(role)).toBe(expected);
    });
});

describe('planWorkspaceRemoval', () => {
    it('sem usuário no Postgres e users/{uid} apontando para o workspace: apaga tudo', () => {
        expect(
            planWorkspaceRemoval({
                workspaceId: 'fb-1',
                hasPostgresUser: false,
                userDocWorkspaceId: 'fb-1',
            }),
        ).toEqual({ deleteUserDoc: true, deleteAccount: true });
    });

    it('com usuário no Postgres: só o workspace sai (conta e users/{uid} ficam)', () => {
        expect(
            planWorkspaceRemoval({
                workspaceId: 'fb-1',
                hasPostgresUser: true,
                userDocWorkspaceId: 'fb-1',
            }),
        ).toEqual({ deleteUserDoc: false, deleteAccount: false });
    });

    it('users/{uid} apontando para outro workspace fica', () => {
        expect(
            planWorkspaceRemoval({
                workspaceId: 'fb-1',
                hasPostgresUser: false,
                userDocWorkspaceId: 'ws-x',
            }),
        ).toEqual({ deleteUserDoc: false, deleteAccount: false });
    });
});
