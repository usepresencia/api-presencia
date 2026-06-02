import { Controller, Get, Query, BadRequestException, Inject, Res, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Response } from 'express';
import { GoogleOAuthService } from '@/integrations/google/google-oauth.service';
import { GoogleCalendarService } from '@/integrations/google/google-calendar.service';
import { GOOGLE_CALENDAR_CONNECTION_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type {
    GoogleCalendarConnection,
    IGoogleCalendarConnectionRepository,
} from '@/shared/model/repositories/google-calendar.repository.interface';

function decodeState<T>(state: string): T {
    const json = Buffer.from(state, 'base64url').toString('utf8');
    return JSON.parse(json) as T;
}

@Controller('oauth/google/calendar')
export class GoogleCalendarCallbackController {
    private readonly logger = new Logger(GoogleCalendarCallbackController.name);

    constructor(
        private readonly oauth: GoogleOAuthService,
        private readonly googleCalendar: GoogleCalendarService,
        private readonly config: ConfigService,
        @Inject(GOOGLE_CALENDAR_CONNECTION_REPOSITORY)
        private readonly connections: IGoogleCalendarConnectionRepository,
    ) {}

    @Get('callback')
    async handleCallback(
        @Query('code') code: string,
        @Query('state') state: string,
        @Res() res: Response,
    ): Promise<void> {
        const frontendUrl = this.config.get<string>('FRONTEND_URL');
        try {
            if (!code || !state) {
                throw new BadRequestException('Parâmetros de callback inválidos');
            }

            const { tenantId, professionalProfileId } = decodeState<{
                tenantId: string;
                professionalProfileId: string;
            }>(state);

            const tokens = await this.oauth.exchangeCodeForTokens(code);
            if (!tokens.refresh_token) {
                throw new BadRequestException(
                    'Autorização Google incompleta. Reconecte com acesso offline.',
                );
            }

            const expiresAt = new Date(Date.now() + tokens.expires_in * 1000);
            const connection: GoogleCalendarConnection = {
                id: `gcal-${tenantId}-${professionalProfileId}`,
                tenantId,
                professionalProfileId,
                googleUserId: 'google-user',
                refreshToken: tokens.refresh_token,
                accessToken: tokens.access_token,
                accessTokenExpiresAt: expiresAt,
                calendarId: 'primary',
                watchChannelId: null,
                watchResourceId: null,
                watchExpiration: null,
            };

            await this.connections.save(connection);

            const webhookBaseUrl = this.config.get<string>('GOOGLE_WEBHOOK_BASE_URL');
            if (webhookBaseUrl) {
                const callbackUrl = `${webhookBaseUrl}/webhook/google/calendar`;
                await this.googleCalendar.startWatch(connection, callbackUrl);
            }

            res.redirect(`${frontendUrl}/oauth/google/calendar`);
        } catch (err) {
            this.logger.error(
                'Falha no callback Google OAuth',
                err instanceof Error ? err.stack : err,
            );
            res.redirect(`${frontendUrl}/oauth/google/calendar?error=true`);
        }
    }
}
