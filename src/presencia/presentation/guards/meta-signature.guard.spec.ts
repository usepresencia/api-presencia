import { describe, it, expect } from 'vitest';
import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { createHmac } from 'crypto';
import { MetaSignatureGuard } from './meta-signature.guard';

function makeContext(opts: { rawBody?: Buffer; signatureHeader?: string }): ExecutionContext {
    const req = {
        header: (name: string) =>
            name === 'x-hub-signature-256' ? opts.signatureHeader : undefined,
        rawBody: opts.rawBody,
    };
    return {
        switchToHttp: () => ({
            getRequest: () => req,
        }),
    } as unknown as ExecutionContext;
}

function makeGuard(env: Record<string, string | undefined>) {
    const config = { get: (key: string) => env[key] };
    return new MetaSignatureGuard(config as any);
}

describe('MetaSignatureGuard', () => {
    it('valida a assinatura usando o segredo de META_APP_SECRET (mesmo segredo do app Meta usado no OAuth)', () => {
        const secret = 'shared-meta-app-secret';
        const rawBody = Buffer.from(JSON.stringify({ hello: 'world' }));
        const expectedSig = `sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}`;

        const guard = makeGuard({ META_APP_SECRET: secret, NODE_ENV: 'production' });
        const ctx = makeContext({ rawBody, signatureHeader: expectedSig });

        expect(guard.canActivate(ctx)).toBe(true);
    });

    it('rejeita em produção quando META_APP_SECRET não está configurado', () => {
        const guard = makeGuard({ NODE_ENV: 'production' });
        const ctx = makeContext({});

        expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
    });

    it('permite em desenvolvimento quando META_APP_SECRET não está configurado (com warning)', () => {
        const guard = makeGuard({ NODE_ENV: 'development' });
        const ctx = makeContext({});

        expect(guard.canActivate(ctx)).toBe(true);
    });

    it('rejeita quando a assinatura não bate com o rawBody', () => {
        const secret = 'shared-meta-app-secret';
        const rawBody = Buffer.from(JSON.stringify({ hello: 'world' }));

        const guard = makeGuard({ META_APP_SECRET: secret, NODE_ENV: 'production' });
        const ctx = makeContext({ rawBody, signatureHeader: 'sha256=deadbeef'.padEnd(71, '0') });

        expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
    });
});
