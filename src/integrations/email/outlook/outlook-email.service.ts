import { Injectable, Logger, Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EMAIL_INTEGRATION_CONNECTION_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type {
    EmailIntegrationConnection,
    IEmailIntegrationConnectionRepository,
} from '@/shared/model/repositories/email-integration.repository.interface';
import { OutlookEmailOAuthService } from './outlook-email-oauth.service';

export interface OutlookEmailContent {
    messageId: string;
    subject: string;
    body: string;
    from: { name: string; email: string };
}

@Injectable()
export class OutlookEmailService {
    private readonly logger = new Logger(OutlookEmailService.name);

    constructor(
        private readonly oauth: OutlookEmailOAuthService,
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
    ): Promise<OutlookEmailContent | null> {
        const res = await fetch(
            `https://graph.microsoft.com/v1.0/me/messages/${messageId}?$select=subject,body,from`,
            { headers: { Authorization: `Bearer ${accessToken}` } },
        );
        if (!res.ok) {
            this.logger.warn(
                `[OutlookEmailService] Falha ao buscar mensagem ${messageId}: ${res.status}`,
            );
            return null;
        }
        const msg = (await res.json()) as {
            subject?: string;
            body?: { content?: string };
            from?: { emailAddress?: { name?: string; address?: string } };
        };
        return {
            messageId,
            subject: msg.subject ?? '',
            body: msg.body?.content ?? '',
            from: {
                name: msg.from?.emailAddress?.name ?? '',
                email: msg.from?.emailAddress?.address ?? '',
            },
        };
    }

    async createGraphSubscription(
        conn: EmailIntegrationConnection,
        webhookUrl: string,
    ): Promise<void> {
        const accessToken = await this.ensureAccessToken(conn);
        const expiration = new Date(Date.now() + 6 * 24 * 60 * 60 * 1000);
        const res = await fetch('https://graph.microsoft.com/v1.0/subscriptions', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                changeType: 'created',
                notificationUrl: webhookUrl,
                resource: 'me/messages',
                expirationDateTime: expiration.toISOString(),
                clientState: conn.id,
            }),
        });
        if (!res.ok) {
            const text = await res.text();
            this.logger.error(
                `[OutlookEmailService] Falha ao criar Graph subscription: ${res.status} ${text}`,
            );
            return;
        }
        const data = (await res.json()) as { id?: string; expirationDateTime?: string };
        if (data.id) {
            await this.repo.updateGraphSubscription(conn.id, {
                graphSubscriptionId: data.id,
                graphSubscriptionExp: data.expirationDateTime
                    ? new Date(data.expirationDateTime)
                    : expiration,
            });
        }
    }

    async renewGraphSubscription(
        conn: EmailIntegrationConnection,
        webhookUrl: string,
    ): Promise<void> {
        if (!conn.graphSubscriptionId) {
            await this.createGraphSubscription(conn, webhookUrl);
            return;
        }
        const accessToken = await this.ensureAccessToken(conn);
        const expiration = new Date(Date.now() + 6 * 24 * 60 * 60 * 1000);
        const res = await fetch(
            `https://graph.microsoft.com/v1.0/subscriptions/${conn.graphSubscriptionId}`,
            {
                method: 'PATCH',
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ expirationDateTime: expiration.toISOString() }),
            },
        );
        if (!res.ok) {
            this.logger.warn(
                `[OutlookEmailService] Falha ao renovar subscription ${conn.graphSubscriptionId}, recriando`,
            );
            await this.createGraphSubscription(conn, webhookUrl);
            return;
        }
        const data = (await res.json()) as { expirationDateTime?: string };
        await this.repo.updateGraphSubscription(conn.id, {
            graphSubscriptionId: conn.graphSubscriptionId,
            graphSubscriptionExp: data.expirationDateTime
                ? new Date(data.expirationDateTime)
                : expiration,
        });
    }
}
