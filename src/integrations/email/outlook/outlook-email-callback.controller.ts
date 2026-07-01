import { BadRequestException, Controller, Get, Inject, Logger, Query, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import type { Response } from 'express';
import { EMAIL_INTEGRATION_CONNECTION_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type {
    EmailIntegrationConnection,
    IEmailIntegrationConnectionRepository,
} from '@/shared/model/repositories/email-integration.repository.interface';
import { OutlookEmailOAuthService } from './outlook-email-oauth.service';
import { OutlookEmailService } from './outlook-email.service';

function decodeState<T>(state: string): T {
    return JSON.parse(Buffer.from(state, 'base64url').toString('utf8')) as T;
}

@Controller('oauth/outlook/email')
export class OutlookEmailCallbackController {
    private readonly logger = new Logger(OutlookEmailCallbackController.name);

    constructor(
        private readonly oauth: OutlookEmailOAuthService,
        private readonly outlookService: OutlookEmailService,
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
                    'Autorização Outlook incompleta. Reconecte com acesso offline.',
                );
            }

            const connection: EmailIntegrationConnection = {
                id: randomUUID(),
                tenantId,
                professionalProfileId,
                provider: 'outlook',
                refreshToken: tokens.refresh_token,
                accessToken: tokens.access_token,
                accessTokenExpiresAt: new Date(Date.now() + tokens.expires_in * 1000),
                gmailPubSubTopic: null,
                gmailEmailAddress: null,
                gmailHistoryId: null,
                graphSubscriptionId: null,
                graphSubscriptionExp: null,
            };

            await this.repo.save(connection);

            const webhookBaseUrl = this.config.get<string>('WEBHOOK_BASE_URL');
            if (webhookBaseUrl) {
                await this.outlookService.createGraphSubscription(
                    connection,
                    `${webhookBaseUrl}/webhook/outlook/email`,
                );
            }

            res.redirect(`${frontendUrl}/oauth/outlook/email`);
        } catch (err) {
            this.logger.error(
                'Falha no callback Outlook OAuth',
                err instanceof Error ? err.stack : err,
            );
            res.redirect(`${frontendUrl}/oauth/outlook/email?error=true`);
        }
    }
}
