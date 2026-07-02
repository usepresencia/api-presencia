import { Module } from '@nestjs/common';
import { AgendaPersistenceModule } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import { PrismaModule } from '@/shared/infrastructure/persistence/prisma.module';
import { GoogleOAuthService } from '@/integrations/google/google-oauth.service';

import { GoogleCalendarProvider } from './google/google-calendar-provider.service';
import { GoogleCalendarCallbackController } from './google/google-calendar-callback.controller';
import { GoogleCalendarWebhookController } from './google/google-calendar-webhook.controller';
import { OutlookCalendarProvider } from './outlook/outlook-calendar-provider.service';
import { OutlookCalendarCallbackController } from './outlook/outlook-calendar-callback.controller';
import { OutlookCalendarWebhookController } from './outlook/outlook-calendar-webhook.controller';
import { CalendarWebhookProcessorService } from './shared/calendar-webhook-processor.service';
import { CalendarSyncListener } from './shared/calendar-sync.listener';
import { CalendarSubscriptionRenewalService } from './shared/calendar-subscription-renewal.service';
import { CALENDAR_PROVIDERS } from './calendar-provider.interface';

@Module({
    imports: [AgendaPersistenceModule, PrismaModule],
    controllers: [
        GoogleCalendarCallbackController,
        GoogleCalendarWebhookController,
        OutlookCalendarCallbackController,
        OutlookCalendarWebhookController,
    ],
    providers: [
        GoogleOAuthService,
        GoogleCalendarProvider,
        OutlookCalendarProvider,
        CalendarWebhookProcessorService,
        CalendarSyncListener,
        CalendarSubscriptionRenewalService,
        {
            provide: CALENDAR_PROVIDERS,
            useFactory: (google: GoogleCalendarProvider, outlook: OutlookCalendarProvider) => [
                google,
                outlook,
            ],
            inject: [GoogleCalendarProvider, OutlookCalendarProvider],
        },
    ],
    exports: [GoogleOAuthService, GoogleCalendarProvider, OutlookCalendarProvider],
})
export class CalendarIntegrationModule {}
