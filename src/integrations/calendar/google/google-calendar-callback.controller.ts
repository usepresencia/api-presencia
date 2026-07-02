// src/integrations/calendar/google/google-calendar-callback.controller.ts

import { Controller, Get, Query, BadRequestException, Inject, Res, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Response } from 'express';
import { GoogleOAuthService } from '@/integrations/google/google-oauth.service';
import { CALENDAR_CONNECTION_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type { ICalendarConnectionRepository } from '../calendar-connection.repository.interface';
import type { CalendarConnection } from '../calendar-provider.interface';
import { GoogleCalendarProvider } from './google-calendar-provider.service';

function decodeState<T>(state: string): T {
    return JSON.parse(Buffer.from(state, 'base64url').toString('utf8')) as T;
}

@Controller('oauth/google/calendar')
export class GoogleCalendarCallbackController {
    private readonly logger = new Logger(GoogleCalendarCallbackController.name);

    constructor(
        private readonly oauth: GoogleOAuthService,
        private readonly googleProvider: GoogleCalendarProvider,
        private readonly config: ConfigService,
        @Inject(CALENDAR_CONNECTION_REPOSITORY)
        private readonly repo: ICalendarConnectionRepository,
    ) {}

    @Get('callback')
    async handleCallback(
        @Query('code') code: string,
        @Query('state') state: string,
        @Res() res: Response,
    ): Promise<void> {
        const frontendUrl = this.config.get<string>('FRONTEND_URL');
        try {
            if (!code || !state) throw new BadRequestException('Parâmetros de callback inválidos');

            const { tenantId, professionalProfileId } = decodeState<{
                tenantId: string;
                professionalProfileId: string;
            }>(state);

            const tokens = await this.googleProvider.exchangeCodeForTokens(code);
            if (!tokens.refreshToken) {
                throw new BadRequestException(
                    'Autorização incompleta. Reconecte com acesso offline.',
                );
            }

            const conn: CalendarConnection = {
                id: `cal-google-${tenantId}-${professionalProfileId}`,
                tenantId,
                professionalProfileId,
                provider: 'google',
                refreshToken: tokens.refreshToken,
                accessToken: tokens.accessToken,
                accessTokenExpiresAt: tokens.expiresAt,
                providerUserId: tokens.providerUserId,
                calendarId: tokens.calendarId ?? 'primary',
                watchChannelId: null,
                watchResourceId: null,
                watchSubscriptionId: null,
                watchExpiration: null,
            };
            await this.repo.save(conn);

            const webhookBaseUrl = this.config.get<string>('GOOGLE_WEBHOOK_BASE_URL');
            if (webhookBaseUrl) {
                const info = await this.googleProvider.startWatch(
                    conn,
                    `${webhookBaseUrl}/webhook/google/calendar`,
                );
                await this.repo.updateWatch(conn.id, {
                    channelId: info.channelId ?? null,
                    resourceId: info.resourceId ?? null,
                    subscriptionId: null,
                    expiration: info.expiration,
                });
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
