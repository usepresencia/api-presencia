import { Inject, Injectable } from '@nestjs/common';
import { USER_NOTIFICATION_PREFERENCES_REPOSITORY } from '@/shared/infrastructure/persistence/agenda-persistence.module';
import type {
    IUserNotificationPreferencesRepository,
    UserNotificationPreferences,
} from '@/shared/model/repositories/user-notification-preferences.repository.interface';

@Injectable()
export class UserNotificationPreferencesService {
    constructor(
        @Inject(USER_NOTIFICATION_PREFERENCES_REPOSITORY)
        private readonly repo: IUserNotificationPreferencesRepository,
    ) {}

    async getForUser(userId: string): Promise<UserNotificationPreferences> {
        const existing = await this.repo.findByUserId(userId);
        if (existing) return existing;
        return {
            userId,
            receiveRemindersOnConfirm: true,
            receiveEventStatusNotifications: true,
        };
    }

    async updateForUser(
        userId: string,
        partial: {
            receiveRemindersOnConfirm?: boolean;
            receiveEventStatusNotifications?: boolean;
        },
    ): Promise<UserNotificationPreferences> {
        return this.repo.upsertForUser(userId, partial);
    }
}
