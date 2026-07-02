import { Global, Module } from '@nestjs/common';
import { PresenciaModule } from '@/presencia/presencia.module';
import { AgendaPersistenceModule } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import { PrismaModule } from '@/shared/infrastructure/persistence/prisma.module';
import { GmailEmailOAuthService } from './gmail/gmail-email-oauth.service';
import { GmailEmailService } from './gmail/gmail-email.service';
import { GmailEmailCallbackController } from './gmail/gmail-email-callback.controller';
import { GmailEmailWebhookController } from './gmail/gmail-email-webhook.controller';
import { OutlookEmailOAuthService } from './outlook/outlook-email-oauth.service';
import { OutlookEmailService } from './outlook/outlook-email.service';
import { OutlookEmailCallbackController } from './outlook/outlook-email-callback.controller';
import { OutlookEmailWebhookController } from './outlook/outlook-email-webhook.controller';
import { EmailMeetingExtractorService } from './shared/email-meeting-extractor.service';
import { EmailMeetingSyncService } from './shared/email-meeting-sync.service';
import { EmailQueryService } from './shared/email-query.service';
import { EmailSubscriptionRenewalService } from './shared/email-subscription-renewal.service';

@Global()
@Module({
    imports: [PresenciaModule, AgendaPersistenceModule, PrismaModule],
    controllers: [
        GmailEmailCallbackController,
        GmailEmailWebhookController,
        OutlookEmailCallbackController,
        OutlookEmailWebhookController,
    ],
    providers: [
        GmailEmailOAuthService,
        GmailEmailService,
        OutlookEmailOAuthService,
        OutlookEmailService,
        EmailMeetingExtractorService,
        EmailMeetingSyncService,
        EmailQueryService,
        EmailSubscriptionRenewalService,
    ],
    exports: [GmailEmailOAuthService, OutlookEmailOAuthService, EmailQueryService],
})
export class EmailIntegrationModule {}
