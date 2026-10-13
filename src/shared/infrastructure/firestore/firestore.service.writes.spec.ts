import { FieldValue } from 'firebase-admin/firestore';
import { FirestoreService } from './firestore.service';

const set = vi.fn();
const create = vi.fn();
const remove = vi.fn();
const update = vi.fn();
const doc = vi.fn((id?: string) => ({
    id: id ?? 'ws-auto',
    set,
    create,
    update,
    delete: remove,
}));
const collection = vi.fn(() => ({ doc }));

vi.mock('@/shared/infrastructure/auth/firebase.config', () => ({
    firebaseFirestore: () => ({ collection }),
}));

describe('FirestoreService (escritas)', () => {
    beforeEach(() => {
        set.mockReset().mockResolvedValue(undefined);
        create.mockReset().mockResolvedValue(undefined);
        remove.mockReset().mockResolvedValue(undefined);
        update.mockReset().mockResolvedValue(undefined);
        doc.mockClear();
        collection.mockClear();
    });

    it('createWorkspace grava com id gerado e devolve o id', async () => {
        const data = {
            ownerId: 'fb-1',
            status: 'trial' as const,
            planId: 'pro' as const,
            createdAt: '2026-10-13T12:00:00.000Z',
            onboarding: { businessName: 'Studio X' },
        };

        const id = await new FirestoreService().createWorkspace(data);

        expect(collection).toHaveBeenCalledWith('workspaces');
        expect(doc).toHaveBeenCalledWith();
        expect(set).toHaveBeenCalledWith(data);
        expect(id).toBe('ws-auto');
    });

    it('createUserDocIfMissing cria o doc e devolve true', async () => {
        const created = await new FirestoreService().createUserDocIfMissing('fb-1', {
            workspaceId: 'ws-1',
            phone: '+5511999999999',
        });

        expect(collection).toHaveBeenCalledWith('users');
        expect(doc).toHaveBeenCalledWith('fb-1');
        expect(create).toHaveBeenCalledWith({
            activationStatus: 'completed',
            workspaceId: 'ws-1',
            phone: '+5511999999999',
        });
        expect(created).toBe(true);
    });

    it('createUserDocIfMissing não grava phone ausente', async () => {
        await new FirestoreService().createUserDocIfMissing('fb-1', { workspaceId: 'ws-1' });

        expect(create).toHaveBeenCalledWith({ activationStatus: 'completed', workspaceId: 'ws-1' });
    });

    it('createUserDocIfMissing devolve false quando o doc já existe', async () => {
        create.mockRejectedValue(Object.assign(new Error('exists'), { code: 6 }));

        await expect(
            new FirestoreService().createUserDocIfMissing('fb-1', { workspaceId: 'ws-1' }),
        ).resolves.toBe(false);
    });

    it('createUserDocIfMissing propaga outros erros', async () => {
        create.mockRejectedValue(new Error('permission denied'));

        await expect(
            new FirestoreService().createUserDocIfMissing('fb-1', { workspaceId: 'ws-1' }),
        ).rejects.toThrow('permission denied');
    });

    it('deleteWorkspace e deleteUserDoc apagam o doc certo', async () => {
        const service = new FirestoreService();

        await service.deleteWorkspace('ws-1');
        await service.deleteUserDoc('fb-1');

        expect(doc).toHaveBeenCalledWith('ws-1');
        expect(doc).toHaveBeenCalledWith('fb-1');
        expect(remove).toHaveBeenCalledTimes(2);
    });

    it('updateWorkspaceFields grava só os campos informados (nome em onboarding)', async () => {
        const service = new FirestoreService();

        await service.updateWorkspaceFields('ws-1', { businessName: 'Novo', planId: 'pro' });

        expect(collection).toHaveBeenCalledWith('workspaces');
        expect(doc).toHaveBeenCalledWith('ws-1');
        expect(update).toHaveBeenCalledWith({ 'onboarding.businessName': 'Novo', planId: 'pro' });
    });

    it('updateWorkspaceFields sem campos não escreve', async () => {
        await new FirestoreService().updateWorkspaceFields('ws-1', {});

        expect(update).not.toHaveBeenCalled();
    });

    it('updateUserPhone grava o telefone ou remove o campo', async () => {
        const service = new FirestoreService();

        await service.updateUserPhone('fb-1', '+5511999999999');
        await service.updateUserPhone('fb-1', null);

        expect(collection).toHaveBeenCalledWith('users');
        expect(update).toHaveBeenNthCalledWith(1, { phone: '+5511999999999' });
        expect(update).toHaveBeenNthCalledWith(2, { phone: FieldValue.delete() });
    });

    it('updateUserPhone ignora quando users/{uid} não existe', async () => {
        update.mockRejectedValue(Object.assign(new Error('not found'), { code: 5 }));

        await expect(
            new FirestoreService().updateUserPhone('fb-1', '+5511999999999'),
        ).resolves.toBeUndefined();
    });
});
