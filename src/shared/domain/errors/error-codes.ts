/**
 * Códigos estáveis de erro devolvidos pela API no campo `code`. Os clientes
 * (web-admin-console) mapeiam esses códigos para textos próprios e nunca
 * exibem a mensagem do servidor.
 * @module shared/domain/errors
 */
import { HttpException } from '@nestjs/common';

export const ErrorCode = {
    VALIDATION_ERROR: 'VALIDATION_ERROR',
    UNAUTHORIZED: 'UNAUTHORIZED',
    FORBIDDEN: 'FORBIDDEN',
    NOT_FOUND: 'NOT_FOUND',
    TENANT_NOT_FOUND: 'TENANT_NOT_FOUND',
    MEMBER_NOT_FOUND: 'MEMBER_NOT_FOUND',
    CONFLICT: 'CONFLICT',
    MEMBER_ALREADY_EXISTS: 'MEMBER_ALREADY_EXISTS',
    LAST_ADMIN: 'LAST_ADMIN',
    PENDING_PURCHASE: 'PENDING_PURCHASE',
    OWNER_EMAIL_IN_USE: 'OWNER_EMAIL_IN_USE',
    HTTP_ERROR: 'HTTP_ERROR',
    INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

/** Código usado quando a exceção não traz um código próprio. */
export function defaultErrorCode(status: number): ErrorCode {
    if (status >= 500) return ErrorCode.INTERNAL_ERROR;
    switch (status) {
        case 400:
            return ErrorCode.VALIDATION_ERROR;
        case 401:
            return ErrorCode.UNAUTHORIZED;
        case 403:
            return ErrorCode.FORBIDDEN;
        case 404:
            return ErrorCode.NOT_FOUND;
        case 409:
            return ErrorCode.CONFLICT;
        default:
            return ErrorCode.HTTP_ERROR;
    }
}

/** HttpException com código estável, lido pelo GlobalExceptionFilter. */
export class CodedHttpException extends HttpException {
    constructor(
        status: number,
        readonly code: ErrorCode,
        message: string,
    ) {
        super({ statusCode: status, message, error: code }, status);
    }
}
