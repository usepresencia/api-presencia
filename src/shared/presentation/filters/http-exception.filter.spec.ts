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
