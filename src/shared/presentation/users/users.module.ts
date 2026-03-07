import { Module } from '@nestjs/common';
import { AuthModule } from '@/shared/presentation/auth/auth.module';
import { UsersController } from '@/shared/presentation/users/users.controller';
import { UsersService } from '@/shared/application/users/users.service';
import { UserNotificationPreferencesService } from '@/shared/application/users/user-notification-preferences.service';

@Module({
    imports: [AuthModule],
    controllers: [UsersController],
    providers: [UsersService, UserNotificationPreferencesService],
    exports: [UsersService, UserNotificationPreferencesService],
})
export class UsersModule {}
