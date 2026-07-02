import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface GmailTokenResponse {
    access_token: string;
    expires_in: number;
    refresh_token?: string;
    scope?: string;
    token_type: string;
}

@Injectable()
export class GmailEmailOAuthService {
    private readonly logger = new Logger(GmailEmailOAuthService.name);

    constructor(private readonly config: ConfigService) {}

    getAuthUrl(state: string): string {
        const clientId = this.config.get<string>('GOOGLE_CLIENT_ID');
        const redirectUri = this.config.get<string>('GOOGLE_EMAIL_REDIRECT_URI');
        if (!clientId || !redirectUri) {
            this.logger.error(
                '[GmailEmailOAuthService] GOOGLE_CLIENT_ID ou GOOGLE_EMAIL_REDIRECT_URI não configurados',
            );
            throw new InternalServerErrorException('Integração Gmail não configurada');
        }
        const params = new URLSearchParams({
            client_id: clientId,
            redirect_uri: redirectUri,
            response_type: 'code',
            access_type: 'offline',
            prompt: 'consent',
            scope: 'https://www.googleapis.com/auth/gmail.readonly',
            state,
        });
        return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
    }

    async exchangeCodeForTokens(code: string): Promise<GmailTokenResponse> {
        const clientId = this.config.get<string>('GOOGLE_CLIENT_ID');
        const clientSecret = this.config.get<string>('GOOGLE_CLIENT_SECRET');
        const redirectUri = this.config.get<string>('GOOGLE_EMAIL_REDIRECT_URI');
        if (!clientId || !clientSecret || !redirectUri) {
            throw new InternalServerErrorException('Integração Gmail não configurada');
        }
        const body = new URLSearchParams({
            code,
            client_id: clientId,
            client_secret: clientSecret,
            redirect_uri: redirectUri,
            grant_type: 'authorization_code',
        });
        const res = await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body,
        });
        if (!res.ok) {
            const text = await res.text();
            this.logger.error(
                `[GmailEmailOAuthService] Falha ao trocar código: ${res.status} ${text}`,
            );
            throw new InternalServerErrorException('Falha na autenticação com Gmail');
        }
        return (await res.json()) as GmailTokenResponse;
    }

    async refreshAccessToken(refreshToken: string): Promise<GmailTokenResponse> {
        const clientId = this.config.get<string>('GOOGLE_CLIENT_ID');
        const clientSecret = this.config.get<string>('GOOGLE_CLIENT_SECRET');
        if (!clientId || !clientSecret) {
            throw new InternalServerErrorException('Integração Gmail não configurada');
        }
        const body = new URLSearchParams({
            refresh_token: refreshToken,
            client_id: clientId,
            client_secret: clientSecret,
            grant_type: 'refresh_token',
        });
        const res = await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body,
        });
        if (!res.ok) {
            const text = await res.text();
            this.logger.error(
                `[GmailEmailOAuthService] Falha ao renovar token: ${res.status} ${text}`,
            );
            throw new InternalServerErrorException('Falha ao renovar autenticação Gmail');
        }
        return (await res.json()) as GmailTokenResponse;
    }

    async revokeToken(token: string): Promise<void> {
        const res = await fetch('https://oauth2.googleapis.com/revoke', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ token }),
        });
        if (!res.ok && res.status !== 400) {
            const text = await res.text();
            this.logger.error(
                `[GmailEmailOAuthService] Falha ao revogar token: ${res.status} ${text}`,
            );
        }
    }
}
