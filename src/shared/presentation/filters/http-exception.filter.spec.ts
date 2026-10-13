import {
    type ArgumentsHost,
    BadRequestException,
    HttpException,
    Logger,
    NotFoundException,
} from '@nestjs/common';
import { CodedHttpException, ErrorCode } from '@/shared/domain/errors/error-codes';
import { GlobalExceptionFilter } from './http-exception.filter';

function makeHost(request: Record<string, unknown> = {}) {
    const headers: Record<string, string> = { 'x-correlation-id': 'corr-12345678' };
    const json = vi.fn();
    const response = {
        status: vi.fn().mockReturnThis(),
        json,
        getHeader: (name: string) => headers[name],
    };
    const req = {
        method: 'GET',
        url: '/api/v1/platform/tenants?token=segredo',
        path: '/api/v1/platform/tenants',
        headers: {},
        params: {},
        ...request,
    };
    const host = {
        switchToHttp: () => ({ getResponse: () => response, getRequest: () => req }),
    } as unknown as ArgumentsHost;
    return { host, response, json };
}

describe('GlobalExceptionFilter', () => {
    beforeEach(() => {
        vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
        vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    });
    afterEach(() => vi.restoreAllMocks());

    it('404 mantém o corpo e acrescenta code e correlationId', () => {
        const { host, response, json } = makeHost();

        new GlobalExceptionFilter().catch(new NotFoundException('Tenant x não encontrado'), host);

        expect(response.status).toHaveBeenCalledWith(404);
        expect(json).toHaveBeenCalledWith({
            statusCode: 404,
            message: 'Tenant x não encontrado',
            error: 'Not Found',
            code: 'NOT_FOUND',
            correlationId: 'corr-12345678',
        });
    });

    it('usa o código da CodedHttpException', () => {
        const { host, json } = makeHost();

        new GlobalExceptionFilter().catch(
            new CodedHttpException(422, ErrorCode.LAST_ADMIN, 'Último administrador'),
            host,
        );

        expect(json).toHaveBeenCalledWith(
            expect.objectContaining({ statusCode: 422, code: 'LAST_ADMIN' }),
        );
    });

    it('400 de validação preserva a lista de mensagens', () => {
        const { host, json } = makeHost();

        new GlobalExceptionFilter().catch(
            new BadRequestException(['email must be an email']),
            host,
        );

        expect(json).toHaveBeenCalledWith(
            expect.objectContaining({
                message: ['email must be an email'],
                code: 'VALIDATION_ERROR',
            }),
        );
    });

    it('HttpException com corpo string vira objeto', () => {
        const { host, json } = makeHost();

        new GlobalExceptionFilter().catch(new HttpException('Bule', 418), host);

        expect(json).toHaveBeenCalledWith({
            statusCode: 418,
            message: 'Bule',
            code: 'HTTP_ERROR',
            correlationId: 'corr-12345678',
        });
    });

    it('erro não tratado vira 500 genérico, sem a mensagem original', () => {
        const { host, response, json } = makeHost();

        new GlobalExceptionFilter().catch(new Error('connection refused 10.0.0.5'), host);

        expect(response.status).toHaveBeenCalledWith(500);
        expect(json).toHaveBeenCalledWith({
            statusCode: 500,
            message: 'Erro interno no servidor',
            error: 'Internal Server Error',
            code: 'INTERNAL_ERROR',
            correlationId: 'corr-12345678',
        });
    });
});

describe('GlobalExceptionFilter gravando nos Logs', () => {
    beforeEach(() => {
        vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
        vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    });
    afterEach(() => vi.restoreAllMocks());

    it('grava o 5xx com a mensagem original, sem query string', () => {
        const write = vi.fn().mockResolvedValue(undefined);
        const err = new Error('connection refused');
        const { host } = makeHost({
            method: 'POST',
            route: { path: '/api/v1/platform/tenants' },
            headers: { 'x-tenant-id': 't1' },
            user: { firebaseUid: 'fb-admin' },
        });

        new GlobalExceptionFilter({ write }).catch(err, host);

        expect(write).toHaveBeenCalledWith({
            correlationId: 'corr-12345678',
            message: 'connection refused',
            stack: err.stack,
            code: 'INTERNAL_ERROR',
            status: 500,
            method: 'POST',
            route: '/api/v1/platform/tenants',
            path: '/api/v1/platform/tenants',
            tenantId: 't1',
            userUid: 'fb-admin',
        });
    });

    it('usa o :id da rota de tenant quando não há x-tenant-id', () => {
        const write = vi.fn().mockResolvedValue(undefined);
        const { host } = makeHost({
            route: { path: '/api/v1/platform/tenants/:id/members' },
            params: { id: 't9' },
        });

        new GlobalExceptionFilter({ write }).catch(new Error('x'), host);

        expect(write).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 't9' }));
    });

    it.each([
        ['401', new HttpException('Unauthorized', 401)],
        ['409', new CodedHttpException(409, ErrorCode.MEMBER_ALREADY_EXISTS, 'já é membro')],
        ['404', new NotFoundException()],
    ])('não grava %s', (_label, exception) => {
        const write = vi.fn();
        const { host } = makeHost();

        new GlobalExceptionFilter({ write }).catch(exception, host);

        expect(write).not.toHaveBeenCalled();
    });
});
