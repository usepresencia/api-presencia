import { FirestoreService } from './firestore.service';
import { firebaseFirestore } from '@/shared/infrastructure/auth/firebase.config';

vi.mock('@/shared/infrastructure/auth/firebase.config', () => ({
    firebaseFirestore: vi.fn(),
}));

type TxDoc = { exists: boolean; data: () => Record<string, unknown> | undefined };

function makeDb(doc: TxDoc) {
    const update = vi.fn();
    const ref = { id: 'ref' };
    const tx = {
        get: vi.fn().mockResolvedValue(doc),
        update,
    };
    const db = {
        collection: vi.fn().mockReturnValue({ doc: vi.fn().mockReturnValue(ref) }),
        runTransaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
    };
    return { db, update, ref };
}

describe('FirestoreService.redeemClaimCode', () => {
    const future = new Date(Date.now() + 60_000).toISOString();
    const past = new Date(Date.now() - 60_000).toISOString();

    it('queima um code válido e retorna o uid', async () => {
        const { db, update, ref } = makeDb({
            exists: true,
            data: () => ({ uid: 'u1', expiresAt: future, usedAt: null }),
        });
        vi.mocked(firebaseFirestore).mockReturnValue(db as never);

        const result = await new FirestoreService().redeemClaimCode('CODE1');

        expect(result).toEqual({ ok: true, uid: 'u1' });
        expect(update).toHaveBeenCalledWith(ref, { usedAt: expect.any(String) });
    });

    it('rejeita code inexistente', async () => {
        const { db } = makeDb({ exists: false, data: () => undefined });
        vi.mocked(firebaseFirestore).mockReturnValue(db as never);
        const result = await new FirestoreService().redeemClaimCode('X');
        expect(result).toEqual({ ok: false, reason: 'not_found' });
    });

    it('rejeita code já usado', async () => {
        const { db, update } = makeDb({
            exists: true,
            data: () => ({ uid: 'u1', expiresAt: future, usedAt: past }),
        });
        vi.mocked(firebaseFirestore).mockReturnValue(db as never);
        const result = await new FirestoreService().redeemClaimCode('CODE1');
        expect(result).toEqual({ ok: false, reason: 'already_used' });
        expect(update).not.toHaveBeenCalled();
    });

    it('rejeita code expirado', async () => {
        const { db, update } = makeDb({
            exists: true,
            data: () => ({ uid: 'u1', expiresAt: past, usedAt: null }),
        });
        vi.mocked(firebaseFirestore).mockReturnValue(db as never);
        const result = await new FirestoreService().redeemClaimCode('CODE1');
        expect(result).toEqual({ ok: false, reason: 'expired' });
        expect(update).not.toHaveBeenCalled();
    });

    it('rejeita (fail-closed) quando expiresAt está ausente ou malformado', async () => {
        for (const bad of [undefined, '', 'not-a-date']) {
            const { db, update } = makeDb({
                exists: true,
                data: () => ({ uid: 'u1', expiresAt: bad, usedAt: null }),
            });
            vi.mocked(firebaseFirestore).mockReturnValue(db as never);
            const result = await new FirestoreService().redeemClaimCode('CODE1');
            expect(result).toEqual({ ok: false, reason: 'expired' });
            expect(update).not.toHaveBeenCalled();
        }
    });
});
