import type { NextFunction, Request, Response } from 'express';
import {
    CORRELATION_HEADER,
    correlationIdMiddleware,
    resolveCorrelationId,
} from './correlation-id';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe('resolveCorrelationId', () => {
    it('reaproveita um id seguro recebido', () => {
        expect(resolveCorrelationId('3f9a1c2e-7b1d-4c55-9e0a-1b2c3d4e5f60')).toBe(
            '3f9a1c2e-7b1d-4c55-9e0a-1b2c3d4e5f60',
        );
    });

    it('gera um UUID quando não há id', () => {
        expect(resolveCorrelationId(undefined)).toMatch(UUID);
    });

    it.each([
        ['com barra', 'logs/../admin'],
        ['com espaço', 'abc def ghi'],
        ['curto demais', 'abc'],
        ['longo demais', 'a'.repeat(129)],
    ])('troca por UUID um id %s', (_label, value) => {
        expect(resolveCorrelationId(value)).toMatch(UUID);
    });

    it('usa o primeiro valor quando o cabeçalho vem repetido', () => {
        expect(resolveCorrelationId(['abcdefgh-1', 'zzzzzzzz-2'])).toBe('abcdefgh-1');
    });
});

describe('correlationIdMiddleware', () => {
    it('grava o id na requisição e na resposta e segue', () => {
        const req = { headers: { [CORRELATION_HEADER]: 'abcdefgh-1234' } } as unknown as Request;
        const setHeader = vi.fn();
        const res = { setHeader } as unknown as Response;
        const next = vi.fn() as NextFunction;

        correlationIdMiddleware(req, res, next);

        expect(req.headers[CORRELATION_HEADER]).toBe('abcdefgh-1234');
        expect(setHeader).toHaveBeenCalledWith(CORRELATION_HEADER, 'abcdefgh-1234');
        expect(next).toHaveBeenCalledOnce();
    });

    it('gera um id quando a requisição não traz', () => {
        const req = { headers: {} } as unknown as Request;
        const setHeader = vi.fn();

        correlationIdMiddleware(req, { setHeader } as unknown as Response, vi.fn());

        expect(req.headers[CORRELATION_HEADER]).toMatch(UUID);
        expect(setHeader).toHaveBeenCalledWith(CORRELATION_HEADER, req.headers[CORRELATION_HEADER]);
    });
});
