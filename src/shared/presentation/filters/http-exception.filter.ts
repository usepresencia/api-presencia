import {
    ExceptionFilter,
    Catch,
    ArgumentsHost,
    HttpException,
    HttpStatus,
    Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
    CodedHttpException,
    type ErrorCode,
    defaultErrorCode,
} from '@/shared/domain/errors/error-codes';
import {
    CORRELATION_HEADER,
    resolveCorrelationId,
} from '@/shared/infrastructure/logging/correlation-id';
import type {
    ApiErrorLogInput,
    ErrorLogSink,
} from '@/shared/infrastructure/logging/error-log.writer';

/**
 * Filtro global: 5xx e erros não tratados devolvem corpo genérico; 4xx mantêm o
 * corpo original (compatibilidade com web-presencia e ouvidoria). Toda resposta
 * de erro traz `code` estável e `correlationId`.
 */
@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
    private readonly logger = new Logger(GlobalExceptionFilter.name);

    constructor(private readonly errorLog?: ErrorLogSink) {}

    catch(exception: unknown, host: ArgumentsHost): void {
        const ctx = host.switchToHttp();
        const response = ctx.getResponse<Response>();
        const request = ctx.getRequest<Request>();

        const correlationId = this.correlationIdOf(request, response);
        const status =
            exception instanceof HttpException
                ? exception.getStatus()
                : HttpStatus.INTERNAL_SERVER_ERROR;
        const code: ErrorCode =
            exception instanceof CodedHttpException ? exception.code : defaultErrorCode(status);
        const logMsg = `[${request.method}] ${request.url} → ${status} (${correlationId})`;

        if (status >= 500) {
            const isError = exception instanceof Error;
            this.logger.error(
                `${logMsg} - ${isError ? exception.message : String(exception)}`,
                isError ? exception.stack : undefined,
            );
            void this.errorLog?.write(
                this.buildLogInput(exception, request, status, code, correlationId),
            );
            response.status(status).json({
                statusCode: status,
                message: 'Erro interno no servidor',
                error: 'Internal Server Error',
                code,
                correlationId,
            });
            return;
        }

        const exceptionResponse = (exception as HttpException).getResponse();
        this.logger.warn(`${logMsg} - ${JSON.stringify(exceptionResponse)}`);
        const body =
            typeof exceptionResponse === 'string'
                ? { statusCode: status, message: exceptionResponse }
                : exceptionResponse;
        response.status(status).json({ ...body, code, correlationId });
    }

    private correlationIdOf(request: Request, response: Response): string {
        const fromResponse = response.getHeader(CORRELATION_HEADER);
        return typeof fromResponse === 'string'
            ? fromResponse
            : resolveCorrelationId(request.headers[CORRELATION_HEADER]);
    }

    private buildLogInput(
        exception: unknown,
        request: Request,
        status: number,
        code: ErrorCode,
        correlationId: string,
    ): ApiErrorLogInput {
        const isError = exception instanceof Error;
        const route = (request.route as { path?: string } | undefined)?.path;
        const headerTenant = request.headers['x-tenant-id'];
        const tenantId =
            typeof headerTenant === 'string' && headerTenant
                ? headerTenant
                : route?.includes('tenants/:id')
                  ? (request.params as Record<string, string> | undefined)?.id
                  : undefined;
        const user = (request as Request & { user?: { firebaseUid?: string } }).user;
        return {
            correlationId,
            message: isError ? exception.message : String(exception),
            stack: isError ? exception.stack : undefined,
            code,
            status,
            method: request.method,
            route,
            path: request.path,
            tenantId,
            userUid: user?.firebaseUid,
        };
    }
}
