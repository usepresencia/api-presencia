import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { firebaseAuth } from '@/shared/infrastructure/auth/firebase.config';

vi.mock('@/shared/infrastructure/auth/firebase.config', () => ({
    firebaseAuth: vi.fn(),
}));

afterEach(() => {
    vi.restoreAllMocks();
    delete (global as { fetch?: unknown }).fetch;
});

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

describe('AuthService.claimSessionByCode', () => {
    it('resgata o code, troca o custom token e retorna sessão + auth tokens', async () => {
        const firestore = { redeemClaimCode: vi.fn().mockResolvedValue({ ok: true, uid: 'fb-1' }) };
        const config = { get: vi.fn().mockReturnValue('web-api-key') };
        const createCustomToken = vi.fn().mockResolvedValue('custom-fresh');
        const verifyIdToken = vi.fn().mockResolvedValue({ uid: 'fb-1', activationCompleted: true });
        const setCustomUserClaims = vi.fn().mockResolvedValue(undefined);
        const getUser = vi
            .fn()
            .mockResolvedValue({ customClaims: { platformRole: 'INTERNAL_ADMIN' } });
        vi.mocked(firebaseAuth).mockReturnValue({
            createCustomToken,
            verifyIdToken,
            setCustomUserClaims,
            getUser,
        } as never);

        global.fetch = vi.fn().mockResolvedValue({
            ok: true,
            json: async () => ({ idToken: 'id-1', refreshToken: 'refresh-1' }),
        }) as never;

        const prisma = {
            user: {
                findUnique: vi.fn().mockResolvedValue({
                    id: 'u1',
                    firebaseUid: 'fb-1',
                    email: 'a@b.c',
                    name: 'A',
                    avatarUrl: null,
                    phone: null,
                    isFounder: false,
                    memberships: [],
                    platformAccess: null,
                }),
            },
        };
        const service = new AuthService(
            prisma as never,
            {} as never,
            firestore as never,
            config as never,
            { emit: vi.fn() } as never,
        );
        vi.spyOn(service, 'createSession').mockResolvedValue({
            user: { id: 'u1' },
            tenants: [],
            isFirstLogin: false,
        } as never);

        const result = await service.claimSessionByCode('CODE1');

        expect(firestore.redeemClaimCode).toHaveBeenCalledWith('CODE1');
        expect(createCustomToken).toHaveBeenCalledWith('fb-1', { activationCompleted: true });
        expect(setCustomUserClaims).toHaveBeenCalledWith('fb-1', {
            platformRole: 'INTERNAL_ADMIN',
            activationCompleted: true,
        });
        expect(result.auth).toEqual({ idToken: 'id-1', refreshToken: 'refresh-1' });
    });

    it('lança BadRequest quando o code não pode ser resgatado', async () => {
        const firestore = {
            redeemClaimCode: vi.fn().mockResolvedValue({ ok: false, reason: 'already_used' }),
        };
        const service = new AuthService(
            {} as never,
            {} as never,
            firestore as never,
            { get: vi.fn() } as never,
            {} as never,
        );
        await expect(service.claimSessionByCode('CODE1')).rejects.toThrow(BadRequestException);
    });
});
