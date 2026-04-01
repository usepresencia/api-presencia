import {
    ExceptionFilter,
    Catch,
    ArgumentsHost,
    HttpException,
    HttpStatus,
    Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
    private readonly logger = new Logger(GlobalExceptionFilter.name);

    catch(exception: unknown, host: ArgumentsHost): void {
        const ctx = host.switchToHttp();
        const response = ctx.getResponse<Response>();
        const request = ctx.getRequest<Request>();

        if (exception instanceof HttpException) {
            const status = exception.getStatus();
            const exceptionResponse = exception.getResponse();
            const logMsg = `[${request.method}] ${request.url} → ${status}`;

            if (status >= 500) {
                this.logger.error(logMsg, exception.stack);
                response.status(status).json({
                    statusCode: status,
                    message: 'Erro interno no servidor',
                    error: 'Internal Server Error',
                });
            } else {
                this.logger.warn(`${logMsg} — ${JSON.stringify(exceptionResponse)}`);
                response.status(status).json(exceptionResponse);
            }
            return;
        }

        // Plain Error / erros não tratados → 500 genérico
        const isError = exception instanceof Error;
        this.logger.error(
            `[${request.method}] ${request.url} — Unhandled: ${isError ? exception.message : String(exception)}`,
            isError ? exception.stack : undefined,
        );
        response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
            statusCode: 500,
            message: 'Erro interno no servidor',
            error: 'Internal Server Error',
        });
    }
}
