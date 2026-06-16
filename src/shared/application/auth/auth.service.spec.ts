import { BadRequestException, ForbiddenException } from '@nestjs/common';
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
