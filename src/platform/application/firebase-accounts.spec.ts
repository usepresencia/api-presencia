import { CodedHttpException } from '@/shared/domain/errors/error-codes';
import {
    discardCreatedAccount,
    findFirebaseAccountByEmail,
    ensureFirebaseAccount,
    updateFirebaseAccount,
    markAccountActivated,
    sendActivationEmail,
} from './firebase-accounts';

const auth = {
    getUserByEmail: vi.fn(),
    createUser: vi.fn(),
    setCustomUserClaims: vi.fn(),
    deleteUser: vi.fn(),
    getUser: vi.fn(),
    updateUser: vi.fn(),
};

vi.mock('@/shared/infrastructure/auth/firebase.config', () => ({
    firebaseAuth: () => auth,
}));

const notFound = Object.assign(new Error('no user'), { code: 'auth/user-not-found' });

describe('ensureFirebaseAccount', () => {
    beforeEach(() => Object.values(auth).forEach(fn => fn.mockReset()));

    it('reaproveita a conta existente', async () => {
        auth.getUserByEmail.mockResolvedValue({ uid: 'fb-old' });

        const account = await ensureFirebaseAccount({ email: 'a@b.com', name: 'Ana' });

        expect(account).toEqual({ uid: 'fb-old', created: false });
        expect(auth.createUser).not.toHaveBeenCalled();
    });

    it('cria a conta quando o e-mail não tem uma', async () => {
        auth.getUserByEmail.mockRejectedValue(notFound);
        auth.createUser.mockResolvedValue({ uid: 'fb-new' });

        const account = await ensureFirebaseAccount({
            email: 'a@b.com',
            name: 'Ana',
            phone: '+5511999999999',
        });

        expect(auth.createUser).toHaveBeenCalledWith({
            email: 'a@b.com',
            displayName: 'Ana',
            phoneNumber: '+5511999999999',
        });
        expect(account).toEqual({ uid: 'fb-new', created: true });
    });

    it('não envia phoneNumber vazio', async () => {
        auth.getUserByEmail.mockRejectedValue(notFound);
        auth.createUser.mockResolvedValue({ uid: 'fb-new' });

        await ensureFirebaseAccount({ email: 'a@b.com', name: 'Ana', phone: null });

        expect(auth.createUser).toHaveBeenCalledWith({ email: 'a@b.com', displayName: 'Ana' });
    });

    it.each([
        ['auth/phone-number-already-exists', 409, 'CONFLICT'],
        ['auth/email-already-exists', 409, 'CONFLICT'],
        ['auth/invalid-phone-number', 400, 'VALIDATION_ERROR'],
        ['auth/invalid-email', 400, 'VALIDATION_ERROR'],
    ])('%s vira %i %s', async (firebaseCode, status, code) => {
        auth.getUserByEmail.mockRejectedValue(notFound);
        auth.createUser.mockRejectedValue(Object.assign(new Error('x'), { code: firebaseCode }));

        const err = await ensureFirebaseAccount({ email: 'a@b.com', name: 'Ana' }).catch(
            (e: unknown) => e,
        );

        expect(err).toBeInstanceOf(CodedHttpException);
        expect((err as CodedHttpException).getStatus()).toBe(status);
        expect((err as CodedHttpException).code).toBe(code);
    });

    it('propaga erro inesperado na busca', async () => {
        auth.getUserByEmail.mockRejectedValue(new Error('network'));

        await expect(ensureFirebaseAccount({ email: 'a@b.com', name: 'Ana' })).rejects.toThrow(
            'network',
        );
    });
});

describe('markAccountActivated e discardCreatedAccount', () => {
    beforeEach(() => Object.values(auth).forEach(fn => fn.mockReset()));

    it('marca a claim de ativação', async () => {
        await markAccountActivated('fb-new');
        expect(auth.setCustomUserClaims).toHaveBeenCalledWith('fb-new', {
            activationCompleted: true,
        });
    });

    it('apaga só conta criada nesta chamada', async () => {
        auth.deleteUser.mockResolvedValue(undefined);

        await discardCreatedAccount({ uid: 'fb-old', created: false });
        await discardCreatedAccount({ uid: 'fb-new', created: true });

        expect(auth.deleteUser).toHaveBeenCalledOnce();
        expect(auth.deleteUser).toHaveBeenCalledWith('fb-new');
    });

    it('não lança se apagar falhar', async () => {
        auth.deleteUser.mockRejectedValue(new Error('x'));
        await expect(
            discardCreatedAccount({ uid: 'fb-new', created: true }),
        ).resolves.toBeUndefined();
    });
});

describe('sendActivationEmail', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('pede o e-mail de redefinição de senha e devolve true', async () => {
        const fetchMock = vi.fn().mockResolvedValue({ ok: true });
        vi.stubGlobal('fetch', fetchMock);

        await expect(sendActivationEmail('key-1', 'a@b.com')).resolves.toBe(true);
        expect(fetchMock).toHaveBeenCalledWith(
            'https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=key-1',
            expect.objectContaining({
                method: 'POST',
                body: JSON.stringify({ requestType: 'PASSWORD_RESET', email: 'a@b.com' }),
            }),
        );
    });

    it('devolve false sem chave, com resposta de erro ou com falha de rede', async () => {
        await expect(sendActivationEmail(undefined, 'a@b.com')).resolves.toBe(false);
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
        await expect(sendActivationEmail('k', 'a@b.com')).resolves.toBe(false);
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('net')));
        await expect(sendActivationEmail('k', 'a@b.com')).resolves.toBe(false);
    });
});

describe('updateFirebaseAccount', () => {
    beforeEach(() => Object.values(auth).forEach(fn => fn.mockReset()));

    const current = {
        uid: 'fb-1',
        displayName: 'Ana',
        email: 'ana@x.com',
        phoneNumber: '+5511900000000',
    };

    it('atualiza só o que mudou e devolve os valores anteriores para desfazer', async () => {
        auth.getUser.mockResolvedValue(current);
        auth.updateUser.mockResolvedValue(current);

        const previous = await updateFirebaseAccount('fb-1', {
            email: 'nova@x.com',
            phone: '+5511999999999',
        });

        expect(auth.updateUser).toHaveBeenCalledWith('fb-1', {
            email: 'nova@x.com',
            phoneNumber: '+5511999999999',
        });
        expect(previous).toEqual({ email: 'ana@x.com', phone: '+5511900000000' });
    });

    it('phone null remove o telefone da conta', async () => {
        auth.getUser.mockResolvedValue(current);
        auth.updateUser.mockResolvedValue(current);

        await updateFirebaseAccount('fb-1', { phone: null });

        expect(auth.updateUser).toHaveBeenCalledWith('fb-1', { phoneNumber: null });
    });

    it('nome muda o displayName', async () => {
        auth.getUser.mockResolvedValue(current);
        auth.updateUser.mockResolvedValue(current);

        const previous = await updateFirebaseAccount('fb-1', { name: 'Ana Souza' });

        expect(auth.updateUser).toHaveBeenCalledWith('fb-1', { displayName: 'Ana Souza' });
        expect(previous).toEqual({ name: 'Ana' });
    });

    it('sem mudança nenhuma não chama o Firebase', async () => {
        auth.getUser.mockResolvedValue(current);

        const previous = await updateFirebaseAccount('fb-1', {
            name: 'Ana',
            email: 'ana@x.com',
            phone: '+5511900000000',
        });

        expect(auth.updateUser).not.toHaveBeenCalled();
        expect(previous).toEqual({});
    });

    it.each([
        ['auth/email-already-exists', 409, 'CONFLICT'],
        ['auth/phone-number-already-exists', 409, 'CONFLICT'],
        ['auth/invalid-phone-number', 400, 'VALIDATION_ERROR'],
        ['auth/invalid-email', 400, 'VALIDATION_ERROR'],
    ])('%s vira %i %s', async (firebaseCode, status, code) => {
        auth.getUser.mockResolvedValue(current);
        auth.updateUser.mockRejectedValue(Object.assign(new Error('x'), { code: firebaseCode }));

        const err = await updateFirebaseAccount('fb-1', { email: 'b@x.com' }).catch(
            (e: unknown) => e,
        );

        expect(err).toBeInstanceOf(CodedHttpException);
        expect((err as CodedHttpException).getStatus()).toBe(status);
        expect((err as CodedHttpException).code).toBe(code);
    });
});

describe('findFirebaseAccountByEmail', () => {
    beforeEach(() => Object.values(auth).forEach(fn => fn.mockReset()));

    it('devolve uid, nome e e-mail da conta existente', async () => {
        auth.getUserByEmail.mockResolvedValue({
            uid: 'fb-9',
            displayName: 'Cesar Pisa',
            email: 'pisa.cesar@presencia.com.br',
        });

        await expect(findFirebaseAccountByEmail('Pisa.Cesar@presencia.com.br ')).resolves.toEqual({
            uid: 'fb-9',
            name: 'Cesar Pisa',
            email: 'pisa.cesar@presencia.com.br',
        });
        expect(auth.getUserByEmail).toHaveBeenCalledWith('pisa.cesar@presencia.com.br');
    });

    it('sem nome na conta usa o e-mail como nome', async () => {
        auth.getUserByEmail.mockResolvedValue({
            uid: 'fb-9',
            displayName: undefined,
            email: 'a@x.com',
        });

        await expect(findFirebaseAccountByEmail('a@x.com')).resolves.toMatchObject({
            name: 'a@x.com',
        });
    });

    it('e-mail sem conta devolve null', async () => {
        auth.getUserByEmail.mockRejectedValue(notFound);

        await expect(findFirebaseAccountByEmail('a@x.com')).resolves.toBeNull();
    });

    it('e-mail inválido devolve null (não é erro de servidor)', async () => {
        auth.getUserByEmail.mockRejectedValue(
            Object.assign(new Error('x'), { code: 'auth/invalid-email' }),
        );

        await expect(findFirebaseAccountByEmail('nao-e-email')).resolves.toBeNull();
    });

    it('erro inesperado é propagado', async () => {
        auth.getUserByEmail.mockRejectedValue(new Error('network'));

        await expect(findFirebaseAccountByEmail('a@x.com')).rejects.toThrow('network');
    });
});
