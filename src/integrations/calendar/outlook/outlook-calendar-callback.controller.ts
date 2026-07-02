import { Controller, Get, Query, BadRequestException, Inject, Res, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Response } from 'express';
import { CALENDAR_CONNECTION_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type { ICalendarConnectionRepository } from '../calendar-connection.repository.interface';
import type { CalendarConnection } from '../calendar-provider.interface';
import { OutlookCalendarProvider } from './outlook-calendar-provider.service';

function decodeState<T>(state: string): T {
    return JSON.parse(Buffer.from(state, 'base64url').toString('utf8')) as T;
}

@Controller('oauth/outlook/calendar')
export class OutlookCalendarCallbackController {
    private readonly logger = new Logger(OutlookCalendarCallbackController.name);

    constructor(
        private readonly outlookProvider: OutlookCalendarProvider,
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

            const tokens = await this.outlookProvider.exchangeCodeForTokens(code);
            if (!tokens.refreshToken) {
                throw new BadRequestException(
                    'Autorização incompleta. Reconecte com acesso offline.',
                );
            }

            const conn: CalendarConnection = {
                id: `cal-outlook-${tenantId}-${professionalProfileId}`,
                tenantId,
                professionalProfileId,
                provider: 'outlook',
                refreshToken: tokens.refreshToken,
                accessToken: tokens.accessToken,
                accessTokenExpiresAt: tokens.expiresAt,
                providerUserId: tokens.providerUserId,
                calendarId: null,
                watchChannelId: null,
                watchResourceId: null,
                watchSubscriptionId: null,
                watchExpiration: null,
            };
            await this.repo.save(conn);

            const webhookBaseUrl = this.config.get<string>('WEBHOOK_BASE_URL');
            if (webhookBaseUrl) {
                const info = await this.outlookProvider.startWatch(
                    conn,
                    `${webhookBaseUrl}/webhook/outlook/calendar`,
                );
                await this.repo.updateWatch(conn.id, {
                    channelId: null,
                    resourceId: null,
                    subscriptionId: info.subscriptionId ?? null,
                    expiration: info.expiration,
                });
            }

            res.redirect(`${frontendUrl}/oauth/outlook/calendar`);
        } catch (err) {
            this.logger.error(
                'Falha no callback Outlook OAuth',
                err instanceof Error ? err.stack : err,
            );
            res.redirect(`${frontendUrl}/oauth/outlook/calendar?error=true`);
        }
    }
}
