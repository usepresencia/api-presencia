import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/shared/infrastructure/persistence/prisma.service';
import type {
    IUserNotificationPreferencesRepository,
    UserNotificationPreferences,
} from '@/shared/model/repositories/user-notification-preferences.repository.interface';

@Injectable()
export class UserNotificationPreferencesPrismaRepository implements IUserNotificationPreferencesRepository {
    constructor(private readonly prisma: PrismaService) {}

    async findByUserId(userId: string): Promise<UserNotificationPreferences | null> {
        const row = await this.prisma.userNotificationPreferences.findUnique({
            where: { userId },
        });
        if (!row) return null;
        return {
            userId: row.userId,
            receiveRemindersOnConfirm: row.receiveRemindersOnConfirm,
            receiveEventStatusNotifications: row.receiveEventStatusNotifications,
        };
    }

    async upsertForUser(
        userId: string,
        partial: {
            receiveRemindersOnConfirm?: boolean;
            receiveEventStatusNotifications?: boolean;
        },
    ): Promise<UserNotificationPreferences> {
        const existing = await this.prisma.userNotificationPreferences.findUnique({
            where: { userId },
        });

        const data = {
            receiveRemindersOnConfirm:
                partial.receiveRemindersOnConfirm ?? existing?.receiveRemindersOnConfirm ?? true,
            receiveEventStatusNotifications:
                partial.receiveEventStatusNotifications ??
                existing?.receiveEventStatusNotifications ??
                true,
        };

        const row = await this.prisma.userNotificationPreferences.upsert({
            where: { userId },
            create: {
                userId,
                ...data,
            },
            update: data,
        });

        return {
            userId: row.userId,
            receiveRemindersOnConfirm: row.receiveRemindersOnConfirm,
            receiveEventStatusNotifications: row.receiveEventStatusNotifications,
        };
    }
}
