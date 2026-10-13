import { HttpStatus } from '@nestjs/common';
import { CodedHttpException, ErrorCode, defaultErrorCode } from './error-codes';

describe('defaultErrorCode', () => {
    it.each([
        [400, 'VALIDATION_ERROR'],
        [401, 'UNAUTHORIZED'],
        [403, 'FORBIDDEN'],
        [404, 'NOT_FOUND'],
        [409, 'CONFLICT'],
        [418, 'HTTP_ERROR'],
        [500, 'INTERNAL_ERROR'],
        [503, 'INTERNAL_ERROR'],
    ])('status %i vira %s', (status, code) => {
        expect(defaultErrorCode(status)).toBe(code);
    });
});

describe('CodedHttpException', () => {
    it('carrega status, código e mensagem', () => {
        const err = new CodedHttpException(
            HttpStatus.CONFLICT,
            ErrorCode.MEMBER_ALREADY_EXISTS,
            'Usuário já é membro deste cliente',
        );

        expect(err.getStatus()).toBe(409);
        expect(err.code).toBe('MEMBER_ALREADY_EXISTS');
        expect(err.getResponse()).toEqual({
            statusCode: 409,
            message: 'Usuário já é membro deste cliente',
            error: 'MEMBER_ALREADY_EXISTS',
        });
    });
});
