import { Body, Controller, Logger, Post, Query } from '@nestjs/common';
import { Inject } from '@nestjs/common';
import { EMAIL_INTEGRATION_CONNECTION_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type { IEmailIntegrationConnectionRepository } from '@/shared/model/repositories/email-integration.repository.interface';
import { OutlookEmailService } from './outlook-email.service';
import { EmailMeetingExtractorService } from '../shared/email-meeting-extractor.service';
import { EmailMeetingSyncService } from '../shared/email-meeting-sync.service';

interface GraphNotification {
    subscriptionId?: string;
    resourceData?: { id?: string };
}

@Controller('webhook/outlook/email')
export class OutlookEmailWebhookController {
    private readonly logger = new Logger(OutlookEmailWebhookController.name);

    constructor(
        @Inject(EMAIL_INTEGRATION_CONNECTION_REPOSITORY)
        private readonly repo: IEmailIntegrationConnectionRepository,
        private readonly outlookService: OutlookEmailService,
        private readonly extractor: EmailMeetingExtractorService,
        private readonly syncService: EmailMeetingSyncService,
    ) {}

    @Post()
    async handle(
        @Body() notifications: GraphNotification[] | { value?: GraphNotification[] },
        @Query('validationToken') validationToken?: string,
    ): Promise<string | void> {
        if (validationToken) return validationToken;

        const items = Array.isArray(notifications) ? notifications : (notifications?.value ?? []);

        for (const notif of items) {
            try {
                if (!notif.subscriptionId || !notif.resourceData?.id) continue;

                const conn = await this.repo.findByGraphSubscriptionId(notif.subscriptionId);
                if (!conn) continue;

                const accessToken = await this.outlookService.ensureAccessToken(conn);
                const emailContent = await this.outlookService.fetchEmailContent(
                    accessToken,
                    notif.resourceData.id,
                );
                if (!emailContent) continue;

                const extraction = await this.extractor.extract(emailContent);
                if (!extraction) continue;

                await this.syncService.sync(extraction, conn.professionalProfileId, conn.tenantId);
            } catch (err) {
                this.logger.error(
                    '[OutlookEmailWebhookController] Falha ao processar notificação',
                    err,
                );
            }
        }
    }
}
