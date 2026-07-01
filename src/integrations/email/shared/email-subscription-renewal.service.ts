import { Injectable, Logger, Inject } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { EMAIL_INTEGRATION_CONNECTION_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type { IEmailIntegrationConnectionRepository } from '@/shared/model/repositories/email-integration.repository.interface';
import { GmailEmailService } from '../gmail/gmail-email.service';
import { OutlookEmailService } from '../outlook/outlook-email.service';

@Injectable()
export class EmailSubscriptionRenewalService {
    private readonly logger = new Logger(EmailSubscriptionRenewalService.name);

    constructor(
        @Inject(EMAIL_INTEGRATION_CONNECTION_REPOSITORY)
        private readonly repo: IEmailIntegrationConnectionRepository,
        private readonly gmailService: GmailEmailService,
        private readonly outlookService: OutlookEmailService,
        private readonly config: ConfigService,
    ) {}

    @Cron('0 2 * * *')
    async renewExpiringSubscriptions(): Promise<void> {
        const webhookBaseUrl = this.config.get<string>('WEBHOOK_BASE_URL');

        // Gmail: renovar conexões não atualizadas há mais de 6 dias
        const sixDaysAgo = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000);
        const gmailConns = await this.repo.findAllGmailConnectionsUpdatedBefore(sixDaysAgo);

        for (const conn of gmailConns) {
            try {
                await this.gmailService.setupWatch(conn);
                this.logger.log(`[EmailRenewal] Gmail watch renovado: ${conn.id}`);
            } catch (err) {
                this.logger.error(`[EmailRenewal] Falha ao renovar Gmail watch ${conn.id}`, err);
            }
        }

        // Outlook: renovar subscriptions que expiram em menos de 24h
        const in24h = new Date(Date.now() + 24 * 60 * 60 * 1000);
        const outlookConns = await this.repo.findAllExpiringGraphSubscriptions(in24h);

        for (const conn of outlookConns) {
            try {
                const webhookUrl = webhookBaseUrl ? `${webhookBaseUrl}/webhook/outlook/email` : '';
                await this.outlookService.renewGraphSubscription(conn, webhookUrl);
                this.logger.log(`[EmailRenewal] Outlook subscription renovada: ${conn.id}`);
            } catch (err) {
                this.logger.error(
                    `[EmailRenewal] Falha ao renovar Outlook subscription ${conn.id}`,
                    err,
                );
            }
        }
    }
}
