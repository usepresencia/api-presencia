import { Injectable, Logger, Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EMAIL_INTEGRATION_CONNECTION_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type {
    EmailIntegrationConnection,
    IEmailIntegrationConnectionRepository,
} from '@/shared/model/repositories/email-integration.repository.interface';
import { GmailEmailOAuthService } from './gmail-email-oauth.service';

export interface GmailEmailContent {
    messageId: string;
    subject: string;
    body: string;
    from: { name: string; email: string };
}

@Injectable()
export class GmailEmailService {
    private readonly logger = new Logger(GmailEmailService.name);

    constructor(
        private readonly oauth: GmailEmailOAuthService,
        private readonly config: ConfigService,
        @Inject(EMAIL_INTEGRATION_CONNECTION_REPOSITORY)
        private readonly repo: IEmailIntegrationConnectionRepository,
    ) {}

    async ensureAccessToken(conn: EmailIntegrationConnection): Promise<string> {
        const now = new Date();
        if (conn.accessToken && conn.accessTokenExpiresAt && conn.accessTokenExpiresAt > now) {
            return conn.accessToken;
        }
        const tokens = await this.oauth.refreshAccessToken(conn.refreshToken);
        const expiresAt = new Date(Date.now() + tokens.expires_in * 1000);
        await this.repo.updateTokens(conn.id, {
            accessToken: tokens.access_token,
            accessTokenExpiresAt: expiresAt,
        });
        return tokens.access_token;
    }

    async fetchEmailContent(
        accessToken: string,
        messageId: string,
    ): Promise<GmailEmailContent | null> {
        const res = await fetch(
            `https://gmail.googleapis.com/gmail/v1/users/me/messages/${messageId}?format=full`,
            { headers: { Authorization: `Bearer ${accessToken}` } },
        );
        if (!res.ok) {
            this.logger.warn(
                `[GmailEmailService] Falha ao buscar mensagem ${messageId}: ${res.status}`,
            );
            return null;
        }
        const msg = (await res.json()) as {
            payload?: {
                headers?: Array<{ name: string; value: string }>;
                parts?: Array<{ mimeType: string; body?: { data?: string } }>;
                body?: { data?: string };
            };
        };

        const headers = msg.payload?.headers ?? [];
        const subject = headers.find(h => h.name.toLowerCase() === 'subject')?.value ?? '';
        const fromHeader = headers.find(h => h.name.toLowerCase() === 'from')?.value ?? '';
        const from = this.parseFrom(fromHeader);
        const body = this.extractBody(msg.payload);

        return { messageId, subject, body, from };
    }

    async fetchNewMessages(conn: EmailIntegrationConnection): Promise<GmailEmailContent[]> {
        if (!conn.gmailHistoryId) return [];
        const accessToken = await this.ensureAccessToken(conn);

        const messageIds = new Set<string>();
        let pageToken: string | undefined;
        let latestHistoryId: string | undefined;

        do {
            const url = new URL('https://gmail.googleapis.com/gmail/v1/users/me/history');
            url.searchParams.set('startHistoryId', conn.gmailHistoryId);
            url.searchParams.set('historyTypes', 'messageAdded');
            if (pageToken) url.searchParams.set('pageToken', pageToken);

            const res = await fetch(url.toString(), {
                headers: { Authorization: `Bearer ${accessToken}` },
            });
            if (!res.ok) break;
            const data = (await res.json()) as {
                history?: Array<{ messages?: Array<{ id: string }> }>;
                historyId?: string;
                nextPageToken?: string;
            };

            for (const h of data.history ?? []) {
                for (const m of h.messages ?? []) messageIds.add(m.id);
            }
            if (data.historyId) latestHistoryId = data.historyId;
            pageToken = data.nextPageToken;
        } while (pageToken);

        const results: GmailEmailContent[] = [];
        let anyContentFetchFailed = false;
        for (const id of messageIds) {
            const content = await this.fetchEmailContent(accessToken, id);
            if (content) {
                results.push(content);
            } else {
                anyContentFetchFailed = true;
            }
        }

        // Só avançamos o watermark quando TODAS as mensagens foram buscadas com sucesso.
        // Se alguma falhou (erro transiente), mantemos o historyId para que a próxima
        // notificação reprocesse o lote inteiro — seguro porque EmailMeetingSyncService.sync
        // é idempotente para mensagens já sincronizadas sem mudança de horário.
        if (latestHistoryId && !anyContentFetchFailed) {
            await this.repo.updateGmailHistoryId(conn.id, latestHistoryId);
        }

        return results;
    }

    async setupWatch(conn: EmailIntegrationConnection): Promise<void> {
        const topicName = this.config.get<string>('GOOGLE_PUBSUB_TOPIC');
        if (!topicName) {
            this.logger.warn(
                '[GmailEmailService] GOOGLE_PUBSUB_TOPIC não configurado — watch não ativado',
            );
            return;
        }
        const accessToken = await this.ensureAccessToken(conn);

        // gmailEmailAddress é obrigatório: o webhook do Gmail localiza a conexão por ele
        // (ver GmailEmailWebhookController). Se essa busca falhar, o watch registrado a
        // seguir seria inútil (nenhuma notificação futura conseguiria ser roteada), então
        // abortamos aqui em vez de prosseguir silenciosamente.
        const profileRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
            headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!profileRes.ok) {
            throw new Error(
                `[GmailEmailService] Falha ao buscar perfil Gmail: ${profileRes.status}`,
            );
        }
        const profile = (await profileRes.json()) as { emailAddress?: string };
        if (!profile.emailAddress) {
            throw new Error('[GmailEmailService] Perfil Gmail retornado sem emailAddress');
        }
        await this.repo.updateGmailEmailAddress(conn.id, profile.emailAddress);

        const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/watch', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ topicName, labelIds: ['INBOX'] }),
        });
        if (!res.ok) {
            const text = await res.text();
            this.logger.error(
                `[GmailEmailService] Falha ao configurar watch: ${res.status} ${text}`,
            );
            return;
        }
        const watchData = (await res.json()) as { historyId?: string };
        if (watchData.historyId) {
            await this.repo.updateGmailHistoryId(conn.id, watchData.historyId);
        }
    }

    private parseFrom(fromHeader: string): { name: string; email: string } {
        const match = fromHeader.match(/^(?:"?([^"<]*)"?\s+)?<?([^>]+)>?$/);
        return {
            name: (match?.[1] ?? '').trim(),
            email: (match?.[2] ?? fromHeader).trim(),
        };
    }

    private extractBody(payload?: {
        parts?: Array<{ mimeType: string; body?: { data?: string } }>;
        body?: { data?: string };
    }): string {
        if (!payload) return '';
        const textPart = payload.parts?.find(p => p.mimeType === 'text/plain');
        const data = textPart?.body?.data ?? payload.body?.data ?? '';
        if (!data) return '';
        return Buffer.from(data, 'base64url').toString('utf8');
    }
}
