import { ValidationPipe, RequestMethod, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { WsAdapter } from '@nestjs/platform-ws';
import { json } from 'express';
import type { Request } from 'express';
import { AppModule } from '@/app.module';
import { GlobalExceptionFilter } from '@/shared/presentation/filters/http-exception.filter';
import { correlationIdMiddleware } from '@/shared/infrastructure/logging/correlation-id';
import { ErrorLogWriter } from '@/shared/infrastructure/logging/error-log.writer';

async function bootstrap() {
    const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
    app.use(correlationIdMiddleware);
    app.use(
        json({
            verify: (req: Request, _res, buf: Buffer) => {
                // Preserva rawBody para validação HMAC de webhooks (Meta/WhatsApp).
                (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
            },
        }),
    );
    app.useWebSocketAdapter(new WsAdapter(app));

    const configService = app.get(ConfigService);
    const allowedOrigins = configService
        .get<string>('CORS_ALLOWED_ORIGINS', '')
        .split(',')
        .map(o => o.trim())
        .filter(Boolean);

    app.enableCors({
        origin: allowedOrigins.length > 0 ? allowedOrigins : false,
        methods: 'GET,HEAD,PUT,PATCH,POST,DELETE',
        credentials: true,
    });

    app.setGlobalPrefix('api/v1', {
        exclude: [
            { path: 'oauth/google/calendar/callback', method: RequestMethod.GET },
            { path: 'webhook/google/calendar', method: RequestMethod.POST },
            { path: 'webhook/whatsapp', method: RequestMethod.ALL },
            { path: 'webhook/whatsapp/evolution', method: RequestMethod.ALL },
        ],
    });
    app.useGlobalFilters(new GlobalExceptionFilter(app.get(ErrorLogWriter)));
    app.useGlobalPipes(
        new ValidationPipe({
            whitelist: true,
            transform: true,
        }),
    );

    if (
        configService.get<string>('NODE_ENV') === 'development' &&
        !configService.get<string>('CLAIM_SESSION_SECRET')
    ) {
        Logger.warn(
            'CLAIM_SESSION_SECRET não configurado — POST /auth/claim aberto sem autenticação. Configure em ambientes não-locais.',
            'Bootstrap',
        );
    }

    const port = app.get(ConfigService).get<number>('PORT') ?? 3333;
    await app.listen(port);
}
bootstrap().catch(error => {
    console.error('Failed to bootstrap Nest application', error);
    process.exit(1);
});
