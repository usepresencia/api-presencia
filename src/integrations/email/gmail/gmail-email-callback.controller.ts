import { BadRequestException, Controller, Get, Inject, Logger, Query, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import type { Response } from 'express';
import { EMAIL_INTEGRATION_CONNECTION_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type {
    EmailIntegrationConnection,
    IEmailIntegrationConnectionRepository,
} from '@/shared/model/repositories/email-integration.repository.interface';
import { GmailEmailOAuthService } from './gmail-email-oauth.service';
import { GmailEmailService } from './gmail-email.service';

function decodeState<T>(state: string): T {
    return JSON.parse(Buffer.from(state, 'base64url').toString('utf8')) as T;
}

@Controller('oauth/google/email')
export class GmailEmailCallbackController {
    private readonly logger = new Logger(GmailEmailCallbackController.name);

    constructor(
        private readonly oauth: GmailEmailOAuthService,
        private readonly gmailService: GmailEmailService,
        private readonly config: ConfigService,
        @Inject(EMAIL_INTEGRATION_CONNECTION_REPOSITORY)
        private readonly repo: IEmailIntegrationConnectionRepository,
    ) {}

    @Get('callback')
    async handleCallback(
        @Query('code') code: string,
        @Query('state') state: string,
        @Res() res: Response,
    ): Promise<void> {
        const frontendUrl = this.config.get<string>('FRONTEND_URL') ?? '';
        try {
            if (!code || !state) throw new BadRequestException('Parâmetros inválidos');

            const { tenantId, professionalProfileId } = decodeState<{
                tenantId: string;
                professionalProfileId: string;
            }>(state);

            const tokens = await this.oauth.exchangeCodeForTokens(code);
            if (!tokens.refresh_token) {
                throw new BadRequestException(
                    'Autorização Gmail incompleta. Reconecte com acesso offline.',
                );
            }

            const connection: EmailIntegrationConnection = {
                id: randomUUID(),
                tenantId,
                professionalProfileId,
                provider: 'gmail',
                refreshToken: tokens.refresh_token,
                accessToken: tokens.access_token,
                accessTokenExpiresAt: new Date(Date.now() + tokens.expires_in * 1000),
                gmailPubSubTopic: this.config.get<string>('GOOGLE_PUBSUB_TOPIC') ?? null,
                gmailEmailAddress: null,
                gmailHistoryId: null,
                graphSubscriptionId: null,
                graphSubscriptionExp: null,
            };

            await this.repo.save(connection);
            await this.gmailService.setupWatch(connection);

            res.redirect(`${frontendUrl}/oauth/google/email`);
        } catch (err) {
            this.logger.error(
                'Falha no callback Gmail OAuth',
                err instanceof Error ? err.stack : err,
            );
            res.redirect(`${frontendUrl}/oauth/google/email?error=true`);
        }
    }
}
