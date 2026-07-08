import { FirestoreService } from './firestore.service';
import { describe, it, expect, vi } from 'vitest';

const mockGet = vi.fn();
vi.mock('@/shared/infrastructure/auth/firebase.config', () => ({
    firebaseFirestore: () => ({
        collection: () => ({ get: mockGet }),
    }),
}));

describe('FirestoreService.listWorkspaces', () => {
    it('mapeia cada doc do snapshot para { id, ...data }', async () => {
        mockGet.mockResolvedValue({
            docs: [
                {
                    id: 'ws1',
                    data: () => ({
                        ownerId: 'uid1',
                        status: 'active',
                        planId: 'essential',
                        createdAt: '2026-04-01T18:09:52.490Z',
                        sourcePaymentId: 'pi_123',
                        onboarding: { businessName: 'Comercio Teste' },
                    }),
                },
            ],
        });

        const service = new FirestoreService();
        const result = await service.listWorkspaces();

        expect(result).toEqual([
            {
                id: 'ws1',
                ownerId: 'uid1',
                status: 'active',
                planId: 'essential',
                createdAt: '2026-04-01T18:09:52.490Z',
                sourcePaymentId: 'pi_123',
                onboarding: { businessName: 'Comercio Teste' },
            },
        ]);
    });

    it('retorna array vazio quando não há workspaces', async () => {
        mockGet.mockResolvedValue({ docs: [] });

        const service = new FirestoreService();
        const result = await service.listWorkspaces();

        expect(result).toEqual([]);
    });
});
