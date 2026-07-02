import {
    CanActivate,
    ExecutionContext,
    Injectable,
    Logger,
    UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import type { Request } from 'express';

/**
 * Valida o header X-Hub-Signature-256 enviado pela Meta em webhooks do WhatsApp.
 * Calcula HMAC-SHA256(rawBody, META_APP_SECRET) e compara em tempo constante.
 * META_APP_SECRET é o mesmo segredo do app Meta usado no fluxo OAuth
 * (Embedded Signup/COEX) — não há um segredo separado para webhooks.
 *
 * Requer que main.ts preserve o rawBody via bodyParser.json({ verify }).
 * Se META_APP_SECRET não estiver configurado em NODE_ENV=development,
 * o guard deixa passar com warning (para permitir testes locais).
 */
@Injectable()
export class MetaSignatureGuard implements CanActivate {
    private readonly logger = new Logger(MetaSignatureGuard.name);

    constructor(private readonly config: ConfigService) {}

    canActivate(ctx: ExecutionContext): boolean {
        const req = ctx.switchToHttp().getRequest<Request & { rawBody?: Buffer }>();
        const appSecret = this.config.get<string>('META_APP_SECRET');
        const nodeEnv = this.config.get<string>('NODE_ENV');

        if (!appSecret) {
            if (nodeEnv === 'production') {
                this.logger.error(
                    '[META_SIG] META_APP_SECRET not configured in production — rejecting',
                );
                throw new UnauthorizedException('Webhook signature validation misconfigured');
            }
            this.logger.warn('[META_SIG] META_APP_SECRET not set — allowing in development');
            return true;
        }

        const headerValue = req.header('x-hub-signature-256');
        if (!headerValue || !headerValue.startsWith('sha256=')) {
            this.logger.warn('[META_SIG] Missing or malformed X-Hub-Signature-256 header');
            throw new UnauthorizedException('Invalid signature header');
        }

        if (!req.rawBody || req.rawBody.length === 0) {
            this.logger.error('[META_SIG] rawBody missing — bootstrap not configured correctly');
            throw new UnauthorizedException('Cannot verify signature');
        }

        const providedHex = headerValue.slice('sha256='.length);
        const expectedHex = createHmac('sha256', appSecret).update(req.rawBody).digest('hex');

        let providedBuf: Buffer;
        let expectedBuf: Buffer;
        try {
            providedBuf = Buffer.from(providedHex, 'hex');
            expectedBuf = Buffer.from(expectedHex, 'hex');
        } catch {
            throw new UnauthorizedException('Invalid signature encoding');
        }

        if (providedBuf.length !== expectedBuf.length) {
            this.logger.warn('[META_SIG] Signature length mismatch');
            throw new UnauthorizedException('Invalid signature');
        }

        if (!timingSafeEqual(providedBuf, expectedBuf)) {
            this.logger.warn('[META_SIG] Signature mismatch');
            throw new UnauthorizedException('Invalid signature');
        }

        return true;
    }
}
