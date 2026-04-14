import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface GoogleTokenResponse {
    access_token: string;
    expires_in: number;
    refresh_token?: string;
    scope?: string;
    token_type: string;
    id_token?: string;
}

@Injectable()
export class GoogleOAuthService {
    private readonly logger = new Logger(GoogleOAuthService.name);

    constructor(private readonly config: ConfigService) {}

    getAuthUrl(state: string): string {
        const clientId = this.config.get<string>('GOOGLE_CLIENT_ID');
        const redirectUri = this.config.get<string>('GOOGLE_REDIRECT_URI');
        if (!clientId || !redirectUri) {
            this.logger.error(
                '[GoogleOAuthService] GOOGLE_CLIENT_ID ou GOOGLE_REDIRECT_URI não configurados',
            );
            throw new InternalServerErrorException('Integração Google não configurada');
        }
        const params = new URLSearchParams({
            client_id: clientId,
            redirect_uri: redirectUri,
            response_type: 'code',
            access_type: 'offline',
            prompt: 'consent',
            scope: 'https://www.googleapis.com/auth/calendar',
            state,
        });
        return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
    }

    async exchangeCodeForTokens(code: string): Promise<GoogleTokenResponse> {
        const clientId = this.config.get<string>('GOOGLE_CLIENT_ID');
        const clientSecret = this.config.get<string>('GOOGLE_CLIENT_SECRET');
        const redirectUri = this.config.get<string>('GOOGLE_REDIRECT_URI');
        if (!clientId || !clientSecret || !redirectUri) {
            this.logger.error(
                '[GoogleOAuthService] Variáveis de configuração OAuth Google ausentes',
            );
            throw new InternalServerErrorException('Integração Google não configurada');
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
                `[GoogleOAuthService] Falha ao trocar código Google: ${res.status} ${text}`,
            );
            throw new InternalServerErrorException('Falha na autenticação com Google');
        }
        return (await res.json()) as GoogleTokenResponse;
    }

    async revokeToken(token: string): Promise<void> {
        const body = new URLSearchParams({ token });
        const res = await fetch('https://oauth2.googleapis.com/revoke', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body,
        });
        if (!res.ok) {
            const text = await res.text();
            if (res.status === 400) {
                this.logger.warn(`[GoogleOAuthService] Token já inválido ao revogar: ${text}`);
            } else {
                this.logger.error(
                    `[GoogleOAuthService] Falha ao revogar token Google: ${res.status} ${text}`,
                );
            }
        }
    }

    async refreshAccessToken(refreshToken: string): Promise<GoogleTokenResponse> {
        const clientId = this.config.get<string>('GOOGLE_CLIENT_ID');
        const clientSecret = this.config.get<string>('GOOGLE_CLIENT_SECRET');
        if (!clientId || !clientSecret) {
            this.logger.error(
                '[GoogleOAuthService] GOOGLE_CLIENT_ID ou GOOGLE_CLIENT_SECRET ausentes',
            );
            throw new InternalServerErrorException('Integração Google não configurada');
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
                `[GoogleOAuthService] Falha ao renovar token Google: ${res.status} ${text}`,
            );
            throw new InternalServerErrorException('Falha ao renovar autenticação com Google');
        }
        return (await res.json()) as GoogleTokenResponse;
    }
}
