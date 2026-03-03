import { Module } from '@nestjs/common';
import { AuthModule } from '@/shared/presentation/auth/auth.module';
import { PlatformAccessGuard } from '@/shared/infrastructure/auth/platform-access.guard';
import { PlatformController } from './platform.controller';
import { GoogleOAuthService } from '@/integrations/google/google-oauth.service';
import { GoogleCalendarCallbackController } from '@/integrations/google/google-calendar-callback.controller';

@Module({
    imports: [AuthModule],
    controllers: [PlatformController, GoogleCalendarCallbackController],
    providers: [PlatformAccessGuard, GoogleOAuthService],
})
export class PlatformModule {}
