import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface OutlookTokenResponse {
    access_token: string;
    expires_in: number;
    refresh_token?: string;
    token_type: string;
}

@Injectable()
export class OutlookEmailOAuthService {
    private readonly logger = new Logger(OutlookEmailOAuthService.name);

    constructor(private readonly config: ConfigService) {}

    getAuthUrl(state: string): string {
        const clientId = this.config.get<string>('OUTLOOK_CLIENT_ID');
        const redirectUri = this.config.get<string>('OUTLOOK_EMAIL_REDIRECT_URI');
        if (!clientId || !redirectUri) {
            this.logger.error(
                '[OutlookEmailOAuthService] OUTLOOK_CLIENT_ID ou OUTLOOK_EMAIL_REDIRECT_URI não configurados',
            );
            throw new InternalServerErrorException('Integração Outlook não configurada');
        }
        const params = new URLSearchParams({
            client_id: clientId,
            redirect_uri: redirectUri,
            response_type: 'code',
            response_mode: 'query',
            scope: 'Mail.Read offline_access',
            state,
        });
        return `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?${params.toString()}`;
    }

    async exchangeCodeForTokens(code: string): Promise<OutlookTokenResponse> {
        const clientId = this.config.get<string>('OUTLOOK_CLIENT_ID');
        const clientSecret = this.config.get<string>('OUTLOOK_CLIENT_SECRET');
        const redirectUri = this.config.get<string>('OUTLOOK_EMAIL_REDIRECT_URI');
        if (!clientId || !clientSecret || !redirectUri) {
            throw new InternalServerErrorException('Integração Outlook não configurada');
        }
        const body = new URLSearchParams({
            code,
            client_id: clientId,
            client_secret: clientSecret,
            redirect_uri: redirectUri,
            grant_type: 'authorization_code',
            scope: 'Mail.Read offline_access',
        });
        const res = await fetch('https://login.microsoftonline.com/common/oauth2/v2.0/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body,
        });
        if (!res.ok) {
            const text = await res.text();
            this.logger.error(
                `[OutlookEmailOAuthService] Falha ao trocar código: ${res.status} ${text}`,
            );
            throw new InternalServerErrorException('Falha na autenticação com Outlook');
        }
        return (await res.json()) as OutlookTokenResponse;
    }

    async refreshAccessToken(refreshToken: string): Promise<OutlookTokenResponse> {
        const clientId = this.config.get<string>('OUTLOOK_CLIENT_ID');
        const clientSecret = this.config.get<string>('OUTLOOK_CLIENT_SECRET');
        if (!clientId || !clientSecret) {
            throw new InternalServerErrorException('Integração Outlook não configurada');
        }
        const body = new URLSearchParams({
            refresh_token: refreshToken,
            client_id: clientId,
            client_secret: clientSecret,
            grant_type: 'refresh_token',
            scope: 'Mail.Read offline_access',
        });
        const res = await fetch('https://login.microsoftonline.com/common/oauth2/v2.0/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body,
        });
        if (!res.ok) {
            const text = await res.text();
            this.logger.error(
                `[OutlookEmailOAuthService] Falha ao renovar token: ${res.status} ${text}`,
            );
            throw new InternalServerErrorException('Falha ao renovar autenticação Outlook');
        }
        return (await res.json()) as OutlookTokenResponse;
    }
}
