/**
 * Contas Firebase criadas pela plataforma (dono de cliente novo e usuários
 * adicionados pelo admin). Reaproveita a conta quando o e-mail já tem uma.
 * @module platform/application
 */
import { HttpStatus } from '@nestjs/common';
import { CodedHttpException, ErrorCode } from '@/shared/domain/errors/error-codes';
import { firebaseAuth } from '@/shared/infrastructure/auth/firebase.config';

export interface FirebaseAccount {
    uid: string;
    /** true quando a conta foi criada nesta chamada (e pode ser desfeita). */
    created: boolean;
}

const CREATE_ERRORS: Record<string, { status: number; code: ErrorCode; message: string }> = {
    'auth/phone-number-already-exists': {
        status: HttpStatus.CONFLICT,
        code: ErrorCode.CONFLICT,
        message: 'Telefone já usado por outra conta',
    },
    'auth/email-already-exists': {
        status: HttpStatus.CONFLICT,
        code: ErrorCode.CONFLICT,
        message: 'E-mail já usado por outra conta',
    },
    'auth/invalid-phone-number': {
        status: HttpStatus.BAD_REQUEST,
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Telefone inválido',
    },
    'auth/invalid-email': {
        status: HttpStatus.BAD_REQUEST,
        code: ErrorCode.VALIDATION_ERROR,
        message: 'E-mail inválido',
    },
};

function firebaseErrorCode(err: unknown): string | undefined {
    return typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code: unknown }).code)
        : undefined;
}

/** Devolve a conta do e-mail, criando-a (sem senha) quando não existe. */
export async function ensureFirebaseAccount(input: {
    email: string;
    name: string;
    phone?: string | null;
}): Promise<FirebaseAccount> {
    try {
        const existing = await firebaseAuth().getUserByEmail(input.email);
        return { uid: existing.uid, created: false };
    } catch (err) {
        if (firebaseErrorCode(err) !== 'auth/user-not-found') throw err;
    }

    try {
        const created = await firebaseAuth().createUser({
            email: input.email,
            displayName: input.name,
            ...(input.phone ? { phoneNumber: input.phone } : {}),
        });
        return { uid: created.uid, created: true };
    } catch (err) {
        const mapped = CREATE_ERRORS[firebaseErrorCode(err) ?? ''];
        if (mapped) throw new CodedHttpException(mapped.status, mapped.code, mapped.message);
        throw err;
    }
}

/** Libera o login da conta nova (a sessão exige a claim `activationCompleted`). */
export async function markAccountActivated(uid: string): Promise<void> {
    await firebaseAuth().setCustomUserClaims(uid, { activationCompleted: true });
}

/** Desfaz a conta se ela foi criada nesta chamada; contas antigas nunca são apagadas. */
export async function discardCreatedAccount(account: FirebaseAccount): Promise<void> {
    if (!account.created) return;
    await firebaseAuth()
        .deleteUser(account.uid)
        .catch(() => undefined);
}

/** Envia o e-mail de definir senha. Melhor esforço: devolve false em qualquer falha. */
export async function sendActivationEmail(
    webApiKey: string | undefined,
    email: string,
): Promise<boolean> {
    if (!webApiKey) return false;
    try {
        const res = await fetch(
            `https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${webApiKey}`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ requestType: 'PASSWORD_RESET', email }),
            },
        );
        return res.ok;
    } catch {
        return false;
    }
}
