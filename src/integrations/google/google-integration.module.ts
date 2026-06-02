import { Module } from '@nestjs/common';
import { AgendaPersistenceModule } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import { PrismaModule } from '@/shared/infrastructure/persistence/prisma.module';
import { GoogleOAuthService } from '@/integrations/google/google-oauth.service';
import { GoogleCalendarService } from '@/integrations/google/google-calendar.service';
import { GoogleCalendarCallbackController } from '@/integrations/google/google-calendar-callback.controller';
import { GoogleCalendarWebhookController } from '@/integrations/google/google-calendar-webhook.controller';
import { GoogleCalendarWatchRenewalService } from '@/integrations/google/google-calendar-watch-renewal.service';

@Module({
    imports: [AgendaPersistenceModule, PrismaModule],
    controllers: [GoogleCalendarCallbackController, GoogleCalendarWebhookController],
    providers: [GoogleOAuthService, GoogleCalendarService, GoogleCalendarWatchRenewalService],
    exports: [GoogleOAuthService, GoogleCalendarService],
})
export class GoogleIntegrationModule {}
