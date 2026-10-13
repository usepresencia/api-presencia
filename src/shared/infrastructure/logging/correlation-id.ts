/**
 * Correlation id por requisição: lido do cabeçalho `x-correlation-id` (enviado
 * pelo web-admin-console) ou gerado aqui, e devolvido no cabeçalho da resposta.
 * O id vira id de documento no Firestore (`logs/{correlationId}`), por isso só
 * aceita letras, números, `_` e `-`.
 * @module shared/infrastructure/logging
 */
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export const CORRELATION_HEADER = 'x-correlation-id';

const SAFE_ID = /^[A-Za-z0-9_-]{8,128}$/;

/** Reaproveita o id recebido quando é seguro; caso contrário gera um UUID novo. */
export function resolveCorrelationId(incoming: unknown): string {
    const value = Array.isArray(incoming) ? incoming[0] : incoming;
    return typeof value === 'string' && SAFE_ID.test(value) ? value : randomUUID();
}

/** Middleware Express: garante o correlation id na requisição e na resposta. */
export function correlationIdMiddleware(req: Request, res: Response, next: NextFunction): void {
    const id = resolveCorrelationId(req.headers[CORRELATION_HEADER]);
    req.headers[CORRELATION_HEADER] = id;
    res.setHeader(CORRELATION_HEADER, id);
    next();
}
