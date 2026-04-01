import { Controller, Get, Query, BadRequestException } from '@nestjs/common';
import { GoogleOAuthService } from '@/integrations/google/google-oauth.service';
import { GOOGLE_CALENDAR_CONNECTION_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type {
    GoogleCalendarConnection,
    IGoogleCalendarConnectionRepository,
} from '@/shared/model/repositories/google-calendar.repository.interface';
import { Inject } from '@nestjs/common';

function decodeState<T>(state: string): T {
    const json = Buffer.from(state, 'base64url').toString('utf8');
    return JSON.parse(json) as T;
}

@Controller('google/calendar')
export class GoogleCalendarCallbackController {
    constructor(
        private readonly oauth: GoogleOAuthService,
        @Inject(GOOGLE_CALENDAR_CONNECTION_REPOSITORY)
        private readonly connections: IGoogleCalendarConnectionRepository,
    ) {}

    @Get('callback')
    async handleCallback(
        @Query('code') code: string,
        @Query('state') state: string,
    ): Promise<{ success: boolean }> {
        if (!code || !state) {
            throw new BadRequestException('Parâmetros de callback inválidos');
        }

        const { tenantId, professionalProfileId } = decodeState<{
            tenantId: string;
            userId: string;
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

        return { success: true };
    }
}
