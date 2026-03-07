/**
 * Perfil do usuário (GET/PATCH /users/me), endereços e preferências de notificação.
 * @module shared/presentation/users
 * @author Agendaflow <@agendaflow.com.br>
 */
import { Controller, Get, Body, Patch, UseGuards } from '@nestjs/common';
import { FirebaseAuthGuard } from '@/shared/infrastructure/auth/firebase-auth.guard';
import { CurrentUser } from '@/shared/infrastructure/auth/current-user.decorator';
import { UsersService } from '@/shared/application/users/users.service';
import { UpdateUserDto, updateUserSchema } from '@/shared/presentation/common/dto/update-user.dto';
import { ZodValidationPipe } from '@/shared/presentation/common/pipes/zod-validation.pipe';
import { UserNotificationPreferencesService } from '@/shared/application/users/user-notification-preferences.service';
import {
    NotificationPreferencesDto,
    UpdateNotificationPreferencesDto,
} from '@/shared/presentation/common/dto/notification-preferences.dto';

@Controller('users')
@UseGuards(FirebaseAuthGuard)
export class UsersController {
    constructor(
        private readonly users: UsersService,
        private readonly notificationPrefs: UserNotificationPreferencesService,
    ) {}

    @Get('me')
    getMe(@CurrentUser() user: { userId: string }) {
        return this.users.getMe(user.userId);
    }

    @Patch('me')
    updateProfile(
        @CurrentUser() user: { userId: string },
        @Body(new ZodValidationPipe(updateUserSchema)) body: UpdateUserDto,
    ) {
        return this.users.updateProfile(user.userId, body);
    }

    @Get('me/addresses')
    getAddresses(@CurrentUser() user: { userId: string }) {
        return this.users.getAddresses(user.userId);
    }

    @Get('me/notification-preferences')
    async getNotificationPreferences(
        @CurrentUser() user: { userId: string },
    ): Promise<NotificationPreferencesDto> {
        const prefs = await this.notificationPrefs.getForUser(user.userId);
        return {
            receiveRemindersOnConfirm: prefs.receiveRemindersOnConfirm,
            receiveEventStatusNotifications: prefs.receiveEventStatusNotifications,
        };
    }

    @Patch('me/notification-preferences')
    async updateNotificationPreferences(
        @CurrentUser() user: { userId: string },
        @Body() body: UpdateNotificationPreferencesDto,
    ): Promise<NotificationPreferencesDto> {
        const prefs = await this.notificationPrefs.updateForUser(user.userId, body);
        return {
            receiveRemindersOnConfirm: prefs.receiveRemindersOnConfirm,
            receiveEventStatusNotifications: prefs.receiveEventStatusNotifications,
        };
    }
}
