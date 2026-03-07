export interface UserNotificationPreferences {
    userId: string;
    receiveRemindersOnConfirm: boolean;
    receiveEventStatusNotifications: boolean;
}

export interface IUserNotificationPreferencesRepository {
    findByUserId(userId: string): Promise<UserNotificationPreferences | null>;

    upsertForUser(
        userId: string,
        partial: {
            receiveRemindersOnConfirm?: boolean;
            receiveEventStatusNotifications?: boolean;
        },
    ): Promise<UserNotificationPreferences>;
}
