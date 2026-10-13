import { findPendingPurchase } from './pending-purchase';

function deps(options: { fsUser?: unknown; workspace?: unknown; tenant?: unknown }) {
    const firestore = {
        getFirestoreUser: vi.fn().mockResolvedValue(options.fsUser ?? null),
        getWorkspaceById: vi.fn().mockResolvedValue(options.workspace ?? null),
    };
    const prisma = { tenant: { findUnique: vi.fn().mockResolvedValue(options.tenant ?? null) } };
    return { firestore, prisma };
}

describe('findPendingPurchase', () => {
    it('devolve o workspace da compra que ainda não virou cliente', async () => {
        const { firestore, prisma } = deps({
            fsUser: { workspaceId: 'ws-buy' },
            workspace: { ownerId: 'fb-1', status: 'active' },
        });

        await expect(findPendingPurchase(firestore, prisma as never, 'fb-1')).resolves.toBe(
            'ws-buy',
        );
        expect(prisma.tenant.findUnique).toHaveBeenCalledWith({
            where: { firestoreWorkspaceId: 'ws-buy' },
            select: { id: true },
        });
    });

    it.each([
        ['sem users/{uid}', { fsUser: null }],
        ['sem workspaceId', { fsUser: {} }],
        ['workspace apagado', { fsUser: { workspaceId: 'ws-x' }, workspace: null }],
        [
            'compra já virou cliente',
            {
                fsUser: { workspaceId: 'ws-x' },
                workspace: { ownerId: 'fb-1' },
                tenant: { id: 'ws-x' },
            },
        ],
    ])('%s: nada pendente', async (_label, options) => {
        const { firestore, prisma } = deps(options);

        await expect(findPendingPurchase(firestore, prisma as never, 'fb-1')).resolves.toBeNull();
    });
});
